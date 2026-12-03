import { describe, expect, it } from "vitest";

import { evaluateCondition } from "./workflow-conditions";

describe("evaluateCondition", () => {
  it("exists: true when field is present", () => {
    expect(
      evaluateCondition(
        { field: "contact.email", op: "exists", value: null },
        { contact: { email: "x@y" } },
      ),
    ).toBe(true);
  });

  it("exists: false when missing or null", () => {
    expect(
      evaluateCondition(
        { field: "contact.email", op: "exists", value: "ignored" },
        { contact: {} },
      ),
    ).toBe(false);
    expect(
      evaluateCondition(
        { field: "contact.email", op: "exists", value: undefined },
        { contact: { email: null } },
      ),
    ).toBe(false);
  });

  it("eq / neq with coercion", () => {
    const ctx = { contact: { age: 42 } };
    expect(
      evaluateCondition(
        { field: "contact.age", op: "eq", value: "42" },
        ctx,
      ),
    ).toBe(true);
    expect(
      evaluateCondition({ field: "contact.age", op: "neq", value: 41 }, ctx),
    ).toBe(true);
  });

  it("contains / starts_with / ends_with", () => {
    const ctx = { trigger: { summary: "Hello world" } };
    expect(
      evaluateCondition(
        { field: "trigger.summary", op: "contains", value: "world" },
        ctx,
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { field: "trigger.summary", op: "starts_with", value: "Hello" },
        ctx,
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { field: "trigger.summary", op: "ends_with", value: "world" },
        ctx,
      ),
    ).toBe(true);
  });

  it("gt / lt / gte / lte", () => {
    const ctx = { run: { count: 10 } };
    expect(
      evaluateCondition({ field: "run.count", op: "gt", value: 5 }, ctx),
    ).toBe(true);
    expect(
      evaluateCondition({ field: "run.count", op: "lt", value: "20" }, ctx),
    ).toBe(true);
    expect(
      evaluateCondition({ field: "run.count", op: "gte", value: 10 }, ctx),
    ).toBe(true);
    expect(
      evaluateCondition({ field: "run.count", op: "lte", value: 10 }, ctx),
    ).toBe(true);
  });

  it("in: membership with loose equality", () => {
    const ctx = { contact: { stage: "qualified" } };
    expect(
      evaluateCondition(
        { field: "contact.stage", op: "in", value: ["new", "qualified"] },
        ctx,
      ),
    ).toBe(true);
    expect(
      evaluateCondition(
        { field: "contact.stage", op: "in", value: ["new"] },
        ctx,
      ),
    ).toBe(false);
  });

  it("in: non-array value is false", () => {
    expect(
      evaluateCondition(
        { field: "a", op: "in", value: "nope" },
        { a: 1 },
      ),
    ).toBe(false);
  });

  it("empty field is false", () => {
    expect(
      evaluateCondition({ field: "  ", op: "exists", value: null }, { a: 1 }),
    ).toBe(false);
  });
});
