/**
 * Validates AI / import payloads for the workflow builder (flat steps + trigger).
 */

import { LINEAR_WORKFLOW_STEP_KINDS } from "./workflowStepDescriptors";
import {
  WORKFLOW_TRIGGER_OPTIONS,
  type TriggerFilterKey,
} from "./workflowTriggerCatalog";
import {
  findWorkflowEntryId,
  type PersistedWorkflowStep,
} from "./workflowTree";

const TRIGGER_KINDS = new Set(WORKFLOW_TRIGGER_OPTIONS.map((o) => o.value));
const STEP_KINDS = new Set<string>(LINEAR_WORKFLOW_STEP_KINDS);

const FILTER_KEYS = new Set<TriggerFilterKey>([
  "tagsContains",
  "tagAdded",
  "dispositionEquals",
  "sourceEquals",
]);

export type ValidatedWorkflowDraft = {
  name: string;
  description?: string;
  enabled: boolean;
  trigger: Record<string, unknown>;
  steps: PersistedWorkflowStep[];
};

function parseSteps(raw: unknown, errors: string[]): PersistedWorkflowStep[] | null {
  if (!Array.isArray(raw)) {
    errors.push("steps must be an array");
    return null;
  }
  if (raw.length === 0) {
    errors.push("steps must be non-empty");
    return null;
  }
  const steps: PersistedWorkflowStep[] = [];
  let i = 0;
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`steps[${i}] must be an object`);
      return null;
    }
    const o = item as Record<string, unknown>;
    const id = o.id;
    const kind = o.kind;
    if (typeof id !== "string" || !id.trim()) {
      errors.push(`steps[${i}].id must be a non-empty string`);
      return null;
    }
    if (typeof kind !== "string" || !STEP_KINDS.has(kind)) {
      errors.push(`steps[${i}].kind is invalid or unsupported: ${String(kind)}`);
      return null;
    }
    const cfg = o.config;
    if (cfg != null && (typeof cfg !== "object" || Array.isArray(cfg))) {
      errors.push(`steps[${i}].config must be a plain object`);
      return null;
    }
    const next = o.next;
    if (next !== undefined && (typeof next !== "string" || !next.trim())) {
      errors.push(`steps[${i}].next must be a non-empty string when set`);
      return null;
    }
    let branches: PersistedWorkflowStep["branches"];
    const brRaw = o.branches;
    if (brRaw !== undefined) {
      if (!Array.isArray(brRaw)) {
        errors.push(`steps[${i}].branches must be an array`);
        return null;
      }
      branches = [];
      for (let j = 0; j < brRaw.length; j++) {
        const b = brRaw[j];
        if (!b || typeof b !== "object") {
          errors.push(`steps[${i}].branches[${j}] invalid`);
          return null;
        }
        const bo = b as Record<string, unknown>;
        const nextId = bo.nextId;
        if (typeof nextId !== "string" || !nextId.trim()) {
          errors.push(`steps[${i}].branches[${j}].nextId must be a non-empty string`);
          return null;
        }
        const key =
          typeof bo.key === "string" ? bo.key : bo.condition === true
            ? "true"
            : bo.condition === false
              ? "false"
              : undefined;
        if (key !== "true" && key !== "false") {
          errors.push(
            `steps[${i}].branches[${j}] needs key "true" or "false" (or legacy condition boolean)`,
          );
          return null;
        }
        branches.push({ key, nextId: nextId.trim() });
      }
    }
    if (kind === "if_condition") {
      if (next !== undefined) {
        errors.push(`steps[${i}]: if_condition must not use linear "next" (use branches only)`);
        return null;
      }
      if (!branches?.length) {
        errors.push(`steps[${i}]: if_condition needs at least one branch`);
        return null;
      }
    }
    steps.push({
      id: id.trim(),
      kind,
      config:
        cfg && typeof cfg === "object" && !Array.isArray(cfg)
          ? (cfg as Record<string, unknown>)
          : {},
      ...(typeof next === "string" && next.trim() ? { next: next.trim() } : {}),
      ...(branches?.length ? { branches } : {}),
    });
    i++;
  }
  return steps;
}

