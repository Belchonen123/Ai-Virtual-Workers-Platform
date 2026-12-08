import { describe, expect, it } from "vitest";

import { evaluateCallingWindow, envFlagOn, intersectCallingMinutes } from "./calling-window";
import {
  bookingFollowUpTimes,
  gateFollowUpCall,
  meetingOfferCopy,
  parseActionItems,
  planAfterOutcome,
  queuePlanForDisposition,
  scoreLead,
} from "./follow-up-call";
import { renderDailyDigest, summarizeActivity } from "./worker-analytics";

const policy = {
  timeZone: "America/New_York",
  businessStart: "09:00",
  businessEnd: "17:00",
  days: [1, 2, 3, 4, 5],
};

function gate(overrides: Partial<Parameters<typeof gateFollowUpCall>[0]> = {}) {
  return gateFollowUpCall({
    status: "queued",
    approved: true,
    callsEnabled: true,
    optedOut: false,
    phone: "+15555550100",
    hasWorker: true,
    attemptCount: 0,
    maxAttempts: 3,
    nowMs: Date.parse("2026-12-08T15:00:00.000Z"),
    scheduledFor: Date.parse("2026-12-08T15:00:00.000Z"),
    policy,
    ...overrides,
  });
}

describe("calling windows", () => {
  it("allows a Tuesday afternoon inside business hours", () => {
    const result = evaluateCallingWindow(Date.parse("2026-12-08T15:00:00.000Z"), policy);
    expect(result.open).toBe(true);
  });

  it("refuses quiet hours even when business hours are wider", () => {
    const wide = { ...policy, businessStart: "07:00", businessEnd: "22:00" };
    const early = evaluateCallingWindow(Date.parse("2026-12-08T12:30:00.000Z"), wide);
    expect(early.open).toBe(false);
    expect(early.reason).toBe("before_window");
    expect(early.nextOpenAt).toBe(Date.parse("2026-12-08T13:00:00.000Z"));
    const late = evaluateCallingWindow(Date.parse("2026-12-09T02:30:00.000Z"), wide);
    expect(late.open).toBe(false);
    expect(late.reason).toBe("after_window");
  });

  it("moves a weekend call to Monday morning", () => {
    const saturday = evaluateCallingWindow(Date.parse("2026-12-12T15:00:00.000Z"), policy);
    expect(saturday.open).toBe(false);
    expect(saturday.reason).toBe("outside_day");
    expect(saturday.nextOpenAt).toBe(Date.parse("2026-12-14T14:00:00.000Z"));
  });

  it("cannot widen past a business window that misses 8:00–21:00", () => {
    expect(intersectCallingMinutes("22:00", "23:00")).toBeNull();
  });

  it("treats every env value other than 1 as off", () => {
    expect(envFlagOn(undefined)).toBe(false);
    expect(envFlagOn("")).toBe(false);
    expect(envFlagOn("true")).toBe(false);
    expect(envFlagOn("1")).toBe(true);
  });
});

