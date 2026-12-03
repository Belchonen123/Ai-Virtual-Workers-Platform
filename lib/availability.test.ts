import { describe, expect, it } from "vitest";

import {
  generateSlots,
  zonedLocalWallTimeToUtc,
} from "./availability";

const TZ = "America/New_York";

/** 2026-04-27 is a Monday (US Eastern). */
describe("generateSlots", () => {
  it("Mon–Fri 9–5 ET: one busy 10:00–10:30 excludes 9:45, 10:00, 10:15 with 15m slots and 15m buffer", () => {
    const nowMs = zonedLocalWallTimeToUtc(2026, 4, 27, 8, 0, TZ);
    const dayStart = zonedLocalWallTimeToUtc(2026, 4, 27, 9, 0, TZ);
    const dayEnd = zonedLocalWallTimeToUtc(2026, 4, 27, 17, 0, TZ);
    const busyStart = zonedLocalWallTimeToUtc(2026, 4, 27, 10, 0, TZ);
    const busyEnd = zonedLocalWallTimeToUtc(2026, 4, 27, 10, 30, TZ);

    const t0945 = zonedLocalWallTimeToUtc(2026, 4, 27, 9, 45, TZ);
    const t1000 = zonedLocalWallTimeToUtc(2026, 4, 27, 10, 0, TZ);
    const t1015 = zonedLocalWallTimeToUtc(2026, 4, 27, 10, 15, TZ);
    const t0930 = zonedLocalWallTimeToUtc(2026, 4, 27, 9, 30, TZ);
    const t1030 = zonedLocalWallTimeToUtc(2026, 4, 27, 10, 30, TZ);

    const avail = {
      mon: [{ start: "09:00", end: "17:00" }],
      tue: [{ start: "09:00", end: "17:00" }],
      wed: [{ start: "09:00", end: "17:00" }],
      thu: [{ start: "09:00", end: "17:00" }],
      fri: [{ start: "09:00", end: "17:00" }],
    };

    const slots = generateSlots({
      from: dayStart,
      to: dayEnd,
      timezone: TZ,
      slotDurationMinutes: 15,
      bufferMinutes: 15,
      availability: avail,
      ownerEmail: "host@example.com",
      busyRanges: [{ start: busyStart, end: busyEnd }],
      minNoticeMinutes: 0,
      nowMs,
    });

    const starts = new Set(slots.map((s) => s.start));
    expect(slots.every((s) => s.ownerEmail === "host@example.com")).toBe(true);
    expect(starts.has(t0930)).toBe(true);
    expect(starts.has(t0945)).toBe(false);
    expect(starts.has(t1000)).toBe(false);
    expect(starts.has(t1015)).toBe(false);
    expect(starts.has(t1030)).toBe(true);
  });

  it("round-robin: equal 7d counts assigns first pool member; extra load shifts to second", () => {
    const nowMs = zonedLocalWallTimeToUtc(2026, 4, 27, 8, 0, TZ);
    const dayStart = zonedLocalWallTimeToUtc(2026, 4, 27, 9, 0, TZ);
    const dayEnd = zonedLocalWallTimeToUtc(2026, 4, 27, 17, 0, TZ);
    const t09 = zonedLocalWallTimeToUtc(2026, 4, 27, 9, 0, TZ);

    const avail = {
      mon: [{ start: "09:00", end: "17:00" }],
      tue: [{ start: "09:00", end: "17:00" }],
      wed: [{ start: "09:00", end: "17:00" }],
      thu: [{ start: "09:00", end: "17:00" }],
      fri: [{ start: "09:00", end: "17:00" }],
    };

    const pool = ["alpha@x.com", "beta@x.com"];
    const busyBy = {
      "alpha@x.com": [] as { start: number; end: number }[],
      "beta@x.com": [] as { start: number; end: number }[],
    };

    const tied = generateSlots({
      from: dayStart,
      to: dayEnd,
      timezone: TZ,
      slotDurationMinutes: 60,
      bufferMinutes: 0,
      availability: avail,
      minNoticeMinutes: 0,
      nowMs,
      roundRobin: {
        pool,
        busyRangesByOwner: busyBy,
        appointmentCounts7d: { "alpha@x.com": 0, "beta@x.com": 0 },
      },
    });
    const nineTied = tied.find((s) => s.start === t09);
    expect(nineTied?.ownerEmail).toBe("alpha@x.com");

    const rebalanced = generateSlots({
      from: dayStart,
      to: dayEnd,
      timezone: TZ,
      slotDurationMinutes: 60,
      bufferMinutes: 0,
      availability: avail,
      minNoticeMinutes: 0,
      nowMs,
      roundRobin: {
        pool,
        busyRangesByOwner: busyBy,
        appointmentCounts7d: { "alpha@x.com": 1, "beta@x.com": 0 },
      },
    });
    const nineShift = rebalanced.find((s) => s.start === t09);
    expect(nineShift?.ownerEmail).toBe("beta@x.com");
  });
});
