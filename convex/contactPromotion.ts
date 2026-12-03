import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { findOrCreateByName } from "./customers";
import { recomputeCustomerStats } from "./customerStats";
import { isLeadStageKeyValid } from "./leadStages";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { internal } from "./_generated/api";
import { workflowContactSnapshot } from "./workflowDispatch";

/** Canonical field → alias labels (lowercase for matching). */
export const KEY_ALIASES: Record<string, string[]> = {
  fullName: [
    "contact name",
    "caller name",
    "customer name",
    "name",
    "full name",
    "patient name",
    "prospect name",
    "lead name",
    "client name",
  ],
  firstName: ["first name", "given name"],
  lastName: ["last name", "surname", "family name"],
  email: ["email", "email address", "e-mail"],
  company: [
    "company",
    "company name",
    "organization",
    "agency",
    "employer",
    "business",
    "business name",
    "contact business",
    "organization name",
    "practice",
    "practice name",
    "store name",
    "firm",
  ],
  jobTitle: ["job title", "title", "role", "position"],
  leadStage: ["lead stage", "status", "stage"],
};

const PLACEHOLDER_DISPLAY =
  /^(Caller |Demo · )/;

/**
 * Demo calls reuse one phone number for many made-up people, so a demo contact
 * takes its identity from the latest call instead of keeping the first one.
 */
function isDemoContact(contact: { tags?: string[] }): boolean {
  return contact.tags?.includes("actualizer_demo") ?? false;
}

/** Aligns with task extract disposition whitelist. */
const EXTRACT_DISPOSITION_WHITELIST = new Set([
  "booked",
  "info_only",
  "objection",
  "voicemail",
  "callback_requested",
  "failed",
  "other",
]);

function normalizeKeyForLookup(key: string): string {
  return key.trim().toLowerCase().replace(/\s+/g, " ");
}

function buildFieldsLookup(
  structuredFields: Record<string, string>,
): Map<string, string> {
  const m = new Map<string, string>();
  for (const [k, v] of Object.entries(structuredFields)) {
    m.set(normalizeKeyForLookup(k), v);
  }
  return m;
}

function usableValue(raw: string | undefined | null): boolean {
  if (raw == null) return false;
  const t = raw.trim();
  if (!t) {
    return false;
  }
  const low = t.toLowerCase();
  if (
    low === "not stated" ||
    low === "n/a" ||
    low === "na" ||
    low === "unknown" ||
    low === "none" ||
    low === "n/a."
  ) {
    return false;
  }
  return true;
}

function resolveFromAliases(
  lookup: Map<string, string>,
  aliases: string[],
): string | null {
  for (const alias of aliases) {
    const val = lookup.get(alias);
    if (val !== undefined && usableValue(val)) {
      return val.trim();
    }
  }
  return null;
}

function allAliasKeysNormalized(): Set<string> {
  const s = new Set<string>();
  for (const aliases of Object.values(KEY_ALIASES)) {
    for (const a of aliases) {
      s.add(a);
    }
  }
  return s;
}

/** "Booking date" → bookingdate */
function toCustomFieldKey(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, "");
}

function splitFullName(full: string): { first: string; last: string } {
  const t = full.trim();
  const parts = t.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", last: "" };
  if (parts.length === 1) return { first: parts[0]!, last: "" };
  return { first: parts[0]!, last: parts.slice(1).join(" ") };
}

/**
 * Latest wins per normalized custom-field key from all `retell_tool_result` rows.
 */
export async function buildRetellToolCustomFieldOverlay(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
): Promise<Record<string, string>> {
  const rows = await ctx.db
    .query("capturedData")
    .withIndex("by_contactId_capturedAt", (q) => q.eq("contactId", contactId))
    .collect();
  const toolRows = rows.filter((r) => r.kind === "retell_tool_result");
  toolRows.sort((a, b) => a.capturedAt - b.capturedAt);
  const out: Record<string, string> = {};
  for (const r of toolRows) {
    const sf = r.structuredFields;
    if (!sf) continue;
    for (const [k, val] of Object.entries(sf)) {
      if (!usableValue(val)) continue;
      out[toCustomFieldKey(k)] = val.trim().slice(0, 500);
    }
  }
  return out;
}

