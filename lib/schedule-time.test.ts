import { describe, expect, it } from "vitest";
import {
  formatInZone,
  nextBusinessMorning,
  utcMsToZonedLocal,
  zonedLocalToUtcMs,
} from "./schedule-time";

const NY = "America/New_York";

describe("zonedLocalToUtcMs", () => {
  it("converts winter (EST) and summer (EDT) wall times", () => {
    expect(zonedLocalToUtcMs("2026-12-08T14:00", NY)).toBe(Date.UTC(2026, 11, 8, 19, 0));
    expect(zonedLocalToUtcMs("2026-07-08T14:00", NY)).toBe(Date.UTC(2026, 6, 8, 18, 0));
  });
  it("handles a zone ahead of UTC", () => {
    expect(zonedLocalToUtcMs("2026-12-08T09:30", "Asia/Jerusalem")).toBe(Date.UTC(2026, 11, 8, 7, 30));
  });
  it("rejects malformed input and unknown zones", () => {
    expect(zonedLocalToUtcMs("next tuesday", NY)).toBeNull();
    expect(zonedLocalToUtcMs("2026-13-08T14:00", NY)).toBeNull();
    expect(zonedLocalToUtcMs("2026-12-08T14:00", "Mars/Olympus")).toBeNull();
  });
  it("round-trips with utcMsToZonedLocal", () => {
    const ms = Date.UTC(2026, 11, 3, 15, 15);
    expect(utcMsToZonedLocal(ms, NY)).toBe("2026-12-03T10:15");
    expect(zonedLocalToUtcMs(utcMsToZonedLocal(ms, NY), NY)).toBe(ms);
  });
});

describe("nextBusinessMorning", () => {
  it("is 9 AM the next weekday", () => {
    // Thursday Dec 3 2026, 10:15 AM New York → Friday 9 AM
    expect(nextBusinessMorning(Date.UTC(2026, 11, 3, 15, 15), NY)).toBe(Date.UTC(2026, 11, 4, 14, 0));
  });
  it("skips the weekend", () => {
    // Friday Dec 4 2026 → Monday Dec 7, 9 AM
    expect(nextBusinessMorning(Date.UTC(2026, 11, 4, 15, 15), NY)).toBe(Date.UTC(2026, 11, 7, 14, 0));
  });
});

describe("formatInZone", () => {
  it("reads naturally", () => {
    expect(formatInZone(Date.UTC(2026, 11, 8, 19, 0), NY)).toMatch(/Tue, Dec 8, 2:00 PM/);
  });
});