function validateGraph(steps: PersistedWorkflowStep[], errors: string[]): boolean {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const ids = new Set(steps.map((s) => s.id));
  if (ids.size !== steps.length) {
    errors.push("duplicate step ids");
    return false;
  }
  for (const s of steps) {
    if (s.next && !ids.has(s.next)) {
      errors.push(`step ${s.id} next points to unknown id: ${s.next}`);
      return false;
    }
    for (const b of s.branches ?? []) {
      if (!ids.has(b.nextId)) {
        errors.push(`step ${s.id} branch points to unknown id: ${b.nextId}`);
        return false;
      }
    }
  }

  const incomingCount = new Map<string, number>();
  for (const id of ids) {
    incomingCount.set(id, 0);
  }
  for (const s of steps) {
    if (s.next) {
      incomingCount.set(s.next, (incomingCount.get(s.next) ?? 0) + 1);
    }
    for (const b of s.branches ?? []) {
      incomingCount.set(b.nextId, (incomingCount.get(b.nextId) ?? 0) + 1);
    }
  }
  const heads = [...ids].filter((id) => (incomingCount.get(id) ?? 0) === 0);
  if (heads.length !== 1) {
    errors.push(
      heads.length === 0
        ? "workflow graph has no entry step (cycle or invalid links)"
        : `workflow graph must have exactly one entry step; found ${heads.length}`,
    );
    return false;
  }
  const entry = heads[0]!;
  const entryFromFind = findWorkflowEntryId(steps);
  if (entryFromFind !== entry) {
    errors.push("internal: entry id mismatch");
    return false;
  }
  for (const id of ids) {
    const inc = incomingCount.get(id) ?? 0;
    if (id === entry) {
      if (inc !== 0) {
        errors.push("entry step must have no incoming links");
        return false;
      }
    } else if (inc !== 1) {
      errors.push(
        `step ${id} must have exactly one incoming link (tree workflow); got ${inc}`,
      );
      return false;
    }
  }

  const visited = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const id = queue.pop()!;
    if (visited.has(id)) {
      continue;
    }
    visited.add(id);
    const s = byId.get(id);
    if (!s) {
      continue;
    }
    if (s.kind === "if_condition") {
      for (const b of s.branches ?? []) {
        queue.push(b.nextId);
      }
      continue;
    }
    if (s.next) {
      queue.push(s.next);
    }
  }
  if (visited.size !== steps.length) {
    errors.push("some steps are unreachable from the entry step");
    return false;
  }
  return true;
}

function parseTrigger(raw: unknown, errors: string[]): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push("trigger must be an object");
    return null;
  }
  const o = raw as Record<string, unknown>;
  const kind = o.kind;
  if (typeof kind !== "string" || !TRIGGER_KINDS.has(kind)) {
    errors.push(`trigger.kind must be one of the supported workflow trigger events`);
    return null;
  }
  const out: Record<string, unknown> = { kind };
  for (const key of FILTER_KEYS) {
    const v = o[key];
    if (v === undefined || v === null || v === "") {
      continue;
    }
    if (typeof v !== "string") {
      errors.push(`trigger.${key} must be a string when set`);
      return null;
    }
    out[key] = v;
  }
  return out;
}

/**
 * Returns a validated draft ready for `persistedStepsToTree` + `parseWorkflowTrigger(trigger)`.
 */
export function validateWorkflowDraft(data: unknown):
  | { ok: true; value: ValidatedWorkflowDraft }
  | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["root must be a JSON object"] };
  }
  const root = data as Record<string, unknown>;
  const name = root.name;
  if (typeof name !== "string" || !name.trim()) {
    errors.push("name must be a non-empty string");
  }
  const description =
    typeof root.description === "string" && root.description.trim()
      ? root.description.trim()
      : undefined;
  let enabled = false;
  if (root.enabled !== undefined && typeof root.enabled !== "boolean") {
    errors.push("enabled must be a boolean when set");
  } else if (typeof root.enabled === "boolean") {
    enabled = root.enabled;
  }
  const trig = parseTrigger(root.trigger, errors);
  const steps = parseSteps(root.steps, errors);
  if (errors.length || !trig || !steps) {
    return { ok: false, errors };
  }
  if (!validateGraph(steps, errors)) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      name: (name as string).trim(),
      description,
      enabled,
      trigger: trig,
      steps,
    },
  };
}
