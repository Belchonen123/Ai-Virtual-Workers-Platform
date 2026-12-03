import type { GenericActionCtx } from "convex/server";
import { internalAction, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import { contactEmailOptedOut, contactSmsOptedOut } from "./compliance";
import { workspaceBranchForTemplateRoot } from "../lib/merge-fields";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ActionResult =
  | { ok: true; output?: unknown }
  | { ok: false; error: string }
  | { wait: { until: number } };

/** Serialized step from `workflows.steps` (flat graph). */
export type WorkflowStep = {
  id: string;
  kind: string;
  config: Record<string, unknown>;
  next?: string;
  /** For `if_condition`: `key` is `"true"` | `"false"`; `nextId` is first step of that branch. */
  branches?: { key?: string; condition?: unknown; nextId: string }[];
};

/** Subset of workflowRuns needed for templating + I/O (tests may omit _id). */
export type WorkflowRunLike = {
  _id?: Id<"workflowRuns">;
  workspaceId: Id<"workspaces">;
  workflowId: Id<"workflows">;
  contactId?: Id<"contacts">;
  triggerEvent: Record<string, unknown>;
  status: string;
  currentStepId?: string;
  stepHistory: Record<string, unknown>[];
  startedAt: number;
};

export const WORKFLOW_STEP_KINDS = [
  "send_sms",
  "send_email",
  "add_tag",
  "remove_tag",
  "set_lead_stage",
  "set_custom_field",
  "create_follow_up",
  "move_deal_stage",
  "start_voice_call",
  "start_browser_run",
  "http_webhook",
  "wait",
  "if_condition",
  "assign_conversation",
] as const;

export type WorkflowStepKind = (typeof WORKFLOW_STEP_KINDS)[number];

// ---------------------------------------------------------------------------
// Interpolation: {{ contact.email }}, {{ trigger.payload.summary }}, …
// Root keys: contact, trigger, run, workspace
// ---------------------------------------------------------------------------

function getPath(root: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".").map((p) => p.trim()).filter(Boolean);
  let cur: unknown = root;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

/**
 * Replace `{{ dotted.path }}` using a merged root built by buildTemplateRoot.
 */
export function interpolate(
  template: string,
  root: Record<string, unknown>,
): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, rawPath: string) => {
    const path = String(rawPath).trim();
    const v = getPath(root, path);
    if (v === undefined || v === null) {
      return "";
    }
    if (typeof v === "object") {
      try {
        return JSON.stringify(v);
      } catch {
        return String(v);
      }
    }
    return String(v);
  });
}

function contactToTemplateBranch(
  c: Doc<"contacts">,
): Record<string, unknown> {
  const cf = c.customFields ?? {};
  return {
    _id: c._id,
    displayName: c.displayName,
    email: c.email ?? "",
    phone: c.phone ?? "",
    phoneE164: c.phoneE164 ?? "",
    firstName: c.firstName ?? "",
    lastName: c.lastName ?? "",
    tags: c.tags ?? [],
    leadStage: c.leadStage ?? "",
    company: c.company ?? "",
    jobTitle: c.jobTitle ?? "",
    customerId: c.customerId ?? null,
    customFields: { ...cf },
    workspaceId: c.workspaceId ?? null,
  };
}

export function buildTemplateRoot(
  run: WorkflowRunLike,
  contact: Doc<"contacts"> | null,
  workspace: Doc<"workspaces"> | null,
): Record<string, unknown> {
  const triggerPayload =
    run.triggerEvent && typeof run.triggerEvent === "object"
      ? (run.triggerEvent as Record<string, unknown>)
      : {};
  return {
    contact: contact ? contactToTemplateBranch(contact) : {},
    trigger: {
      payload: triggerPayload,
      ...triggerPayload,
    },
    run: {
      _id: run._id,
      status: run.status,
      currentStepId: run.currentStepId,
      workspaceId: run.workspaceId,
      workflowId: run.workflowId,
      contactId: run.contactId,
      startedAt: run.startedAt,
    },
    workspace: workspaceBranchForTemplateRoot(
      workspace
        ? {
            _id: workspace._id,
            name: workspace.name,
            slug: workspace.slug,
            defaultOutboundEmailFrom: workspace.defaultOutboundEmailFrom,
            customValues: workspace.customValues as
              | Record<string, unknown>
              | null
              | undefined,
          }
        : null,
    ),
  };
}

