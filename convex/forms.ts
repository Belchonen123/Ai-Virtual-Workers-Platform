import { type MutationCtx, type QueryCtx } from "./_generated/server";
import { callerWorkspaceDoc } from "./tenancy";
import { mutation, query, openMutation, openQuery } from "./functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { internal } from "./_generated/api";
import { workflowContactSnapshot } from "./workflowDispatch";
import { toE164 } from "../lib/phone";

const jsonObject = v.record(v.string(), v.any());

export const FIELD_TYPES = [
  "text",
  "email",
  "phone",
  "number",
  "select",
  "multiselect",
  "checkbox",
  "textarea",
  "date",
  "hidden",
] as const;

export type FormFieldType = (typeof FIELD_TYPES)[number];

const FIELD_TYPE_SET = new Set<string>(FIELD_TYPES);

const DEFAULT_WORKSPACE_SLUG = "default";

async function getDefaultWorkspaceIdInQuery(
  ctx: QueryCtx,
): Promise<Id<"workspaces"> | null> {
  const ws = await callerWorkspaceDoc(ctx);
  return ws?._id ?? null;
}

function slugify(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return s.length > 0 ? s : "form";
}

async function uniqueSlug(ctx: MutationCtx, base: string): Promise<string> {
  let slug = base;
  let n = 0;
  for (;;) {
    const hit = await ctx.db
      .query("forms")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!hit) return slug;
    n += 1;
    slug = `${base}-${n}`;
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function findContactByEmailInWorkspace(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  email: string,
) {
  const normalized = normalizeEmail(email);
  const hits = await ctx.db
    .query("contacts")
    .withIndex("by_email", (q) => q.eq("email", normalized))
    .collect();
  return hits.find((c) => c.workspaceId === workspaceId) ?? null;
}

async function findContactByPhoneInWorkspace(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  phoneE164: string,
) {
  const hits = await ctx.db
    .query("contacts")
    .withIndex("by_phoneE164", (q) => q.eq("phoneE164", phoneE164))
    .collect();
  return hits.find((c) => c.workspaceId === workspaceId) ?? null;
}

function stringifyForStorage(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (Array.isArray(v)) return v.map((x) => String(x)).join(", ");
  return String(v);
}

function parseAndValidateField(
  field: Record<string, unknown>,
  raw: unknown,
  hiddenDefaults: Record<string, string>,
): unknown {
  const type = String(field.type ?? "text");
  const key = String(field.key ?? "");
  const required = field.required === true;
  const label = String(field.label ?? key);

  if (type === "hidden") {
    const def =
      hiddenDefaults[key] ??
      (typeof field.defaultValue === "string" ? field.defaultValue : "") ??
      "";
    return def;
  }

  if (type === "checkbox") {
    const on =
      raw === true || raw === "true" || raw === "on" || raw === "1";
    if (on) return true;
    if (required) {
      throw new Error(`${label} is required`);
    }
    return false;
  }

  if (raw == null || (typeof raw === "string" && raw.trim() === "")) {
    if (required) {
      throw new Error(`${label} is required`);
    }
    return type === "multiselect" ? [] : "";
  }

  if (type === "multiselect") {
    const opts = Array.isArray(field.options)
      ? field.options.map((o) => String(o))
      : [];
    let arr: string[] = [];
    if (Array.isArray(raw)) {
      arr = raw.map((x) => String(x));
    } else if (typeof raw === "string") {
      arr = raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
    for (const x of arr) {
      if (!opts.includes(x)) {
        throw new Error(`${label}: invalid option`);
      }
    }
    if (required && arr.length === 0) {
      throw new Error(`${label} is required`);
    }
    return arr;
  }

  if (type === "select") {
    const opts = Array.isArray(field.options)
      ? field.options.map((o) => String(o))
      : [];
    const s = String(raw).trim();
    if (!opts.includes(s)) {
      throw new Error(`${label}: invalid option`);
    }
    return s;
  }

  if (type === "number") {
    const n = typeof raw === "number" ? raw : Number(String(raw).trim());
    if (!Number.isFinite(n)) {
      throw new Error(`${label}: invalid number`);
    }
    return n;
  }

  if (type === "email") {
    const s = String(raw).trim().toLowerCase();
    if (!s.includes("@")) {
      throw new Error(`${label}: invalid email`);
    }
    return s;
  }

  if (type === "phone") {
    const s = String(raw).trim();
    if (!toE164(s)) {
      throw new Error(`${label}: invalid phone`);
    }
    return s;
  }

  if (type === "date") {
    const s = String(raw).trim();
    if (!s) {
      if (required) throw new Error(`${label} is required`);
      return "";
    }
    if (Number.isNaN(Date.parse(s))) {
      throw new Error(`${label}: invalid date`);
    }
    return s;
  }

  /* text, textarea */
  return String(raw).trim();
}

function fieldStepIndex(f: Record<string, unknown>): number {
  const s = f.step;
  if (typeof s === "number" && Number.isFinite(s) && s >= 0) {
    return Math.floor(s);
  }
  return 0;
}

function maxStepIndex(fields: Record<string, unknown>[]): number {
  let m = 0;
  for (const f of fields) {
    m = Math.max(m, fieldStepIndex(f as Record<string, unknown>));
  }
  return m;
}

function conditionMatches(
  cond: unknown,
  data: Record<string, unknown>,
): boolean {
  if (!cond || typeof cond !== "object" || Array.isArray(cond)) {
    return false;
  }
  const c = cond as {
    field?: string;
    equals?: string;
    notEquals?: string;
    in?: unknown[];
  };
  const field = c.field;
  if (!field || typeof field !== "string") return false;
  const val = data[field];
  const str =
    val === undefined || val === null
      ? ""
      : Array.isArray(val)
        ? val.join(",")
        : String(val);

  if (c.equals !== undefined) {
    return str === String(c.equals);
  }
  if (Array.isArray(c.in)) {
    return c.in.some((x) => String(x) === str);
  }
  if (c.notEquals !== undefined) {
    return str !== String(c.notEquals);
  }
  return false;
}

function resolveNextStepIndex(
  form: Doc<"forms">,
  currentStep: number,
  data: Record<string, unknown>,
): number | null {
  const fields = form.fields as Record<string, unknown>[];
  const maxS = maxStepIndex(fields);

  const logic = form.stepLogic as { rules?: unknown } | undefined;
  const rules = Array.isArray(logic?.rules) ? logic!.rules : [];

  for (const r of rules) {
    if (!r || typeof r !== "object") continue;
    const after = (r as { afterStep?: unknown }).afterStep;
    if (typeof after !== "number" || !Number.isFinite(after)) continue;
    if (Math.floor(after) !== currentStep) continue;
    const cond = (r as { condition?: unknown }).condition;
    const gotoRaw = (r as { gotoStep?: unknown }).gotoStep;
    if (typeof gotoRaw !== "number" || !Number.isFinite(gotoRaw)) continue;
    if (!conditionMatches(cond, data)) continue;
    const goto = Math.max(0, Math.min(Math.floor(gotoRaw), maxS));
    return goto;
  }

  const seq = currentStep + 1;
  if (seq > maxS) return null;
  return seq;
}

/**
 * Validate and normalize only fields on visited steps (plus hidden). Used for final multi-step submit.
 */
function buildCleanedDataForVisitedSteps(
  fields: Record<string, unknown>[],
  merged: Record<string, unknown>,
  visitedSet: Set<number>,
): Record<string, unknown> {
  const hiddenDefaults = buildHiddenDefaults(fields);
  const cleaned: Record<string, unknown> = {};

  for (const rec of fields) {
    const f = rec as Record<string, unknown>;
    const key = String(f.key ?? "");
    if (!key) continue;
    const type = String(f.type ?? "text");
    const st = fieldStepIndex(f);

    if (type === "hidden") {
      cleaned[key] = parseAndValidateField(f, undefined, hiddenDefaults);
      continue;
    }
    if (!visitedSet.has(st)) continue;

    const raw = merged[key];
    try {
      cleaned[key] = parseAndValidateField(f, raw, hiddenDefaults);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(msg);
    }
  }

  return cleaned;
}

function buildHiddenDefaults(
  fields: Record<string, unknown>[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    if (String(f.type) !== "hidden") continue;
    const key = String(f.key ?? "");
    if (!key) continue;
    const dv = f.defaultValue;
    out[key] = dv == null ? "" : String(dv);
  }
  return out;
}

async function upsertContactFromSubmission(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  formSlug: string,
  fields: Record<string, unknown>[],
  data: Record<string, unknown>,
  attribution?: Record<string, string>,
): Promise<Id<"contacts">> {
  let email: string | undefined;
  let phoneRaw: string | undefined;
  let firstName: string | undefined;
  let lastName: string | undefined;
  let displayName: string | undefined;
  let company: string | undefined;
  let notes: string | undefined;
  const customFields: Record<string, string> = {};

  const reserved = new Set([
    "email",
    "phone",
    "firstName",
    "lastName",
    "displayName",
    "company",
    "notes",
  ]);

  for (const f of fields) {
    const key = String(f.key ?? "");
    if (!key) continue;
    const type = String(f.type ?? "text");
    const val = data[key];

    if (type === "email" && typeof val === "string") {
      email = normalizeEmail(val);
      continue;
    }
    if (type === "phone" && typeof val === "string") {
      phoneRaw = val.trim();
      continue;
    }
    if (key === "firstName" && typeof val === "string") {
      firstName = val.trim() || undefined;
      continue;
    }
    if (key === "lastName" && typeof val === "string") {
      lastName = val.trim() || undefined;
      continue;
    }
    if (key === "displayName" && typeof val === "string") {
      displayName = val.trim() || undefined;
      continue;
    }
    if (key === "company" && typeof val === "string") {
      company = val.trim() || undefined;
      continue;
    }
    if (key === "notes" && typeof val === "string") {
      notes = val.trim() || undefined;
      continue;
    }

    if (!reserved.has(key)) {
      customFields[key] = stringifyForStorage(val);
    }
  }

  if (attribution) {
    for (const [ak, av] of Object.entries(attribution)) {
      const t = String(av ?? "").trim();
      if (!t || !ak.startsWith("utm_")) continue;
      customFields[ak] = t.slice(0, 500);
    }
  }

  const phoneE164 = phoneRaw ? toE164(phoneRaw) : null;
  if (!email && !phoneE164) {
    throw new Error(
      "Include a valid email or phone field so we can save your contact.",
    );
  }

  let contact =
    email != null
      ? await findContactByEmailInWorkspace(ctx, workspaceId, email)
      : null;
  if (!contact && phoneE164) {
    contact = await findContactByPhoneInWorkspace(ctx, workspaceId, phoneE164);
  }

  const now = Date.now();
  const source = `form:${formSlug}`;

  if (!contact) {
    const dn =
      displayName?.trim() ||
      [firstName, lastName].filter(Boolean).join(" ").trim() ||
      (email ? email.split("@")[0] : null) ||
      (phoneE164 ? phoneE164 : "Form submitter");

    const id = await ctx.db.insert("contacts", {
      displayName: dn,
      workspaceId,
      interactionCount: 0,
      createdAt: now,
      updatedAt: now,
      firstSeenSource: source,
      ...(email ? { email } : {}),
      ...(phoneRaw && phoneE164
        ? { phone: phoneRaw, phoneE164 }
        : {}),
      ...(firstName ? { firstName } : {}),
      ...(lastName ? { lastName } : {}),
      ...(company ? { company } : {}),
      ...(notes ? { notes } : {}),
      ...(Object.keys(customFields).length > 0 ? { customFields } : {}),
    });
    return id;
  }

  const patch: Partial<Doc<"contacts">> = {
    updatedAt: now,
  };
  if (email && !contact.email) patch.email = email;
  if (phoneRaw && phoneE164) {
    patch.phone = phoneRaw;
    patch.phoneE164 = phoneE164;
  }
  if (firstName) patch.firstName = firstName;
  if (lastName) patch.lastName = lastName;
  if (company) patch.company = company;
  if (notes) {
    patch.notes = contact.notes?.trim()
      ? `${contact.notes.trim()}\n${notes}`
      : notes;
  }
  if (displayName?.trim()) {
    patch.displayName = displayName.trim();
  } else if (firstName || lastName) {
    const merged = [firstName ?? contact.firstName, lastName ?? contact.lastName]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (merged) patch.displayName = merged;
  }

  const prevCustom = { ...(contact.customFields ?? {}) };
  for (const [k, val] of Object.entries(customFields)) {
    if (val !== "") prevCustom[k] = val;
  }
  if (Object.keys(prevCustom).length > 0) {
    patch.customFields = prevCustom;
  }

  if (!contact.firstSeenSource?.trim()) {
    patch.firstSeenSource = source;
  }

  await ctx.db.patch(contact._id, patch);
  return contact._id;
}

export const listForDefaultWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await getDefaultWorkspaceIdInQuery(ctx);
    if (!workspaceId) return [];
    const rows = await ctx.db
      .query("forms")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    return rows;
  },
});

