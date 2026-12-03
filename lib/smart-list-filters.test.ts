import { describe, expect, it } from "vitest";

import {
  evaluateSmartFilterGroup,
  hotHomecareLeadsFilterGroup,
  resolveSmartFilterTimes,
  safeEvaluateSmartFilterGroup,
} from "./smart-list-filters";

describe("P11.2 smart lists", () => {
  it("evaluates Hot homecare leads (AND: tags + lastCallAt window + leadStage)", () => {
    const now = new Date("2026-01-30T12:00:00Z").getTime();

    const group = hotHomecareLeadsFilterGroup();
    const resolved = resolveSmartFilterTimes(group, now);
    if (!("filters" in resolved)) throw new Error("expected group");

    const threshold = now - 30 * 86400000;

    const match = {
      tags: ["buyer", "homecare-west"],
      lastCallAt: threshold + 86400000,
      lastContactedAt: null,
      leadStage: "qualified",
      company: "",
      displayName: "Jane",
      email: "",
      phone: "",
    } satisfies Record<string, unknown>;

    const missTag = { ...match, tags: ["other"] };
    const missStage = { ...match, leadStage: "new" };
    const missDate = { ...match, lastCallAt: threshold - 86400000 };

    expect(evaluateSmartFilterGroup(resolved, match)).toBe(true);
    expect(evaluateSmartFilterGroup(resolved, missTag)).toBe(false);
    expect(evaluateSmartFilterGroup(resolved, missStage)).toBe(false);
    expect(evaluateSmartFilterGroup(resolved, missDate)).toBe(false);
  });

  it("safeEvaluate returns true for invalid group shape", () => {
    expect(safeEvaluateSmartFilterGroup(null, {}, Date.now())).toBe(true);
    expect(safeEvaluateSmartFilterGroup({ foo: 1 }, {}, Date.now())).toBe(true);
  });
});