/** Reconcile contact.customFields with captured Retell tool structured fields (tool wins on overlap). */
export async function mergeRetellToolCapturesIntoContactCustomFields(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
): Promise<void> {
  const contact = await ctx.db.get(contactId);
  if (!contact) {
    return;
  }
  const overlay = await buildRetellToolCustomFieldOverlay(ctx, contactId);
  if (Object.keys(overlay).length === 0) {
    return;
  }
  await ctx.db.patch(contactId, {
    customFields: { ...(contact.customFields ?? {}), ...overlay },
    updatedAt: Date.now(),
  });
}

/**
 * Apply `task_structured_extract` fields onto a contact (fuzzy keys, no clobber of good data).
 */
export async function promoteStructuredExtractToContact(
  ctx: MutationCtx,
  args: {
    contactId: Id<"contacts">;
    structuredFields: Record<string, string>;
    summary: string;
    disposition: string;
    taskId: Id<"tasks">;
  },
): Promise<void> {
  void args.taskId;

  const contact = await ctx.db.get(args.contactId);
  if (!contact) {
    return;
  }

  const toolOverlay = await buildRetellToolCustomFieldOverlay(
    ctx,
    args.contactId,
  );
  const toolCustomKeys = new Set(Object.keys(toolOverlay));

  const lookup = buildFieldsLookup(args.structuredFields);
  const resolvedFull = resolveFromAliases(lookup, KEY_ALIASES.fullName);
  let resolvedFirst = resolveFromAliases(lookup, KEY_ALIASES.firstName);
  let resolvedLast = resolveFromAliases(lookup, KEY_ALIASES.lastName);
  const resolvedEmail = resolveFromAliases(lookup, KEY_ALIASES.email);
  const resolvedCompany = resolveFromAliases(lookup, KEY_ALIASES.company);
  const resolvedJobTitle = resolveFromAliases(lookup, KEY_ALIASES.jobTitle);
  const resolvedLeadStage = resolveFromAliases(lookup, KEY_ALIASES.leadStage);

  if (
    resolvedFull &&
    !resolvedFirst &&
    !resolvedLast
  ) {
    const { first, last } = splitFullName(resolvedFull);
    resolvedFirst = first || null;
    resolvedLast = last || null;
  }

  const refresh = isDemoContact(contact);
  const patch: Record<string, unknown> = {
    updatedAt: Date.now(),
    lastCallAt: Date.now(),
    lastCallSummary: args.summary.trim().slice(0, 280),
  };

  if (EXTRACT_DISPOSITION_WHITELIST.has(args.disposition)) {
    patch.lastCallDisposition = args.disposition;
  }

  const displayReplaceName =
    resolvedFull ??
    (resolvedFirst || resolvedLast
      ? [resolvedFirst ?? "", resolvedLast ?? ""].filter(Boolean).join(" ").trim()
      : null);

  if (
    displayReplaceName &&
    usableValue(displayReplaceName) &&
    (refresh || PLACEHOLDER_DISPLAY.test(contact.displayName.trim()))
  ) {
    patch.displayName = displayReplaceName;
  }

  if (resolvedFirst && usableValue(resolvedFirst) && (refresh || !contact.firstName?.trim())) {
    patch.firstName = resolvedFirst;
  }
  if (resolvedLast && usableValue(resolvedLast) && (refresh || !contact.lastName?.trim())) {
    patch.lastName = resolvedLast;
  }

  if (resolvedEmail && usableValue(resolvedEmail) && !contact.email?.trim()) {
    patch.email = resolvedEmail;
  }

  if (
    resolvedCompany &&
    usableValue(resolvedCompany) &&
    (refresh || !contact.company?.trim())
  ) {
    patch.company = resolvedCompany;
  }

  if (
    resolvedJobTitle &&
    usableValue(resolvedJobTitle) &&
    (refresh || !contact.jobTitle?.trim())
  ) {
    patch.jobTitle = resolvedJobTitle;
  }

  if (
    resolvedLeadStage &&
    usableValue(resolvedLeadStage) &&
    !contact.leadStage?.trim()
  ) {
    const ws =
      contact.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx));
    const raw = resolvedLeadStage.trim();
    const normalized = raw.toLowerCase().replace(/\s+/g, "_");
    const candidates =
      raw === normalized ? [raw] : [raw, normalized];
    for (const c of candidates) {
      if (await isLeadStageKeyValid(ctx, ws, c)) {
        patch.leadStage = c;
        break;
      }
    }
  }

  const promotedAliasSet = allAliasKeysNormalized();
  const mergedCustom: Record<string, string> = {
    ...(contact.customFields ?? {}),
  };
  for (const [k, v] of Object.entries(args.structuredFields)) {
    const nk = normalizeKeyForLookup(k);
    if (promotedAliasSet.has(nk)) {
      continue;
    }
    if (!usableValue(v)) {
      continue;
    }
    const ck = toCustomFieldKey(k);
    if (toolCustomKeys.has(ck)) {
      continue;
    }
    const trimmed = v.trim();
    const existingVal = mergedCustom[ck];
    if (!existingVal?.trim() || !usableValue(existingVal)) {
      mergedCustom[ck] = trimmed;
    }
  }
  for (const [ck, val] of Object.entries(toolOverlay)) {
    mergedCustom[ck] = val;
  }
  if (Object.keys(mergedCustom).length > 0) {
    patch.customFields = mergedCustom;
  }

  await ctx.db.patch(args.contactId, patch);

  if (args.disposition === "booked") {
    const fresh = await ctx.db.get(args.contactId);
    const wsId =
      fresh?.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx));
    await ctx.runMutation(internal.workflowDispatch.emit, {
      workspaceId: wsId,
      kind: "call.booked",
      payload: {
        contactId: args.contactId,
        taskId: args.taskId,
        disposition: args.disposition,
        contact: fresh ? workflowContactSnapshot(fresh) : { _id: args.contactId },
      },
    });
  }

  await linkContactToCompanyAccount(ctx, args.contactId, args.taskId);
}

