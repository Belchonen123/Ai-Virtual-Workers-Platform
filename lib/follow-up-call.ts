/**
 * Follow-up call queue rules: approval, opt-out, attempt caps, calling windows,
 * retry, meeting offers, and a simple lead score. No I/O.
 */

import { evaluateCallingWindow, type CallingPolicy } from "./calling-window";

export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_RETRY_MINUTES = [60, 240, 1440] as const;
export const MAX_ATTEMPTS_CAP = 5;

export const FOLLOW_UP_REASONS = [
  "missed_call",
  "meeting_reminder",
  "no_show",
  "post_meeting",
  "manual",
  "callback",
  "routing_form",
] as const;

export type FollowUpReason = (typeof FOLLOW_UP_REASONS)[number];

export const RETRY_OUTCOMES = ["no_answer", "voicemail", "failed"] as const;
export const CONNECTED_DISPOSITIONS = [
  "completed",
  "connected",
  "booked",
  "info_only",
  "objection",
  "callback_requested",
] as const;

const MEETING_PATTERN =
  /\b(book|schedule|set up|setup|meet|meeting|demo|appointment|calendly|hop on a call|let'?s talk)\b/i;

export type GateDecision =
  | { action: "wait" }
  | { action: "needs_approval" }
  | { action: "skip"; reason: "opted_out" | "no_phone" | "no_worker" | "no_calling_window" }
  | { action: "cap" }
  | { action: "defer"; until: number; reason: string }
  | { action: "pause_disabled" }
  | { action: "dial" };

export function clampMaxAttempts(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MAX_ATTEMPTS;
  return Math.min(MAX_ATTEMPTS_CAP, Math.max(1, Math.floor(value)));
}

export function retryDelayMs(attemptCount: number, retryMinutes: number[]): number {
  const minutes = retryMinutes.length > 0 ? retryMinutes : [...DEFAULT_RETRY_MINUTES];
  const index = Math.min(Math.max(attemptCount - 1, 0), minutes.length - 1);
  const chosen = minutes[index] ?? DEFAULT_RETRY_MINUTES[0];
  return Math.max(1, chosen) * 60_000;
}

export function outcomeWantsMeeting(outcome: string, note: string): boolean {
  const normalized = outcome.trim().toLowerCase();
  if (normalized === "wants_meeting" || normalized === "booked") return true;
  if (normalized === "not_interested" || normalized === "opted_out") return false;
  return MEETING_PATTERN.test(note);
}

export function gateFollowUpCall(input: {
  status: string;
  approved: boolean;
  callsEnabled: boolean;
  optedOut: boolean;
  phone: string | null;
  hasWorker: boolean;
  attemptCount: number;
  maxAttempts: number;
  nowMs: number;
  scheduledFor: number;
  policy: CallingPolicy;
}): GateDecision {
  if (input.status !== "queued") return { action: "wait" };
  if (input.scheduledFor > input.nowMs) return { action: "wait" };
  if (!input.approved) return { action: "needs_approval" };
  if (input.optedOut) return { action: "skip", reason: "opted_out" };
  if (!input.phone?.trim()) return { action: "skip", reason: "no_phone" };
  if (input.attemptCount >= clampMaxAttempts(input.maxAttempts)) return { action: "cap" };
  if (!input.hasWorker) return { action: "skip", reason: "no_worker" };
  const window = evaluateCallingWindow(input.nowMs, input.policy);
  if (!window.open) {
    if (window.nextOpenAt === null) return { action: "skip", reason: "no_calling_window" };
    return { action: "defer", until: window.nextOpenAt, reason: window.reason };
  }
  if (!input.callsEnabled) return { action: "pause_disabled" };
  return { action: "dial" };
}

export type OutcomePlan =
  | { status: "completed"; wantsToMeet: boolean; offerLink: boolean }
  | { status: "skipped"; reason: "opted_out" }
  | { status: "queued"; scheduledFor: number }
  | { status: "capped" };

export function planAfterOutcome(input: {
  outcome: string;
  note: string;
  attemptCount: number;
  maxAttempts: number;
  retryMinutes: number[];
  nowMs: number;
  policy: CallingPolicy;
}): OutcomePlan {
  const outcome = input.outcome.trim().toLowerCase();
  if (outcome === "opted_out") return { status: "skipped", reason: "opted_out" };
  const wants = outcomeWantsMeeting(outcome, input.note);
  if (wants || outcome === "connected" || outcome === "not_interested" || outcome === "booked") {
    return {
      status: "completed",
      wantsToMeet: wants && outcome !== "not_interested",
      offerLink: wants && outcome !== "not_interested" && outcome !== "booked",
    };
  }
  if ((RETRY_OUTCOMES as readonly string[]).includes(outcome)) {
    if (input.attemptCount >= clampMaxAttempts(input.maxAttempts)) return { status: "capped" };
    const delayUntil = input.nowMs + retryDelayMs(input.attemptCount, input.retryMinutes);
    const window = evaluateCallingWindow(delayUntil, input.policy);
    const scheduledFor = window.open ? delayUntil : (window.nextOpenAt ?? delayUntil);
    return { status: "queued", scheduledFor };
  }
  return { status: "completed", wantsToMeet: false, offerLink: false };
}

export function queuePlanForDisposition(
  disposition: string,
  summary: string,
): { kind: "none" } | { kind: "call"; reason: FollowUpReason } | { kind: "offer_link" } {
  const value = disposition.trim().toLowerCase();
  if (value === "objection" || value === "not_interested" || value === "booked") {
    return { kind: "none" };
  }
  if (value === "voicemail" || value === "failed" || value === "no_answer") {
    return { kind: "call", reason: "missed_call" };
  }
  if (value === "callback_requested") return { kind: "call", reason: "callback" };
  if (outcomeWantsMeeting(value, summary)) return { kind: "offer_link" };
  return { kind: "none" };
}

export function mapDispositionToOutcome(disposition: string, summary: string): string {
  const value = disposition.trim().toLowerCase();
  if (value === "voicemail") return "voicemail";
  if (value === "failed" || value === "no_answer") return value === "no_answer" ? "no_answer" : "failed";
  if (value === "objection") return "not_interested";
  if (value === "booked") return "booked";
  if (outcomeWantsMeeting(value, summary)) return "wants_meeting";
  if (value === "callback_requested") return "connected";
  return "connected";
}

export type LeadScoreLabel = "do_not_contact" | "hot" | "warm" | "cold";

export function scoreLead(input: {
  optedOut: boolean;
  notInterested: boolean;
  bookingsActive: number;
  bookingsCanceled: number;
  connectedCalls: number;
  missedCalls: number;
  wantsMeeting: boolean;
}): { score: number; label: LeadScoreLabel } {
  if (input.optedOut) return { score: 0, label: "do_not_contact" };
  if (input.notInterested) return { score: 5, label: "do_not_contact" };
  let score = 20;
  if (input.bookingsActive > 0) score += 40;
  if (input.wantsMeeting) score += 25;
  score += Math.min(30, input.connectedCalls * 10);
  score -= Math.min(20, input.bookingsCanceled * 10);
  score -= Math.min(15, input.missedCalls * 5);
  score = Math.max(0, Math.min(100, score));
  const label: LeadScoreLabel = score >= 70 ? "hot" : score >= 40 ? "warm" : "cold";
  return { score, label };
}

export function parseActionItems(text: string): string[] {
  const found: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const bullet = /^(?:[-*•]|\d+[.)])\s+(.+)$/.exec(trimmed);
    const labeled = /^(?:action|todo|follow[- ]?up|next step)\s*:\s*(.+)$/i.exec(trimmed);
    const item = (bullet?.[1] ?? labeled?.[1] ?? "").trim();
    if (item.length < 3) continue;
    found.push(item.slice(0, 180));
    if (found.length >= 8) break;
  }
  return [...new Set(found)];
}

