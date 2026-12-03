/**
 * JSON descriptors for linear workflow step config forms (session 1 — no branching).
 * Keys align with convex/workflowActions.ts step handlers.
 */

export type StepFieldType = "string" | "textarea" | "number" | "json" | "select";

export type StepFieldDescriptor = {
  key: string;
  label: string;
  type: StepFieldType;
  placeholder?: string;
  help?: string;
  options?: { value: string; label: string }[];
};

export type StepKindDescriptor = {
  kind: string;
  title: string;
  description?: string;
  fields: StepFieldDescriptor[];
  defaults: Record<string, unknown>;
};

const D: StepKindDescriptor[] = [
  {
    kind: "send_sms",
    title: "Send SMS",
    description: "Twilio; set Convex env for Twilio. Templates: {{contact.phoneE164}}",
    fields: [
      {
        key: "to",
        label: "To",
        type: "string",
        placeholder: "{{contact.phoneE164}}",
      },
      {
        key: "body",
        label: "Body",
        type: "textarea",
        placeholder: "Hi {{contact.firstName}}…",
      },
    ],
    defaults: { to: "{{contact.phoneE164}}", body: "" },
  },
  {
    kind: "send_email",
    title: "Send email",
    description: "Uses Resend. Supports {{contact.email}} etc.",
    fields: [
      { key: "to", label: "To", type: "string", placeholder: "{{contact.email}}" },
      { key: "subject", label: "Subject", type: "string", placeholder: "Hello" },
      {
        key: "body",
        label: "Body (HTML or plain)",
        type: "textarea",
        placeholder: "<p>…</p>",
      },
      {
        key: "fromAddress",
        label: "From (optional)",
        type: "string",
        placeholder: "verified@yourdomain.com",
      },
    ],
    defaults: {
      to: "{{contact.email}}",
      subject: "",
      body: "",
      fromAddress: "",
    },
  },
  {
    kind: "add_tag",
    title: "Add tag",
    fields: [{ key: "tag", label: "Tag", type: "string", placeholder: "vip" }],
    defaults: { tag: "" },
  },
  {
    kind: "remove_tag",
    title: "Remove tag",
    fields: [{ key: "tag", label: "Tag", type: "string", placeholder: "vip" }],
    defaults: { tag: "" },
  },
  {
    kind: "set_lead_stage",
    title: "Set lead stage",
    fields: [
      {
        key: "stage",
        label: "Stage key",
        type: "string",
        placeholder: "qualified",
      },
    ],
    defaults: { stage: "" },
  },
  {
    kind: "set_custom_field",
    title: "Set custom field",
    fields: [
      { key: "key", label: "Field key", type: "string", placeholder: "bookingDate" },
      {
        key: "value",
        label: "Value",
        type: "textarea",
        placeholder: "{{trigger.payload.summary}}",
      },
    ],
    defaults: { key: "", value: "" },
  },
  {
    kind: "create_follow_up",
    title: "Create follow-up",
    fields: [
      { key: "title", label: "Title", type: "string", placeholder: "Call back" },
      {
        key: "dueOffsetMs",
        label: "Due in (ms from now)",
        type: "number",
        placeholder: "86400000",
        help: "Default 86400000 = 24 hours",
      },
      {
        key: "priority",
        label: "Priority (optional)",
        type: "string",
        placeholder: "normal",
      },
    ],
    defaults: { title: "", dueOffsetMs: 86_400_000, priority: "" },
  },
  {
    kind: "move_deal_stage",
    title: "Move deal stage",
    description: "Updates the first deal linked to the contact.",
    fields: [
      {
        key: "stage",
        label: "Stage",
        type: "string",
        placeholder: "won",
      },
    ],
    defaults: { stage: "" },
  },
  {
    kind: "start_voice_call",
    title: "Start voice call",
    fields: [
      {
        key: "workerId",
        label: "Worker ID",
        type: "string",
        placeholder: "Convex workers table id",
      },
      {
        key: "fromNumber",
        label: "From number (optional)",
        type: "string",
        placeholder: "+1…",
      },
      {
        key: "toNumber",
        label: "Override To E.164 (optional)",
        type: "string",
        placeholder: "else uses contact phone",
      },
    ],
    defaults: { workerId: "", fromNumber: "", toNumber: "" },
  },
  {
    kind: "start_browser_run",
    title: "Start browser run",
    fields: [
      {
        key: "workerId",
        label: "Worker ID",
        type: "string",
        placeholder: "Convex workers table id",
      },
      {
        key: "naturalLanguageTask",
        label: "Task (plain English)",
        type: "textarea",
        placeholder: "Open the CRM and …",
      },
    ],
    defaults: { workerId: "", naturalLanguageTask: "" },
  },
  {
    kind: "http_webhook",
    title: "HTTP webhook",
    fields: [
      {
        key: "url",
        label: "URL",
        type: "string",
        placeholder: "https://example.com/hook",
      },
      {
        key: "headersJson",
        label: "Headers (JSON object, optional)",
        type: "json",
        placeholder: '{"Authorization":"Bearer …"}',
      },
      {
        key: "bodyTemplate",
        label: "Body (JSON template)",
        type: "textarea",
        placeholder: '{"contact":"{{contact.email}}"}',
      },
    ],
    defaults: { url: "", headersJson: "", bodyTemplate: "{}" },
  },
  {
    kind: "wait",
    title: "Wait",
    description: "Use one of: duration (ms), ISO until, or business-hours ms (wall clock in v1).",
    fields: [
      {
        key: "durationMs",
        label: "Duration (ms)",
        type: "number",
        placeholder: "30000",
      },
      {
        key: "until",
        label: "Until (ISO-8601)",
        type: "string",
        placeholder: "2026-04-30T12:00:00.000Z",
      },
      {
        key: "businessHoursAfter",
        label: "Business hours after (ms)",
        type: "number",
        placeholder: "leave empty if using duration",
      },
    ],
    defaults: { durationMs: undefined, until: "", businessHoursAfter: undefined },
  },
  {
    kind: "if_condition",
    title: "If / else",
    description:
      "Branch using one comparison on context paths: contact.*, trigger.*, run.*, workspace.* (same as template paths without {{ }}).",
    fields: [
      {
        key: "field",
        label: "Field (dot path)",
        type: "string",
        placeholder: "contact.email",
      },
      {
        key: "op",
        label: "Operator",
        type: "select",
        options: [
          { value: "eq", label: "equals" },
          { value: "neq", label: "not equals" },
          { value: "contains", label: "contains" },
          { value: "gt", label: "greater than" },
          { value: "lt", label: "less than" },
          { value: "exists", label: "exists (not null/undefined)" },
          { value: "starts_with", label: "starts with" },
        ],
      },
      {
        key: "value",
        label: "Value",
        type: "string",
        placeholder: 'text, true, false, or number — or "{{trigger.payload.x}}"',
        help: "Ignored for exists. Strings support {{ }} interpolation.",
      },
    ],
    defaults: { field: "", op: "eq", value: "" },
  },
  {
    kind: "assign_conversation",
    title: "Assign conversation",
    fields: [
      {
        key: "assignedTo",
        label: "Assigned to (user id)",
        type: "string",
        placeholder: "inbox user id",
      },
      {
        key: "channel",
        label: "Channel",
        type: "select",
        options: [
          { value: "email", label: "Email" },
          { value: "sms", label: "SMS" },
          { value: "voice", label: "Voice" },
        ],
      },
    ],
    defaults: { assignedTo: "", channel: "email" },
  },
];

