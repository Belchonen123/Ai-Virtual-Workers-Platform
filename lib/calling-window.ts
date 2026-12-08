/**
 * When a follow-up call is allowed to dial.
 * Business hours can only narrow the window. They cannot open TCPA quiet hours
 * (before 8:00 or at/after 21:00 in the contact's time zone).
 */

import { isValidTimeZone, zonedClock, zonedLocalToUtcMs } from "./schedule-time";

/** 8:00 local, inclusive. */
export const TCPA_START_MINUTES = 8 * 60;
/** 21:00 local, exclusive. */
export const TCPA_END_MINUTES = 21 * 60;

export type CallingPolicy = {
  timeZone: string;
  /** "HH:mm" local. */
  businessStart: string;
  /** "HH:mm" local. Exclusive. */
  businessEnd: string;
  /** 0 = Sunday … 6 = Saturday. */
  days: number[];
};

export type CallingWindowResult = {
  open: boolean;
  reason: "open" | "invalid_timezone" | "outside_day" | "before_window" | "after_window" | "no_window";
  nextOpenAt: number | null;
};

export function parseHm(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

export function intersectCallingMinutes(
  businessStart: string,
  businessEnd: string,
): { start: number; end: number } | null {
  const startRaw = parseHm(businessStart);
  const endRaw = parseHm(businessEnd);
  if (startRaw === null || endRaw === null) return null;
  const start = Math.max(startRaw, TCPA_START_MINUTES);
  const end = Math.min(endRaw, TCPA_END_MINUTES);
  if (start >= end) return null;
  return { start, end };
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function addCivilDays(year: number, month: number, day: number, days: number): { year: number; month: number; day: number } {
  const utc = Date.UTC(year, month - 1, day) + days * 86_400_000;
  const date = new Date(utc);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function weekdayOfCivil(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function minutesToHm(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function nextOpenAt(nowMs: number, policy: CallingPolicy, window: { start: number; end: number }): number | null {
  const clock = zonedClock(nowMs, policy.timeZone);
  if (!clock) return null;
  const allowed = new Set(policy.days);
  for (let offset = 0; offset <= 10; offset++) {
    const date = addCivilDays(clock.year, clock.month, clock.day, offset);
    if (!allowed.has(weekdayOfCivil(date.year, date.month, date.day))) continue;
    const local = `${date.year}-${pad(date.month)}-${pad(date.day)}T${minutesToHm(window.start)}`;
    const at = zonedLocalToUtcMs(local, policy.timeZone);
    if (at !== null && at > nowMs) return at;
  }
  return null;
}

export function evaluateCallingWindow(nowMs: number, policy: CallingPolicy): CallingWindowResult {
  if (!isValidTimeZone(policy.timeZone)) {
    return { open: false, reason: "invalid_timezone", nextOpenAt: null };
  }
  const clock = zonedClock(nowMs, policy.timeZone);
  const window = intersectCallingMinutes(policy.businessStart, policy.businessEnd);
  if (!clock || !window) {
    return { open: false, reason: clock ? "no_window" : "invalid_timezone", nextOpenAt: null };
  }
  const minute = clock.hour * 60 + clock.minute;
  const dayAllowed = policy.days.includes(clock.weekday);
  if (dayAllowed && minute >= window.start && minute < window.end) {
    return { open: true, reason: "open", nextOpenAt: nowMs };
  }
  const reason = !dayAllowed ? "outside_day" : minute < window.start ? "before_window" : "after_window";
  return { open: false, reason, nextOpenAt: nextOpenAt(nowMs, policy, window) };
}

/** True only when the deployment flag is the exact string "1". Anything else, including "true", is off. */
export function envFlagOn(value: string | undefined): boolean {
  return value?.trim() === "1";
}
