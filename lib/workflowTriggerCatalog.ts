/**
 * Trigger kinds emitted by `workflowDispatch.emit` and filter keys supported by
 * `matchesTriggerFilter` in convex/workflowDispatch.ts
 */

export type TriggerFilterKey =
  | "tagsContains"
  | "tagAdded"
  | "dispositionEquals"
  | "sourceEquals";

export type TriggerKindOption = {
  value: string;
  label: string;
  description?: string;
  /** Shown when this trigger is selected */
  filterKeys: TriggerFilterKey[];
};

export const WORKFLOW_TRIGGER_OPTIONS: TriggerKindOption[] = [
  {
    value: "contact.created",
    label: "Contact created",
    description: "When a new contact is added to the workspace.",
    filterKeys: ["tagsContains"],
  },
  {
    value: "contact.updated",
    label: "Contact updated",
    filterKeys: ["tagsContains"],
  },
  {
    value: "contact.tagged",
    label: "Contact tagged",
    filterKeys: ["tagsContains", "tagAdded"],
  },
  {
    value: "call.ended",
    label: "Call ended",
    filterKeys: ["dispositionEquals", "tagsContains"],
  },
  {
    value: "call.analyzed",
    label: "Call summarized (outcome known)",
    filterKeys: ["dispositionEquals", "tagsContains"],
  },
  {
    value: "call.booked",
    label: "Call booked",
    filterKeys: ["tagsContains"],
  },
  {
    value: "message.received",
    label: "Message received",
    filterKeys: ["tagsContains"],
  },
  {
    value: "deal.stage_changed",
    label: "Deal stage changed",
    filterKeys: ["tagsContains"],
  },
  {
    value: "appointment.booked",
    label: "Appointment booked",
    filterKeys: ["tagsContains"],
  },
  {
    value: "form.submitted",
    label: "Form submitted",
    filterKeys: ["sourceEquals", "tagsContains"],
  },
];

export const TRIGGER_FILTER_LABELS: Record<TriggerFilterKey, string> = {
  tagsContains: "Contact has tag",
  tagAdded: "Tag added (this event)",
  dispositionEquals: "Disposition equals",
  sourceEquals: "Form source equals",
};

export function buildWorkflowTrigger(
  kind: string,
  filters: Partial<Record<TriggerFilterKey, string>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { kind };
  for (const [k, v] of Object.entries(filters)) {
    const t = (v ?? "").trim();
    if (t) {
      out[k] = t;
    }
  }
  return out;
}

export function parseWorkflowTrigger(raw: Record<string, unknown>): {
  kind: string;
  filters: Record<TriggerFilterKey, string>;
  cancelOnReply: boolean;
  sequence: boolean;
} {
  const kind =
    typeof raw.kind === "string" && raw.kind
      ? raw.kind
      : WORKFLOW_TRIGGER_OPTIONS[0]?.value ?? "contact.created";
  const filters: Record<TriggerFilterKey, string> = {
    tagsContains:
      typeof raw.tagsContains === "string" ? raw.tagsContains : "",
    tagAdded: typeof raw.tagAdded === "string" ? raw.tagAdded : "",
    dispositionEquals:
      typeof raw.dispositionEquals === "string" ? raw.dispositionEquals : "",
    sourceEquals: typeof raw.sourceEquals === "string" ? raw.sourceEquals : "",
  };
  return {
    kind,
    filters,
    cancelOnReply: raw.cancel_on_reply === true,
    sequence: raw.sequence === true,
  };
}

/** Merge P8.3 sequence flags + cancel-on-reply into a base trigger object. */
export function mergeSequenceTriggerFlags(
  base: Record<string, unknown>,
  opts: { sequence: boolean; cancelOnReply: boolean },
): Record<string, unknown> {
  const out = { ...base };
  if (opts.sequence) {
    out.sequence = true;
  } else {
    delete out.sequence;
  }
  if (opts.cancelOnReply) {
    out.cancel_on_reply = true;
  } else {
    delete out.cancel_on_reply;
  }
  return out;
}