function ixConfig(
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(config)) {
    if (typeof val === "string") {
      out[k] = interpolate(val, root);
    } else if (typeof val === "number" || typeof val === "boolean") {
      out[k] = val;
    } else if (val && typeof val === "object" && !Array.isArray(val)) {
      out[k] = ixConfig(root, val as Record<string, unknown>);
    } else {
      out[k] = val;
    }
  }
  return out;
}

type AnyActionCtx = GenericActionCtx<DataModel>;

// ---------------------------------------------------------------------------
// Action implementations (called from ActionCtx — e.g. workflow runner action)
// ---------------------------------------------------------------------------

async function runSendSms(
  _ctx: AnyActionCtx,
  root: Record<string, unknown>,
  _run: WorkflowRunLike,
  contact: Doc<"contacts"> | null,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  void _run;
  if (contact && contactSmsOptedOut(contact)) {
    return { ok: false, error: "send_sms: recipient opted out" };
  }
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  if (!sid || !token || !from) {
    return {
      ok: false,
      error:
        "send_sms: set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER in Convex env.",
    };
  }
  const ix = ixConfig(root, config);
  const to = String(ix.to ?? "").trim();
  const body = String(ix.body ?? "");
  if (!to || !body) {
    return { ok: false, error: "send_sms: interpolated `to` and `body` required" };
  }
  const auth = Buffer.from(`${sid}:${token}`).toString("base64");
  const form = new URLSearchParams({ To: to, From: from, Body: body });
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    },
  );
  const text = await res.text();
  if (!res.ok) {
    return { ok: false, error: `Twilio ${res.status}: ${text.slice(0, 400)}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as { sid?: string };
  } catch {
    parsed = { raw: text };
  }
  return { ok: true, output: parsed };
}

async function runSendEmail(
  ctx: AnyActionCtx,
  root: Record<string, unknown>,
  run: WorkflowRunLike,
  contact: Doc<"contacts"> | null,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  if (!contact?._id || !run.workspaceId) {
    return { ok: false, error: "send_email: contact and workspace required" };
  }
  if (contactEmailOptedOut(contact)) {
    return { ok: false, error: "send_email: recipient opted out" };
  }
  const ix = ixConfig(root, config);
  const to = String(ix.to ?? "").trim();
  const subject = String(ix.subject ?? "").trim();
  const body = String(ix.body ?? "");
  const fromAddress =
    typeof ix.fromAddress === "string" ? ix.fromAddress.trim() : undefined;
  if (!to || !subject) {
    return { ok: false, error: "send_email: `to` and `subject` required after interpolate" };
  }
  const html = body.includes("<") ? body : `<p>${body.replace(/\n/g, "<br/>")}</p>`;
  try {
    const result = (await ctx.runAction(api.resend.sendEmail, {
      workspaceId: run.workspaceId,
      contactId: contact._id,
      to,
      subject,
      html,
      text: body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      ...(fromAddress ? { fromAddress } : {}),
    })) as { externalId?: string };
    return { ok: true, output: result };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runAddTag(
  ctx: AnyActionCtx,
  contact: Doc<"contacts"> | null,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  if (!contact) {
    return { ok: false, error: "add_tag: no contact on run" };
  }
  const tag = String(config.tag ?? "").trim();
  if (!tag) {
    return { ok: false, error: "add_tag: config.tag required" };
  }
  try {
    await ctx.runMutation(api.contacts.bulkTag, {
      ids: [contact._id],
      tag,
    });
    return { ok: true, output: { tag } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runRemoveTag(
  ctx: AnyActionCtx,
  contact: Doc<"contacts"> | null,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  if (!contact) {
    return { ok: false, error: "remove_tag: no contact" };
  }
  const tag = String(config.tag ?? "").trim();
  if (!tag) {
    return { ok: false, error: "remove_tag: config.tag required" };
  }
  const next = (contact.tags ?? []).filter(
    (t) => t.toLowerCase() !== tag.toLowerCase(),
  );
  try {
    const res = (await ctx.runMutation(api.contacts.update, {
      contactId: contact._id,
      tags: next,
    })) as { conflict?: boolean };
    if (res?.conflict) {
      return { ok: false, error: "remove_tag: contact update conflict" };
    }
    return { ok: true, output: { removed: tag, remaining: next } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runSetLeadStage(
  ctx: AnyActionCtx,
  contact: Doc<"contacts"> | null,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  if (!contact) {
    return { ok: false, error: "set_lead_stage: no contact" };
  }
  const stage = String(config.stage ?? "").trim();
  if (!stage) {
    return { ok: false, error: "set_lead_stage: config.stage required" };
  }
  try {
    const res = (await ctx.runMutation(api.contacts.update, {
      contactId: contact._id,
      leadStage: stage,
    })) as { conflict?: boolean };
    if (res?.conflict) {
      return { ok: false, error: "set_lead_stage: update conflict" };
    }
    return { ok: true, output: { leadStage: stage } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runSetCustomField(
  ctx: AnyActionCtx,
  contact: Doc<"contacts"> | null,
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  if (!contact) {
    return { ok: false, error: "set_custom_field: no contact" };
  }
  const ix = ixConfig(root, config);
  const key = String(ix.key ?? "").trim();
  const value = String(ix.value ?? "");
  if (!key) {
    return { ok: false, error: "set_custom_field: key required" };
  }
  const merged = { ...(contact.customFields ?? {}), [key]: value };
  try {
    const res = (await ctx.runMutation(api.contacts.update, {
      contactId: contact._id,
      customFields: merged,
    })) as { conflict?: boolean };
    if (res?.conflict) {
      return { ok: false, error: "set_custom_field: update conflict" };
    }
    return { ok: true, output: { key, value } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runCreateFollowUp(
  ctx: AnyActionCtx,
  run: WorkflowRunLike,
  contact: Doc<"contacts"> | null,
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  const ix = ixConfig(root, config);
  const title = String(ix.title ?? "").trim();
  const offset = Number(ix.dueOffsetMs ?? 86400000);
  if (!title) {
    return { ok: false, error: "create_follow_up: title required" };
  }
  if (!Number.isFinite(offset) || offset < 0) {
    return { ok: false, error: "create_follow_up: dueOffsetMs invalid" };
  }
  const dueAt = Date.now() + offset;
  const priority =
    typeof ix.priority === "string" && ix.priority.trim()
      ? ix.priority.trim()
      : undefined;
  try {
    const id = (await ctx.runMutation(api.followUps.create, {
      title,
      dueAt,
      ...(contact ? { contactId: contact._id } : {}),
      ...(run.contactId && !contact ? { contactId: run.contactId } : {}),
      ...(priority ? { priority } : {}),
    })) as Id<"followUps">;
    return { ok: true, output: { followUpId: id, dueAt } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runMoveDealStage(
  ctx: AnyActionCtx,
  contact: Doc<"contacts"> | null,
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  if (!contact) {
    return { ok: false, error: "move_deal_stage: no contact" };
  }
  const ix = ixConfig(root, config);
  const stage = String(ix.stage ?? "").trim();
  if (!stage) {
    return { ok: false, error: "move_deal_stage: stage required" };
  }
  const deals = (await ctx.runQuery(api.deals.listForContact, {
    contactId: contact._id,
  })) as Doc<"deals">[];
  const deal = deals[0];
  if (!deal) {
    return { ok: false, error: "move_deal_stage: no deal linked to contact" };
  }
  try {
    await ctx.runMutation(api.deals.update, {
      dealId: deal._id,
      stage,
    });
    return { ok: true, output: { dealId: deal._id, stage } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runStartVoiceCall(
  ctx: AnyActionCtx,
  contact: Doc<"contacts"> | null,
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  const ix = ixConfig(root, config);
  const workerId = ix.workerId as Id<"workers"> | undefined;
  if (!workerId) {
    return { ok: false, error: "start_voice_call: workerId required" };
  }
  const rawTo =
    String(ix.toNumber ?? ix.to ?? contact?.phoneE164 ?? contact?.phone ?? "").trim();
  if (!rawTo) {
    return { ok: false, error: "start_voice_call: no E.164 phone (config or contact)" };
  }
  const fromNumber =
    typeof ix.fromNumber === "string" ? ix.fromNumber.trim() : undefined;
  try {
    const result = await ctx.runAction(api.outboundCalls.startOutboundRetellCall, {
      workerId,
      toNumber: rawTo,
      ...(fromNumber ? { fromNumber } : {}),
    });
    return { ok: true, output: result };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runStartBrowserRun(
  ctx: AnyActionCtx,
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  const ix = ixConfig(root, config);
  const workerId = ix.workerId as Id<"workers"> | undefined;
  const naturalLanguageTask = String(
    ix.naturalLanguageTask ?? ix.task ?? "",
  ).trim();
  if (!workerId) {
    return { ok: false, error: "start_browser_run: workerId required" };
  }
  if (!naturalLanguageTask) {
    return {
      ok: false,
      error: "start_browser_run: naturalLanguageTask required",
    };
  }
  try {
    const result = await ctx.runAction(api.browserUseAutomation.runPlainEnglishTask, {
      workerId,
      taskDescription: naturalLanguageTask,
    });
    return { ok: true, output: result };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function runHttpWebhook(
  ctx: AnyActionCtx,
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  void ctx;
  const ix = ixConfig(root, config);
  const url = String(ix.url ?? "").trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    return { ok: false, error: "http_webhook: valid url required" };
  }
  const headers: Record<string, string> = { "content-type": "application/json" };
  const hdrRaw = ix.headers;
  if (hdrRaw && typeof hdrRaw === "object" && !Array.isArray(hdrRaw)) {
    for (const [k, v] of Object.entries(hdrRaw as Record<string, unknown>)) {
      headers[k] = String(v);
    }
  }
  let body: string;
  const tmpl = ix.bodyTemplate;
  if (typeof tmpl === "string") {
    const interpolated = interpolate(tmpl, root);
    try {
      JSON.parse(interpolated);
      body = interpolated;
    } catch {
      body = JSON.stringify({ text: interpolated });
    }
  } else if (tmpl != null) {
    body = JSON.stringify(tmpl);
  } else {
    body = JSON.stringify(root);
  }
  try {
    const res = await fetch(url, { method: "POST", headers, body });
    const text = await res.text().catch(() => "");
    return {
      ok: true,
      output: { status: res.status, bodyPreview: text.slice(0, 2000) },
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

function runWait(
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): ActionResult {
  const ix = ixConfig(root, config);
  if (typeof ix.durationMs === "number" && ix.durationMs >= 0) {
    return { wait: { until: Date.now() + ix.durationMs } };
  }
  if (typeof ix.until === "string" && ix.until.trim()) {
    const t = Date.parse(ix.until.trim());
    if (!Number.isNaN(t)) {
      return { wait: { until: t } };
    }
    return { ok: false, error: "wait: invalid ISO `until`" };
  }
  if (typeof ix.businessHoursAfter === "number" && ix.businessHoursAfter >= 0) {
    // P6.x: replace with business-hours calendar; for v1 wall-clock offset.
    return { wait: { until: Date.now() + ix.businessHoursAfter } };
  }
  return {
    ok: false,
    error: "wait: set durationMs, until (ISO), or businessHoursAfter (ms)",
  };
}

const IF_CONDITION_OPS = new Set([
  "eq",
  "neq",
  "contains",
  "gt",
  "lt",
  "exists",
  "starts_with",
]);

function coerceIfCompareValue(raw: unknown): unknown {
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

function ifLooseEq(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (a == null && b == null) {
    return true;
  }
  if (typeof a === "boolean" || typeof b === "boolean") {
    return Boolean(a) === Boolean(b);
  }
  if (typeof a === "number" && typeof b === "number" && Number.isFinite(a) && Number.isFinite(b)) {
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

function ifToNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) {
    return v;
  }
  if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) {
    return Number(v.trim());
  }
  return null;
}

function evaluateIfComparison(
  root: Record<string, unknown>,
  field: string,
  op: string,
  valueRaw: unknown,
): boolean {
  const path = field.trim();
  const actual = getPath(root, path);
  const expected = coerceIfCompareValue(valueRaw);

  switch (op) {
    case "exists":
      return actual !== undefined && actual !== null;
    case "eq":
      return ifLooseEq(actual, expected);
    case "neq":
      return !ifLooseEq(actual, expected);
    case "contains": {
      const a =
        actual == null
          ? ""
          : typeof actual === "string"
            ? actual
            : String(actual);
      const e = String(expected ?? "");
      return a.includes(e);
    }
    case "starts_with": {
      const a =
        actual == null
          ? ""
          : typeof actual === "string"
            ? actual
            : String(actual);
      const e = String(expected ?? "");
      return a.startsWith(e);
    }
    case "gt":
    case "lt": {
      const na = ifToNumber(actual);
      const nb = ifToNumber(expected);
      if (na === null || nb === null) {
        return false;
      }
      return op === "gt" ? na > nb : na < nb;
    }
    default:
      return false;
  }
}

function runIfCondition(
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): ActionResult {
  const field = String(config.field ?? "").trim();
  const op = String(config.op ?? "eq").trim();
  if (!field) {
    return { ok: false, error: "if_condition: field required" };
  }
  if (!IF_CONDITION_OPS.has(op)) {
    return { ok: false, error: `if_condition: invalid op "${op}"` };
  }

  let valueRaw: unknown = config.value;
  if (typeof valueRaw === "string") {
    valueRaw = interpolate(valueRaw, root);
  }

  let pass: boolean;
  try {
    pass = evaluateIfComparison(root, field, op, valueRaw);
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }

  return {
    ok: true,
    output: {
      branchKey: pass ? "true" : "false",
    },
  };
}

async function runAssignConversation(
  ctx: AnyActionCtx,
  run: WorkflowRunLike,
  contact: Doc<"contacts"> | null,
  root: Record<string, unknown>,
  config: Record<string, unknown>,
): Promise<ActionResult> {
  const ix = ixConfig(root, config);
  const assignedTo = String(ix.assignedTo ?? "").trim();
  if (!assignedTo) {
    return { ok: false, error: "assign_conversation: assignedTo required" };
  }
  if (!contact) {
    return { ok: false, error: "assign_conversation: contact required" };
  }
  const ch = String(ix.channel ?? "email").toLowerCase();
  if (ch !== "email" && ch !== "sms" && ch !== "voice") {
    return { ok: false, error: "assign_conversation: channel must be email|sms|voice" };
  }
  try {
    await ctx.runMutation(internal.inbox.workflowAssignConversation, {
      workspaceId: run.workspaceId,
      contactId: contact._id,
      channel: ch as "email" | "sms" | "voice",
      assignedToUserId: assignedTo,
    });
    return { ok: true, output: { assignedTo, channel: ch } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Run a single workflow step. Intended to be called from a workflow **action**
 * (needs `runAction` / `fetch` / Twilio).
 */
export async function runWorkflowStep(
  ctx: AnyActionCtx,
  args: {
    run: WorkflowRunLike;
    step: WorkflowStep;
    contact: Doc<"contacts"> | null;
    workspace: Doc<"workspaces"> | null;
  },
): Promise<ActionResult> {
  const { run, step, contact, workspace } = args;
  const root = buildTemplateRoot(run, contact, workspace);
  const kind = step.kind;
  const config = step.config ?? {};

  switch (kind) {
    case "send_sms":
      return runSendSms(ctx, root, run, contact, config);
    case "send_email":
      return runSendEmail(ctx, root, run, contact, config);
    case "add_tag":
      return runAddTag(ctx, contact, config);
    case "remove_tag":
      return runRemoveTag(ctx, contact, config);
    case "set_lead_stage":
      return runSetLeadStage(ctx, contact, config);
    case "set_custom_field":
      return runSetCustomField(ctx, contact, root, config);
    case "create_follow_up":
      return runCreateFollowUp(ctx, run, contact, root, config);
    case "move_deal_stage":
      return runMoveDealStage(ctx, contact, root, config);
    case "start_voice_call":
      return runStartVoiceCall(ctx, contact, root, config);
    case "start_browser_run":
      return runStartBrowserRun(ctx, root, config);
    case "http_webhook":
      return runHttpWebhook(ctx, root, config);
    case "wait":
      return runWait(root, config);
    case "if_condition":
      return runIfCondition(root, config);
    case "assign_conversation":
      return runAssignConversation(ctx, run, contact, root, config);
    default:
      return { ok: false, error: `Unknown step kind: ${kind}` };
  }
}

// ---------------------------------------------------------------------------
// Internal helpers for tests / runner
// ---------------------------------------------------------------------------

export const getContactDoc = internalQuery({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    return await ctx.db.get(contactId);
  },
});

export const getWorkspaceDoc = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    return await ctx.db.get(workspaceId);
  },
});

export const pickWorkflowIdForTests = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const w = await ctx.db
      .query("workflows")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .first();
    return w?._id ?? null;
  },
});

/**
 * Smoke-test one action in isolation with real workspace/contact IDs.
 * Convex dashboard: run `workflowActions.testRunStep` with args.
 */
export const testRunStep = internalAction({
  args: {
    kind: v.string(),
    config: v.record(v.string(), v.any()),
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    triggerFixture: v.optional(v.record(v.string(), v.any())),
  },
  handler: async (ctx, args) => {
    const [workspace, contact, workflowId] = await Promise.all([
      ctx.runQuery(internal.workflowActions.getWorkspaceDoc, {
        workspaceId: args.workspaceId,
      }),
      ctx.runQuery(internal.workflowActions.getContactDoc, {
        contactId: args.contactId,
      }),
      ctx.runQuery(internal.workflowActions.pickWorkflowIdForTests, {
        workspaceId: args.workspaceId,
      }),
    ]);
    if (!workspace) {
      return { ok: false as const, error: "workspace not found" };
    }
    if (!contact) {
      return { ok: false as const, error: "contact not found" };
    }
    if (!workflowId) {
      return {
        ok: false as const,
        error:
          "No workflow row in workspace — add a workflows doc for FK realism or extend test args.",
      };
    }
    const run: WorkflowRunLike = {
      workspaceId: args.workspaceId,
      workflowId,
      contactId: args.contactId,
      triggerEvent: args.triggerFixture ?? {
        summary: "fixture summary",
        booked: false,
      },
      status: "running",
      stepHistory: [],
      startedAt: Date.now(),
    };
    const step: WorkflowStep = {
      id: "test_step",
      kind: args.kind,
      config: args.config,
    };
    const result = await runWorkflowStep(ctx, { run, step, contact, workspace });
    return result;
  },
});