export const get = query({
  args: { formId: v.id("forms") },
  handler: async (ctx, { formId }) => {
    const workspaceId = await getDefaultWorkspaceIdInQuery(ctx);
    if (!workspaceId) return null;
    const row = await ctx.db.get(formId);
    if (!row || row.workspaceId !== workspaceId) return null;
    return row;
  },
});

export const getPublicBySlug = openQuery({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const row = await ctx.db
      .query("forms")
      .withIndex("by_slug", (q) => q.eq("slug", slug.trim()))
      .first();
    if (!row) return null;
    return {
      _id: row._id,
      name: row.name,
      slug: row.slug,
      fields: row.fields,
      submitButtonText: row.submitButtonText,
      confirmationKind: row.confirmationKind,
      confirmationValue: row.confirmationValue,
      styling: row.styling ?? null,
      multiStep: row.multiStep === true,
      stepLogic: row.stepLogic ?? null,
      maxStepIndex: maxStepIndex(row.fields as Record<string, unknown>[]),
    };
  },
});

export const advanceFormStep = openMutation({
  args: {
    slug: v.string(),
    currentStep: v.number(),
    data: v.record(v.string(), v.any()),
  },
  handler: async (ctx, args) => {
    const form = await ctx.db
      .query("forms")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug.trim()))
      .first();
    if (!form) {
      throw new Error("Form not found");
    }
    if (form.multiStep !== true) {
      throw new Error("This form is not a multi-step survey");
    }

    const fields = form.fields as Record<string, unknown>[];
    const hiddenDefaults = buildHiddenDefaults(fields);
    const cur = Math.max(0, Math.floor(args.currentStep));
    const stepData: Record<string, unknown> = {};

    for (const rec of fields) {
      const f = rec as Record<string, unknown>;
      const key = String(f.key ?? "");
      if (!key) continue;
      const type = String(f.type ?? "text");
      const st = fieldStepIndex(f);

      if (type === "hidden") {
        stepData[key] = parseAndValidateField(f, undefined, hiddenDefaults);
        continue;
      }
      if (st !== cur) continue;

      const raw = args.data[key];
      try {
        stepData[key] = parseAndValidateField(f, raw, hiddenDefaults);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        throw new Error(msg);
      }
    }

    const merged: Record<string, unknown> = { ...args.data, ...stepData };
    const nextStep = resolveNextStepIndex(form, cur, merged);
    const maxS = maxStepIndex(fields);

    return {
      nextStep: nextStep,
      stepData,
      maxStepIndex: maxS,
      stepCount: maxS + 1,
    };
  },
});

