/**
 * Pure condition evaluation for workflow branching (P6.5 — shared server + client).
 */

export type ConditionOp =
  | "eq"
  | "neq"
  | "contains"
  | "gt"
  | "lt"
  | "gte"
  | "lte"
  | "exists"
  | "starts_with"
  | "ends_with"
  | "in";

export type Condition = {
  /** Dot path from ctx root, e.g. `contact.email` */
  field: string;
  op: ConditionOp;
  value: unknown;
};

function getPath(ctx: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) {
    return undefined;
  }
  let cur: unknown = ctx;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

function coerceCompareValue(raw: unknown): unknown {
  if (raw === null || raw === undefined) {
    return raw;
  }
  if (typeof raw === "number" || typeof raw === "boolean") {
    return raw;
  }
  const s = String(raw).trim();
  if (s === "true") {
    return true;
  }
  if (s === "false") {
    return false;
  }
  if (s === "") {
    return "";
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    return Number(s);
  }
  return s;
}

function looseEq(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (a == null && b == null) {
    return true;
  }
  if (typeof a === "boolean" || typeof b === "boolean") {
    return Boolean(a) === Boolean(b);
  }
  if (
    typeof a === "number" &&
    typeof b === "number" &&
    Number.isFinite(a) &&
    Number.isFinite(b)
  ) {
    return a === b;
  }
  if (typeof a === "number" && typeof b === "string") {
    return a === Number(b);
  }
  if (typeof a === "string" && typeof b === "number") {
    return Number(a) === b;
  }
  return String(a) === String(b);
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    return v;
  }
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) {
    return Number(v.trim());
  }
  return null;
}

function stringActual(actual: unknown): string {
  if (actual == null) {
    return "";
  }
  if (typeof actual === "string") {
    return actual;
  }
  return String(actual);
}

/**
 * Evaluate a single condition against a context object (e.g. workflow template root).
 * Empty `field` yields false. For `exists`, `value` is ignored. For `in`, `value` must be an array.
 */
export function evaluateCondition(
  condition: Condition,
  ctx: Record<string, unknown>,
): boolean {
  const path = (condition.field ?? "").trim();
  if (!path) {
    return false;
  }

  const actual = getPath(ctx, path);
  const op = condition.op;

  if (op === "exists") {
    return actual !== undefined && actual !== null;
  }

  const expected = coerceCompareValue(condition.value);

  switch (op) {
    case "eq":
      return looseEq(actual, expected);
    case "neq":
      return !looseEq(actual, expected);
    case "contains": {
      const a = stringActual(actual);
      const e = String(expected ?? "");
      return a.includes(e);
    }
    case "starts_with": {
      const a = stringActual(actual);
      const e = String(expected ?? "");
      return a.startsWith(e);
    }
    case "ends_with": {
      const a = stringActual(actual);
      const e = String(expected ?? "");
      return a.endsWith(e);
    }
    case "gt":
    case "lt":
    case "gte":
    case "lte": {
      const na = toNumber(actual);
      const nb = toNumber(expected);
      if (na === null || nb === null) {
        return false;
      }
      if (op === "gt") {
        return na > nb;
      }
      if (op === "lt") {
        return na < nb;
      }
      if (op === "gte") {
        return na >= nb;
      }
      return na <= nb;
    }
    case "in": {
      const list = condition.value;
      if (!Array.isArray(list)) {
        return false;
      }
      return list.some((item) => looseEq(actual, item));
    }
    default:
      return false;
  }
}