const byKind = new Map<string, StepKindDescriptor>();
for (const d of D) {
  byKind.set(d.kind, d);
}

export const LINEAR_WORKFLOW_STEP_KINDS = D.map((x) => x.kind);

export function getStepKindDescriptor(
  kind: string,
): StepKindDescriptor | undefined {
  return byKind.get(kind);
}

export function defaultConfigForKind(kind: string): Record<string, unknown> {
  const d = byKind.get(kind);
  if (!d) {
    return {};
  }
  return { ...d.defaults };
}

/** Map UI http_webhook `headersJson` string → Convex `headers` object on save. */
export function normalizeStepConfigForSave(
  kind: string,
  config: Record<string, unknown>,
): Record<string, unknown> {
  if (kind !== "http_webhook") {
    return config;
  }
  const out = { ...config };
  const raw = out.headersJson;
  delete out.headersJson;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (s) {
      try {
        const parsed = JSON.parse(s) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          out.headers = parsed;
        }
      } catch {
        /* invalid JSON — omit headers */
      }
    }
  }
  return out;
}

/** Map stored `headers` → headersJson for editor */
export function normalizeStepConfigForEditor(
  kind: string,
  config: Record<string, unknown>,
): Record<string, unknown> {
  if (kind !== "http_webhook") {
    return { ...config };
  }
  const out = { ...config };
  const h = out.headers;
  delete out.headers;
  if (h && typeof h === "object" && !Array.isArray(h)) {
    try {
      out.headersJson = JSON.stringify(h, null, 2);
    } catch {
      out.headersJson = "";
    }
  } else {
    out.headersJson = typeof out.headersJson === "string" ? out.headersJson : "";
  }
  return out;
}