export const listSubmissions = query({
  args: {
    formId: v.id("forms"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { formId, limit }) => {
    const workspaceId = await getDefaultWorkspaceIdInQuery(ctx);
    if (!workspaceId) return [];
    const form = await ctx.db.get(formId);
    if (!form || form.workspaceId !== workspaceId) return [];
    const lim = Math.min(Math.max(limit ?? 80, 1), 200);
    return await ctx.db
      .query("formSubmissions")
      .withIndex("by_formId_createdAt", (q) => q.eq("formId", formId))
      .order("desc")
      .take(lim);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    slug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const now = Date.now();
    const name = args.name.trim();
    if (!name) throw new Error("Name is required");

    const base = slugify(args.slug?.trim() || name);
    const slug = await uniqueSlug(ctx, base);

    const formId = await ctx.db.insert("forms", {
      workspaceId,
      name,
      slug,
      fields: [
        {
          key: "email",
          label: "Email",
          type: "email",
          required: true,
        },
      ],
      submitButtonText: "Submit",
      confirmationKind: "message",
      confirmationValue: "Thanks — we received your submission.",
      createdAt: now,
      updatedAt: now,
    });
    return formId;
  },
});

export const update = mutation({
  args: {
    formId: v.id("forms"),
    name: v.string(),
    slug: v.string(),
    fields: v.array(jsonObject),
    submitButtonText: v.string(),
    confirmationKind: v.string(),
    confirmationValue: v.string(),
    styling: v.optional(jsonObject),
    multiStep: v.optional(v.boolean()),
    stepLogic: v.optional(jsonObject),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const row = await ctx.db.get(args.formId);
    if (!row || row.workspaceId !== workspaceId) {
      throw new Error("Form not found");
    }

    const name = args.name.trim();
    if (!name) throw new Error("Name is required");

    let slug = slugify(args.slug);
    if (!slug) slug = row.slug;
    if (slug !== row.slug) {
      slug = await uniqueSlug(ctx, slug);
    }

    const fields: Record<string, unknown>[] = [];
    const keysSeen = new Set<string>();
    for (const raw of args.fields) {
      if (!raw || typeof raw !== "object") continue;
      const f = raw as Record<string, unknown>;
      const key = String(f.key ?? "").trim();
      const label = String(f.label ?? "").trim();
      const type = String(f.type ?? "text");
      if (!key || !label) throw new Error("Each field needs key and label");
      if (keysSeen.has(key)) throw new Error(`Duplicate field key: ${key}`);
      keysSeen.add(key);
      if (!FIELD_TYPE_SET.has(type)) {
        throw new Error(`Invalid field type: ${type}`);
      }
      const entry: Record<string, unknown> = {
        key,
        label,
        type,
        required: f.required === true,
      };
      const stepRaw = f.step;
      if (
        typeof stepRaw === "number" &&
        Number.isFinite(stepRaw) &&
        stepRaw >= 0
      ) {
        entry.step = Math.floor(stepRaw);
      }
      if (Array.isArray(f.options)) {
        entry.options = f.options.map((o) => String(o));
      }
      if (f.defaultValue !== undefined) {
        entry.defaultValue =
          f.defaultValue == null ? "" : String(f.defaultValue);
      }
      fields.push(entry);
    }

    if (fields.length === 0) throw new Error("Add at least one field");

    const hasIdentity = fields.some(
      (f) => f.type === "email" || f.type === "phone",
    );
    if (!hasIdentity) {
      throw new Error(
        "Add at least one Email or Phone field so submissions can create or match contacts.",
      );
    }

    if (args.multiStep === true) {
      const stepsSeen = new Set<number>();
      for (const f of fields) {
        stepsSeen.add(fieldStepIndex(f));
      }
      if (stepsSeen.size < 2) {
        throw new Error("Multi-step forms need fields on at least two different steps (0, 1, …).");
      }
    }

    const submitBtn = args.submitButtonText.trim() || "Submit";
    const ck = args.confirmationKind.trim();
    if (ck !== "message" && ck !== "redirect") {
      throw new Error('confirmationKind must be "message" or "redirect"');
    }
    const cv = args.confirmationValue.trim();
    if (!cv) throw new Error("Confirmation value is required");

    const patch: Record<string, unknown> = {
      name,
      slug,
      fields,
      submitButtonText: submitBtn,
      confirmationKind: ck,
      confirmationValue: cv,
      updatedAt: Date.now(),
    };
    if (args.styling !== undefined) {
      patch.styling = args.styling;
    }
    if (args.multiStep !== undefined) {
      patch.multiStep = args.multiStep;
    }
    if (args.multiStep === false) {
      patch.stepLogic = undefined;
    } else if (args.stepLogic !== undefined) {
      patch.stepLogic = args.stepLogic;
    }
    await ctx.db.patch(args.formId, patch);
  },
});

export const submitPublic = openMutation({
  args: {
    slug: v.string(),
    data: v.record(v.string(), v.any()),
    ipAddress: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    /** P12.2 — UTM params from landing URL; stored on contact.customFields (utm_*). */
    attribution: v.optional(v.record(v.string(), v.string())),
    /** Steps the respondent completed (0-based), required when form.multiStep is true */
    visitedSteps: v.optional(v.array(v.number())),
  },
  handler: async (ctx, args) => {
    const form = await ctx.db
      .query("forms")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug.trim()))
      .first();
    if (!form) {
      throw new Error("Form not found");
    }

    const fields = form.fields as Record<string, unknown>[];
    const hiddenDefaults = buildHiddenDefaults(fields);
    const merged: Record<string, unknown> = { ...args.data };

    let cleaned: Record<string, unknown>;

    if (form.multiStep === true) {
      const vs = args.visitedSteps;
      if (!vs || vs.length === 0) {
        throw new Error(
          "Multi-step surveys require visitedSteps from the client (steps completed).",
        );
      }
      const visitedSet = new Set(vs.map((n) => Math.max(0, Math.floor(n))));
      cleaned = buildCleanedDataForVisitedSteps(fields, merged, visitedSet);
    } else {
      cleaned = {};
      for (const f of fields) {
        const rec = f as Record<string, unknown>;
        const key = String(rec.key ?? "");
        if (!key) continue;
        const raw =
          rec.type === "hidden" ? undefined : merged[key];
        try {
          cleaned[key] = parseAndValidateField(rec, raw, hiddenDefaults);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          throw new Error(msg);
        }
      }
    }

    const contactId = await upsertContactFromSubmission(
      ctx,
      form.workspaceId,
      form.slug,
      fields,
      cleaned,
      args.attribution,
    );

    const now = Date.now();
    const submissionId = await ctx.db.insert("formSubmissions", {
      workspaceId: form.workspaceId,
      formId: form._id,
      contactId,
      data: cleaned as Record<string, unknown>,
      ipAddress: args.ipAddress?.trim() || undefined,
      userAgent: args.userAgent?.trim().slice(0, 512) || undefined,
      createdAt: now,
    });

    const contactDoc = await ctx.db.get(contactId);
    if (contactDoc) {
      await ctx.runMutation(internal.workflowDispatch.emit, {
        workspaceId: form.workspaceId,
        kind: "form.submitted",
        payload: {
          contactId,
          formId: form._id,
          formSlug: form.slug,
          submissionId,
          formSource: `form:${form.slug}`,
          data: cleaned,
          contact: workflowContactSnapshot(contactDoc),
        },
      });
    }

    let submissionSummary = "";
    try {
      submissionSummary = JSON.stringify(cleaned, null, 2);
      if (submissionSummary.length > 8000) {
        submissionSummary = `${submissionSummary.slice(0, 8000)}\n… (truncated)`;
      }
    } catch {
      submissionSummary = String(cleaned);
    }
    const contactBits = contactDoc
      ? [
          contactDoc.email ? `Email: ${contactDoc.email}` : null,
          contactDoc.phone ? `Phone: ${contactDoc.phone}` : null,
        ]
          .filter(Boolean)
          .join("\n")
      : "";
    await ctx.scheduler.runAfter(0, internal.inquiryNotifications.sendInquiryEmail, {
      subject: `Form submission: ${form.slug}`,
      textBody: [
        `Form: ${form.name?.trim() || form.slug} (/${form.slug})`,
        `Submission ID: ${submissionId}`,
        contactBits || null,
        "",
        submissionSummary,
      ]
        .filter(Boolean)
        .join("\n"),
    });

    return {
      submissionId,
      contactId,
      confirmationKind: form.confirmationKind,
      confirmationValue: form.confirmationValue,
    };
  },
});

export const remove = mutation({
  args: { formId: v.id("forms") },
  handler: async (ctx, { formId }) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const row = await ctx.db.get(formId);
    if (!row || row.workspaceId !== workspaceId) {
      throw new Error("Form not found");
    }
    const subs = await ctx.db
      .query("formSubmissions")
      .withIndex("by_formId_createdAt", (q) => q.eq("formId", formId))
      .collect();
    for (const s of subs) {
      await ctx.db.delete(s._id);
    }
    await ctx.db.delete(formId);
  },
});