describe("follow-up gate", () => {
  it("dials only when approved, in-window, and explicitly enabled", () => {
    expect(gate().action).toBe("dial");
    expect(gate({ callsEnabled: false }).action).toBe("pause_disabled");
    expect(gate({ approved: false }).action).toBe("needs_approval");
    expect(gate({ optedOut: true })).toEqual({ action: "skip", reason: "opted_out" });
    expect(gate({ phone: null })).toEqual({ action: "skip", reason: "no_phone" });
    expect(gate({ attemptCount: 3 }).action).toBe("cap");
    expect(gate({ hasWorker: false })).toEqual({ action: "skip", reason: "no_worker" });
  });

  it("defers a due call that lands in quiet hours", () => {
    const decision = gate({ nowMs: Date.parse("2026-12-08T12:00:00.000Z"), scheduledFor: Date.parse("2026-12-08T12:00:00.000Z") });
    expect(decision).toMatchObject({ action: "defer", reason: "before_window" });
  });

  it("retries a no-answer on the next business window and offers a link when they want to meet", () => {
    const retry = planAfterOutcome({
      outcome: "no_answer",
      note: "",
      attemptCount: 1,
      maxAttempts: 3,
      retryMinutes: [60, 240, 1440],
      nowMs: Date.parse("2026-12-08T21:30:00.000Z"),
      policy,
    });
    expect(retry.status).toBe("queued");
    if (retry.status === "queued") {
      expect(retry.scheduledFor).toBeGreaterThan(Date.parse("2026-12-08T21:30:00.000Z"));
    }
    const meet = planAfterOutcome({
      outcome: "connected",
      note: "Please schedule a demo next week",
      attemptCount: 1,
      maxAttempts: 3,
      retryMinutes: [60],
      nowMs: Date.parse("2026-12-08T15:00:00.000Z"),
      policy,
    });
    expect(meet).toMatchObject({ status: "completed", offerLink: true, wantsToMeet: true });
  });

  it("queues a missed call, ignores an objection, and scores a booked lead as hot", () => {
    expect(queuePlanForDisposition("voicemail", "")).toEqual({ kind: "call", reason: "missed_call" });
    expect(queuePlanForDisposition("objection", "not interested")).toEqual({ kind: "none" });
    expect(
      scoreLead({
        optedOut: false,
        notInterested: false,
        bookingsActive: 1,
        bookingsCanceled: 0,
        connectedCalls: 1,
        missedCalls: 0,
        wantsMeeting: true,
      }).label,
    ).toBe("hot");
    expect(scoreLead({
      optedOut: true,
      notInterested: false,
      bookingsActive: 1,
      bookingsCanceled: 0,
      connectedCalls: 1,
      missedCalls: 0,
      wantsMeeting: true,
    })).toEqual({ score: 0, label: "do_not_contact" });
  });

  it("plans a reminder, a no-show check, and a next-morning check-in around a booking", () => {
    const start = Date.parse("2026-12-10T15:00:00.000Z");
    const rows = bookingFollowUpTimes(start, start + 30 * 60 * 1000, "America/New_York", Date.parse("2026-12-08T15:00:00.000Z"));
    expect(rows.map((row) => row.reason)).toEqual(["meeting_reminder", "no_show", "post_meeting"]);
    expect(rows[0]?.scheduledFor).toBe(start - 60 * 60 * 1000);
    expect(rows[1]?.scheduledFor).toBe(start + 15 * 60 * 1000);
  });
});

describe("drafts, tasks, and the digest", () => {
  it("pulls action items out of a summary and writes a draft that is only text", () => {
    expect(
      parseActionItems("Summary\n- Send the example catalog\nAction: Call the warehouse\nThanks"),
    ).toEqual(["Send the example catalog", "Call the warehouse"]);
    const draft = meetingOfferCopy({
      contactName: "Alex Example",
      link: "https://calendly.com/d/example/intro",
      personaName: "Avery",
    });
    expect(draft.sms).toContain("https://calendly.com/d/example/intro");
    expect(draft.email).not.toMatch(/api[_-]?key/i);
  });

  it("reports connect rate and says nothing was sent", () => {
    const summary = summarizeActivity({
      callsPlaced: 4,
      callsConnected: 2,
      bookingsCreated: 1,
      bookingsCanceled: 0,
      followUpsCompleted: 1,
      followUpsCapped: 0,
      optedOut: 0,
      draftsWaiting: 2,
    });
    expect(summary.connectRate).toBe(0.5);
    expect(summary.bookingRate).toBe(0.5);
    expect(renderDailyDigest("2026-12-08", summary.counts)).toContain("Nothing was sent automatically");
    expect(summarizeActivity({ ...summary.counts, callsPlaced: 0, callsConnected: 0 }).connectRate).toBeNull();
  });
});
