/**
 * P11.2 — Nested smart list filters; leaf ops match P6.6 / workflow-conditions.
 *
 * Relative dates: for field `lastCallAt` or `lastContactedAt`, value may be
 * `{ relativeDays: number }` combined with `gte` / `lte` / `gt` / `lt` — resolved
 * against query time `nowMs` before calling `evaluateCondition`.
 */

import {
  evaluateCondition,
  type Condition,
  type ConditionOp,
} from "./workflow-conditions";

export type SmartFilter = {
  field: string;
  op: ConditionOp;
  value: unknown;
};

export type SmartFilterGroup = {
  logic: "AND" | "OR";
  filters: (SmartFilter | SmartFilterGroup)[];
};

export type { ConditionOp };

export function isSmartFilterGroup(x: unknown): x is SmartFilterGroup {
  if (typeof x !== "object" || x === null) return false;
  const g = x as SmartFilterGroup;
  return (
    (g.logic === "AND" || g.logic === "OR") &&
    Array.isArray(g.filters)
  );
}

function isLeafFilter(x: unknown): x is SmartFilter {
  if (typeof x !== "object" || x === null) return false;
  const f = x as SmartFilter;
  return typeof f.field === "string" && typeof f.op === "string" && "value" in f;
}

function isRelativeDaysValue(v: unknown): v is { relativeDays: number } {
  return (
    typeof v === "object" &&
    v !== null &&
    "relativeDays" in v &&
    typeof (v as { relativeDays: unknown }).relativeDays === "number" &&
    Number.isFinite((v as { relativeDays: number }).relativeDays) &&
    (v as { relativeDays: number }).relativeDays >= 0
  );
}

/** Resolve `{ relativeDays }` on date fields to epoch ms thresholds using `nowMs`. */
export function resolveSmartFilterTimes(
  node: SmartFilter | SmartFilterGroup,
  nowMs: number,
): SmartFilter | SmartFilterGroup {
  if (isSmartFilterGroup(node)) {
    return {
      ...node,
      filters: node.filters.map((f) => resolveSmartFilterTimes(f, nowMs)),
    };
  }
  const field = node.field;
  if (
    (field === "lastCallAt" || field === "lastContactedAt") &&
    isRelativeDaysValue(node.value)
  ) {
    const threshold = nowMs - node.value.relativeDays * 86400000;
    return { ...node, value: threshold };
  }
  return node;
}

/** `tags` is array: `contains` checks any tag (case-insensitive substring). */
function evaluateTagsFilter(filter: SmartFilter, ctx: Record<string, unknown>): boolean {
  const needle = String(filter.value ?? "").trim().toLowerCase();
  if (!needle) return false;
  const tags = ctx.tags;
  if (!Array.isArray(tags)) {
    const fallthrough = { ...filter, field: "tags" };
    return evaluateCondition(fallthrough as Condition, ctx);
  }
  if (filter.op === "contains") {
    return tags.some((t) => String(t).toLowerCase().includes(needle));
  }
  if (filter.op === "eq") {
    return tags.some((t) => String(t).toLowerCase() === needle);
  }
  if (filter.op === "in" && Array.isArray(filter.value)) {
    const set = new Set(
      (filter.value as unknown[]).map((v) => String(v).toLowerCase()),
    );
    return tags.some((t) => set.has(String(t).toLowerCase()));
  }
  const joined = tags.join(" ");
  return evaluateCondition(
    { ...filter, field: "tags_text", op: filter.op, value: filter.value } as Condition,
    { ...ctx, tags_text: joined },
  );
}

function evaluateOneFilter(
  filter: SmartFilter,
  ctx: Record<string, unknown>,
): boolean {
  if (filter.field === "tags") {
    return evaluateTagsFilter(filter, ctx);
  }
  return evaluateCondition(filter as Condition, ctx);
}

export function evaluateSmartFilterGroup(
  group: SmartFilterGroup,
  ctx: Record<string, unknown>,
): boolean {
  if (group.filters.length === 0) {
    return group.logic === "AND";
  }
  if (group.logic === "AND") {
    return group.filters.every((item) => {
      if (isSmartFilterGroup(item)) {
        return evaluateSmartFilterGroup(item, ctx);
      }
      if (isLeafFilter(item)) {
        return evaluateOneFilter(item, ctx);
      }
      return false;
    });
  }
  return group.filters.some((item) => {
    if (isSmartFilterGroup(item)) {
      return evaluateSmartFilterGroup(item, ctx);
    }
    if (isLeafFilter(item)) {
      return evaluateOneFilter(item, ctx);
    }
    return false;
  });
}

export function safeEvaluateSmartFilterGroup(
  group: unknown,
  ctx: Record<string, unknown>,
  nowMs: number,
): boolean {
  if (!isSmartFilterGroup(group)) {
    return true;
  }
  const resolved = resolveSmartFilterTimes(group, nowMs);
  if (!isSmartFilterGroup(resolved)) {
    return true;
  }
  return evaluateSmartFilterGroup(resolved, ctx);
}

/** Default single-row filter for new contact smart lists. */
export function defaultContactFilterGroup(): SmartFilterGroup {
  return {
    logic: "AND",
    filters: [{ field: "tags", op: "contains", value: "" }],
  };
}

/** Example segment for docs / quick-add (P11.2 acceptance). */
export function hotHomecareLeadsFilterGroup(): SmartFilterGroup {
  return {
    logic: "AND",
    filters: [
      { field: "tags", op: "contains", value: "homecare" },
      {
        field: "lastCallAt",
        op: "gte",
        value: { relativeDays: 30 },
      },
      { field: "leadStage", op: "eq", value: "qualified" },
    ],
  };
}