/**
 * Makes sure a contact with a company belongs to that company's customer account,
 * and that the contact's calls and captured rows roll up to it. Creates the account
 * when it does not exist. A demo contact follows its latest company; any other
 * contact keeps the account it already has.
 *
 * A real contact is one person, so all of their calls belong to the account. A demo
 * contact stands in for a different made-up person on each call, so only the call
 * that named this company (`taskId`) is attributed to it.
 */
export async function linkContactToCompanyAccount(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
  taskId?: Id<"tasks">,
): Promise<Id<"customers"> | null> {
  const contact = await ctx.db.get(contactId);
  const companyName = contact?.company?.trim();
  if (!contact || !companyName) {
    return contact?.customerId ?? null;
  }
  if (contact.customerId && !isDemoContact(contact)) {
    return contact.customerId;
  }
  try {
    const email = contact.email?.trim();
    const domain =
      email && email.includes("@")
        ? (email.split("@").pop()?.trim().toLowerCase() ?? undefined)
        : undefined;
    const customerId = await findOrCreateByName(ctx, {
      name: companyName,
      // A free-mail domain says nothing about the company.
      domain: domain && !FREE_MAIL_DOMAINS.has(domain) ? domain : undefined,
      source: "voice_outbound",
      anchor: contact,
    });
    if (!customerId) {
      return contact.customerId ?? null;
    }
    const previous = contact.customerId;
    const now = Date.now();
    if (previous !== customerId) {
      await ctx.db.patch(contactId, { customerId, updatedAt: now });
    }
    const calls = await ctx.db
      .query("callLogs")
      .withIndex("by_contactId_startedAt", (q) => q.eq("contactId", contactId))
      .collect();
    const perCall = isDemoContact(contact);
    const belongs = (rowTaskId: Id<"tasks"> | undefined) =>
      !perCall || (taskId !== undefined && rowTaskId === taskId);
    for (const call of calls) {
      if (belongs(call.taskId)) {
        if (call.customerId !== customerId) {
          await ctx.db.patch(call._id, { customerId });
        }
      } else if (call.customerId === customerId) {
        await ctx.db.patch(call._id, { customerId: undefined });
      }
    }
    const captured = await ctx.db
      .query("capturedData")
      .withIndex("by_contactId_capturedAt", (q) => q.eq("contactId", contactId))
      .collect();
    for (const row of captured) {
      if (belongs(row.taskId)) {
        if (row.customerId !== customerId) {
          await ctx.db.patch(row._id, { customerId });
        }
      } else if (row.customerId === customerId) {
        await ctx.db.patch(row._id, { customerId: undefined });
      }
    }
    await recomputeCustomerStats(ctx, customerId);
    if (previous && previous !== customerId) {
      await recomputeCustomerStats(ctx, previous);
    }
    return customerId;
  } catch {
    /* linking must not fail promotion */
    return contact.customerId ?? null;
  }
}

const FREE_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
]);