export function bookingFollowUpTimes(
  startAt: number,
  endAt: number,
  timeZone: string,
  nowMs: number,
): { reason: FollowUpReason; scheduledFor: number }[] {
  const reminderAt = startAt - 60 * 60 * 1000;
  const rows: { reason: FollowUpReason; scheduledFor: number }[] = [];
  if (reminderAt > nowMs - 60_000) {
    rows.push({ reason: "meeting_reminder", scheduledFor: reminderAt });
  }
  rows.push({ reason: "no_show", scheduledFor: startAt + 15 * 60 * 1000 });
  const morning = nextMorningAfter(endAt, timeZone);
  rows.push({ reason: "post_meeting", scheduledFor: morning });
  return rows;
}

function nextMorningAfter(ms: number, timeZone: string): number {
  const window = evaluateCallingWindow(ms + 60_000, {
    timeZone,
    businessStart: "09:00",
    businessEnd: "17:00",
    days: [1, 2, 3, 4, 5],
  });
  if (!window.open && window.nextOpenAt) return window.nextOpenAt;
  if (window.open) {
    const later = evaluateCallingWindow(ms + 20 * 60 * 60 * 1000, {
      timeZone,
      businessStart: "09:00",
      businessEnd: "17:00",
      days: [1, 2, 3, 4, 5],
    });
    return later.nextOpenAt ?? ms + 20 * 60 * 60 * 1000;
  }
  return ms + 20 * 60 * 60 * 1000;
}

export function meetingOfferCopy(input: { contactName: string; link: string; personaName: string }): {
  subject: string;
  email: string;
  sms: string;
} {
  const name = input.contactName.trim() || "there";
  const persona = input.personaName.trim() || "the team";
  const link = input.link.trim();
  return {
    subject: "A time that works for you",
    email: `Hi ${name},\n\nThanks for the conversation. Pick a time that works for you here:\n${link}\n\n— ${persona}`,
    sms: `Hi ${name}, it's ${persona}. Here's a link to pick a time: ${link}`,
  };
}

export function isConnectedDisposition(disposition: string): boolean {
  return (CONNECTED_DISPOSITIONS as readonly string[]).includes(disposition.trim().toLowerCase());
}
