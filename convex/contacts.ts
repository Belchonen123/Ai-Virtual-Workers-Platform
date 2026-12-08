import { internalMutation, type MutationCtx } from "./_generated/server";
import { mutation, query } from "./functions";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { toE164 } from "../lib/phone";
import {
  incrementContactInteraction,
  recomputeContactStats,
} from "./contactStats";
import {
  assertLeadStageKeyAllowed,
  resolveContactWorkspaceId,
} from "./leadStages";
import { adjustCustomerContactCount, recomputeCustomerStats } from "./customerStats";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { diffPatch, record as recordAudit } from "./audit";
import { internal } from "./_generated/api";
import { workflowContactSnapshot } from "./workflowDispatch";
import { safeEvaluateSmartFilterGroup } from "../lib/smart-list-filters";
import {
  syncAfterMergeSourceDeleted,
  syncContactTagsChange,
} from "./tags";

type Acc = { count: number; lastAt: number };

type CreateOrUpdateResult =
  | { conflict: true; existingId: Id<"contacts"> }
  | { conflict: false };

function normalizeEmailInput(email: string): string {
  return email.trim().toLowerCase();
}

function assertValidEmail(emailTrimmed: string): void {
  if (!emailTrimmed.includes("@")) {
    throw new Error("Invalid email: must contain @");
  }
}

function phonePairFromInput(
  phoneRaw: string | undefined,
): { phone: string; phoneE164: string } | undefined {
  if (phoneRaw === undefined) {
    return undefined;
  }
  const phone = phoneRaw.trim();
  if (!phone) {
    return undefined;
  }
  const phoneE164 = toE164(phone);
  if (!phoneE164) {
    throw new Error("Invalid phone number");
  }
  return { phone, phoneE164 };
}

function strEmpty(s: string | undefined | null): boolean {
  return !s?.trim();
}

function bump(acc: Map<string, Acc>, contactId: Id<"contacts">, ts: number) {
  const key = contactId as string;
  const cur = acc.get(key) ?? { count: 0, lastAt: 0 };
  cur.count += 1;
  if (ts > cur.lastAt) cur.lastAt = ts;
  acc.set(key, cur);
}

function contactRowHasDemoTag(c: { tags?: string[] }): boolean {
  return c.tags?.includes("actualizer_demo") ?? false;
}

function contactSmartListCtx(
  c: Doc<"contacts">,
  lastContactedAt: number | null,
): Record<string, unknown> {
  return {
    lastCallAt: c.lastCallAt ?? null,
    lastContactedAt,
    lastCallDisposition: (c.lastCallDisposition ?? "").trim().toLowerCase(),
    tags: c.tags ?? [],
    leadStage: (c.leadStage ?? "").trim(),
    company: (c.company ?? "").trim(),
    displayName: c.displayName,
    email: (c.email ?? "").trim(),
    phone: (c.phone ?? "").trim(),
  };
}

type ContactTableRow = {
  _id: Id<"contacts">;
  displayName: string;
  phone: string | null;
  phoneE164: string | null;
  email: string | null;
  lastContactedAt: number | null;
  lastCallDisposition: string | null;
  totalInteractions: number;
  source: string | null;
  leadStage: string | null;
};

function sortContactTableRows(
  rows: ContactTableRow[],
  sortBy?: string,
  sortDir?: string,
): void {
  const dir = sortDir === "asc" ? 1 : -1;
  const by = (sortBy ?? "").trim() || "lastContactedAt";
  rows.sort((a, b) => {
    let cmp = 0;
    if (by === "displayName") {
      cmp = a.displayName.localeCompare(b.displayName, undefined, {
        sensitivity: "base",
      });
    } else if (by === "leadStage") {
      cmp = (a.leadStage ?? "").localeCompare(b.leadStage ?? "", undefined, {
        sensitivity: "base",
      });
    } else if (by === "totalInteractions") {
      cmp = a.totalInteractions - b.totalInteractions;
    } else if (by === "source") {
      cmp = (a.source ?? "").localeCompare(b.source ?? "", undefined, {
        sensitivity: "base",
      });
    } else {
      if (a.lastContactedAt == null && b.lastContactedAt == null) {
        cmp = a.displayName.localeCompare(b.displayName, undefined, {
          sensitivity: "base",
        });
      } else if (a.lastContactedAt == null) {
        cmp = 1;
      } else if (b.lastContactedAt == null) {
        cmp = -1;
      } else {
        cmp = b.lastContactedAt - a.lastContactedAt;
      }
    }
    if (cmp !== 0) return cmp * dir;
    return a.displayName.localeCompare(b.displayName, undefined, {
      sensitivity: "base",
    });
  });
}

/**
 * Contacts list: denormalized `lastCallAt` + `interactionCount` (fast). Use recompute: true for legacy scan.
 */
export const listForTable = query({
  args: {
    includeArchived: v.optional(v.boolean()),
    recompute: v.optional(v.boolean()),
    includeDemo: v.optional(v.boolean()),
    /** P11.2 — Smart list filter group (JSON). */
    filterGroup: v.optional(v.any()),
    sortBy: v.optional(v.string()),
    sortDir: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { includeArchived, recompute, includeDemo, filterGroup, sortBy, sortDir },
  ) => {
    const showDemo = includeDemo === true;
    const nowMs = Date.now();

    const applySmartFilterWithLastContacted = (
      contacts: Doc<"contacts">[],
      acc: Map<string, Acc>,
    ): Doc<"contacts">[] => {
      if (filterGroup === undefined || filterGroup === null) return contacts;
      return contacts.filter((c) => {
        const stats = acc.get(c._id as string);
        const lastContactedAt =
          stats && stats.count > 0 ? stats.lastAt : null;
        return safeEvaluateSmartFilterGroup(
          filterGroup,
          contactSmartListCtx(c, lastContactedAt),
          nowMs,
        );
      });
    };

    if (recompute === true) {
      const acc = new Map<string, Acc>();

      const callLogs = await ctx.db.query("callLogs").collect();
      for (const c of callLogs) {
        if (!c.contactId) continue;
        const ts = c.endedAt ?? c.startedAt ?? c.createdAt;
        bump(acc, c.contactId, ts);
      }

      const captured = await ctx.db.query("capturedData").collect();
      for (const row of captured) {
        if (!row.contactId) continue;
        bump(acc, row.contactId, row.capturedAt);
      }

      const contacts = await ctx.db.query("contacts").collect();
      let visible = contacts.filter(
        (c) => includeArchived === true || c.archived !== true,
      );
      if (!showDemo) {
        visible = visible.filter((c) => !contactRowHasDemoTag(c));
      }

      visible = applySmartFilterWithLastContacted(visible, acc);

      const rows: ContactTableRow[] = visible.map((c) => {
        const stats = acc.get(c._id as string);
        const tag = c.tags?.find((t) => t.trim().length > 0);
        const source =
          (tag && tag.trim()) || (c.leadStage && c.leadStage.trim()) || null;

        return {
          _id: c._id,
          displayName: c.displayName,
          phone: c.phone?.trim() || null,
          phoneE164: c.phoneE164 ?? null,
          email: c.email?.trim() || null,
          lastContactedAt: stats && stats.count > 0 ? stats.lastAt : null,
          lastCallDisposition: c.lastCallDisposition?.trim() || null,
          totalInteractions: stats?.count ?? 0,
          source,
          leadStage: c.leadStage?.trim() || null,
        };
      });

      sortContactTableRows(rows, sortBy ?? undefined, sortDir ?? undefined);

      return rows;
    }

    const contacts = await ctx.db.query("contacts").collect();
    let visible = contacts.filter(
      (c) => includeArchived === true || c.archived !== true,
    );
    if (!showDemo) {
      visible = visible.filter((c) => !contactRowHasDemoTag(c));
    }

    visible = visible.filter((c) => {
      if (filterGroup === undefined || filterGroup === null) return true;
      const lastContactedAt = c.lastCallAt ?? null;
      return safeEvaluateSmartFilterGroup(
        filterGroup,
        contactSmartListCtx(c, lastContactedAt),
        nowMs,
      );
    });

    const rows: ContactTableRow[] = visible.map((c) => {
      const tag = c.tags?.find((t) => t.trim().length > 0);
      const source =
        (tag && tag.trim()) || (c.leadStage && c.leadStage.trim()) || null;

      return {
        _id: c._id,
        displayName: c.displayName,
        phone: c.phone?.trim() || null,
        phoneE164: c.phoneE164 ?? null,
        email: c.email?.trim() || null,
        lastContactedAt: c.lastCallAt ?? null,
        lastCallDisposition: c.lastCallDisposition?.trim() || null,
        totalInteractions: c.interactionCount ?? 0,
        source,
        leadStage: c.leadStage?.trim() || null,
      };
    });

    sortContactTableRows(rows, sortBy ?? undefined, sortDir ?? undefined);

    return rows;
  },
});

/** Minimal rows for deal / account pickers — contacts linked to one customer. */
export const listForPickerByCustomer = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const rows = await ctx.db
      .query("contacts")
      .withIndex("by_customerId", (q) => q.eq("customerId", customerId))
      .collect();
    const out = rows
      .filter((c) => c.archived !== true)
      .map((c) => ({ _id: c._id, displayName: c.displayName }));
    out.sort((a, b) =>
      a.displayName.localeCompare(b.displayName, undefined, {
        sensitivity: "base",
      }),
    );
    return out;
  },
});

/** One-shot: recompute `interactionCount` / `lastCallAt` on every contact. Run after deploy. */
export const backfillContactStats = internalMutation({
  args: {},
  handler: async (ctx) => {
    const contacts = await ctx.db.query("contacts").collect();
    for (const c of contacts) {
      await recomputeContactStats(ctx, c._id);
    }
  },
});

/** Bulk export row (flat, human-readable associations). */
export const listForExport = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    limit: v.number(),
    ids: v.optional(v.array(v.id("contacts"))),
  },
  handler: async (ctx, args) => {
    const take = Math.min(Math.max(1, args.limit), 50000);
    let rows: Doc<"contacts">[];

    if (args.ids !== undefined && args.ids.length > 0) {
      const unique = [...new Set(args.ids)];
      const capped = unique.slice(0, take);
      rows = [];
      for (const id of capped) {
        const c = await ctx.db.get(id);
        if (c) {
          rows.push(c);
        }
      }
    } else {
      let req = ctx.db.query("contacts").withIndex("by_createdAt");
      if (args.from !== undefined && args.to !== undefined) {
        req = ctx.db
          .query("contacts")
          .withIndex("by_createdAt", (q) =>
            q.gte("createdAt", args.from!).lte("createdAt", args.to!),
          );
      } else if (args.from !== undefined) {
        req = ctx.db
          .query("contacts")
          .withIndex("by_createdAt", (q) => q.gte("createdAt", args.from!));
      } else if (args.to !== undefined) {
        req = ctx.db
          .query("contacts")
          .withIndex("by_createdAt", (q) => q.lte("createdAt", args.to!));
      }
      rows = await req.order("desc").take(take);
    }

    const customerIds = [
      ...new Set(rows.map((r) => r.customerId).filter(Boolean)),
    ] as Id<"customers">[];
    const customerNames = new Map<string, string>();
    for (const cid of customerIds) {
      const cust = await ctx.db.get(cid);
      if (cust) {
        customerNames.set(cid as string, cust.name);
      }
    }

    return rows.map((c) => ({
      id: c._id,
      displayName: c.displayName,
      firstName: c.firstName ?? "",
      lastName: c.lastName ?? "",
      email: c.email ?? "",
      phone: c.phone ?? "",
      phoneE164: c.phoneE164 ?? "",
      jobTitle: c.jobTitle ?? "",
      leadStage: c.leadStage ?? "",
      tags: c.tags?.join("; ") ?? "",
      notes: c.notes ?? "",
      company: c.company ?? "",
      customerId: c.customerId ?? "",
      customerName: c.customerId
        ? (customerNames.get(c.customerId as string) ?? "")
        : "",
      lastCallAt: c.lastCallAt ?? "",
      lastCallSummary: c.lastCallSummary ?? "",
      lastCallDisposition: c.lastCallDisposition ?? "",
      firstSeenSource: c.firstSeenSource ?? "",
      customFieldsJson: c.customFields ? JSON.stringify(c.customFields) : "",
      interactionCount: c.interactionCount ?? "",
      archived: c.archived === true ? "true" : "false",
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));
  },
});

/** Serialize size above this sends null payload + preview in contact detail timeline. */
const CAPTURED_DETAIL_PAYLOAD_MAX = 2000;
const CAPTURED_DETAIL_PREVIEW_LEN = 400;

function payloadForContactDetail(payload: Record<string, unknown>): {
  payload: Record<string, unknown> | null;
  payloadPreview: string | null;
} {
  let serialized: string;
  try {
    serialized = JSON.stringify(payload);
  } catch {
    return { payload, payloadPreview: null };
  }
  if (serialized.length > CAPTURED_DETAIL_PAYLOAD_MAX) {
    const preview =
      serialized.length <= CAPTURED_DETAIL_PREVIEW_LEN
        ? serialized
        : `${serialized.slice(0, CAPTURED_DETAIL_PREVIEW_LEN)}…`;
    return { payload: null, payloadPreview: preview };
  }
  return { payload, payloadPreview: null };
}

/** Minimal contact + workspace fields for template merge in composers. */
export const mergeProfile = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) {
      return null;
    }
    return {
      _id: contact._id,
      displayName: contact.displayName,
      firstName: contact.firstName?.trim() || null,
      lastName: contact.lastName?.trim() || null,
      email: contact.email?.trim() || null,
      phone: contact.phone?.trim() || null,
      phoneE164: contact.phoneE164?.trim() || null,
      jobTitle: contact.jobTitle?.trim() || null,
      company: contact.company?.trim() || null,
      leadStage: contact.leadStage?.trim() || null,
      tags: contact.tags ?? [],
      customFields: { ...(contact.customFields ?? {}) },
      workspaceId: contact.workspaceId ?? null,
    };
  },
});

export const detail = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) {
      return null;
    }

    const calls = await ctx.db
      .query("callLogs")
      .withIndex("by_contactId_startedAt", (q) => q.eq("contactId", contactId))
      .collect();

    const capturedRows = await ctx.db
      .query("capturedData")
      .withIndex("by_contactId_capturedAt", (q) =>
        q.eq("contactId", contactId),
      )
      .collect();

    const workerIds = new Set<Id<"workers">>();
    for (const c of calls) {
      if (c.workerId) workerIds.add(c.workerId);
    }
    for (const r of capturedRows) {
      if (r.workerId) workerIds.add(r.workerId);
    }

    const workerNames = new Map<Id<"workers">, string>();
    for (const wid of workerIds) {
      const w = await ctx.db.get(wid);
      workerNames.set(wid, w?.name ?? "Unknown worker");
    }

    const workerLabel = (id: Id<"workers"> | undefined) =>
      id ? (workerNames.get(id) ?? "Unknown worker") : null;

    type CallEntry = {
      interaction: "call";
      at: number;
      id: Id<"callLogs">;
      direction: "inbound" | "outbound";
      fromNumber: string;
      toNumber: string;
      startedAt: number | undefined;
      endedAt: number | undefined;
      durationMs: number | undefined;
      disposition: string;
      summary: string | undefined;
      recordingUrl: string | undefined;
      retellCallId: string | undefined;
      workerId: Id<"workers"> | undefined;
      workerName: string | null;
      taskId: Id<"tasks"> | undefined;
    };

    type CapturedEntry = {
      interaction: "captured";
      at: number;
      id: Id<"capturedData">;
      kind: string;
      label: string | undefined;
      sourceUrl: string | undefined;
      payload: Record<string, unknown> | null;
      payloadPreview: string | null;
      workerId: Id<"workers"> | undefined;
      workerName: string | null;
      taskId: Id<"tasks"> | undefined;
    };

    const timeline: (
      | CallEntry
      | CapturedEntry
      | {
          interaction: "booking" | "follow_up" | "draft";
          at: number;
          id: string;
          title: string;
          detail: string;
        }
    )[] = [];

    for (const log of calls) {
      const at = log.endedAt ?? log.startedAt ?? log.createdAt;
      timeline.push({
        interaction: "call",
        at,
        id: log._id,
        direction: log.direction,
        fromNumber: log.fromNumber,
        toNumber: log.toNumber,
        startedAt: log.startedAt,
        endedAt: log.endedAt,
        durationMs: log.durationMs,
        disposition: log.disposition,
        summary: log.summary,
        recordingUrl: log.recordingUrl,
        retellCallId: log.retellCallId,
        workerId: log.workerId,
        workerName: workerLabel(log.workerId ?? undefined),
        taskId: log.taskId,
      });
    }

    for (const row of capturedRows) {
      const pw = payloadForContactDetail(row.payload as Record<string, unknown>);
      timeline.push({
        interaction: "captured",
        at: row.capturedAt,
        id: row._id,
        kind: row.kind,
        label: row.label,
        sourceUrl: row.sourceUrl,
        payload: pw.payload,
        payloadPreview: pw.payloadPreview,
        workerId: row.workerId,
        workerName: workerLabel(row.workerId ?? undefined),
        taskId: row.taskId,
      });
    }

    const bookings = await ctx.db
      .query("calendlyBookings")
      .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
      .collect();
    for (const booking of bookings) {
      timeline.push({
        interaction: "booking",
        at: booking.startAt,
        id: booking._id,
        title: booking.eventName,
        detail: `${booking.status === "canceled" ? "Canceled" : "Booked"} · ${booking.inviteeEmail}`,
      });
    }

    const followUpCalls = await ctx.db
      .query("followUpCalls")
      .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
      .collect();
    for (const row of followUpCalls) {
      timeline.push({
        interaction: "follow_up",
        at: row.updatedAt,
        id: row._id,
        title: `Follow-up call · ${row.reason.replaceAll("_", " ")}`,
        detail: `${row.status}${row.lastOutcome ? ` · ${row.lastOutcome}` : ""}${row.holdReason ? ` · ${row.holdReason}` : ""}`,
      });
    }

    const drafts = await ctx.db
      .query("outreachDrafts")
      .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
      .collect();
    for (const draft of drafts) {
      timeline.push({
        interaction: "draft",
        at: draft.createdAt,
        id: draft._id,
        title: `${draft.channel === "email" ? "Email draft" : "Text draft"} · ${draft.status}`,
        detail: draft.body.slice(0, 280),
      });
    }

    timeline.sort((a, b) => b.at - a.at);

    return {
      contact: {
        _id: contact._id,
        displayName: contact.displayName,
        phone: contact.phone?.trim() || null,
        email: contact.email?.trim() || null,
        jobTitle: contact.jobTitle?.trim() || null,
        leadStage: contact.leadStage?.trim() || null,
        tags: contact.tags ?? [],
        notes: contact.notes?.trim() || null,
        customFields: { ...(contact.customFields ?? {}) },
        leadScore: contact.leadScore ?? null,
        leadScoreLabel: contact.leadScoreLabel ?? null,
        optedOutCalls: contact.optedOutCalls === true,
      },
      timeline,
    };
  },
});

export const getCapturedDataPayload = query({
  args: {
    contactId: v.id("contacts"),
    capturedDataId: v.id("capturedData"),
  },
  handler: async (ctx, { contactId, capturedDataId }) => {
    const row = await ctx.db.get(capturedDataId);
    if (!row || row.contactId !== contactId) {
      return null;
    }
    return row.payload as Record<string, unknown>;
  },
});

const optionalTrim = (s: string | undefined): string | undefined => {
  if (s === undefined) return undefined;
  const t = s.trim();
  return t.length > 0 ? t : undefined;
};

export const create = mutation({
  args: {
    displayName: v.string(),
    customerId: v.optional(v.id("customers")),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    jobTitle: v.optional(v.string()),
    leadStage: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    company: v.optional(v.string()),
    firstSeenSource: v.optional(v.string()),
    customFields: v.optional(v.record(v.string(), v.string())),
  },
  handler: async (ctx, args) => {
    const displayName = args.displayName.trim();
    if (!displayName) {
      throw new Error("displayName is required");
    }

    let emailNorm: string | undefined;
    if (args.email !== undefined && args.email.trim()) {
      emailNorm = normalizeEmailInput(args.email);
      assertValidEmail(emailNorm);
    }

    let phonePair: { phone: string; phoneE164: string } | undefined;
    if (args.phone !== undefined) {
      phonePair = phonePairFromInput(args.phone);
    }

    if (phonePair) {
      const ex = await ctx.db
        .query("contacts")
        .withIndex("by_phoneE164", (q) =>
          q.eq("phoneE164", phonePair!.phoneE164),
        )
        .first();
      if (ex) {
        return { conflict: true as const, existingId: ex._id };
      }
    }

    if (emailNorm) {
      const ex = await ctx.db
        .query("contacts")
        .withIndex("by_email", (q) => q.eq("email", emailNorm!))
        .first();
      if (ex) {
        return { conflict: true as const, existingId: ex._id };
      }
    }

    const now = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const leadNorm = optionalTrim(args.leadStage);
    if (leadNorm !== undefined) {
      await assertLeadStageKeyAllowed(ctx, workspaceId, leadNorm);
    }
    const contactId = await ctx.db.insert("contacts", {
      displayName,
      interactionCount: 0,
      updatedAt: now,
      createdAt: now,
      workspaceId,
      ...(args.customerId ? { customerId: args.customerId } : {}),
      ...(optionalTrim(args.firstName) !== undefined
        ? { firstName: optionalTrim(args.firstName) }
        : {}),
      ...(optionalTrim(args.lastName) !== undefined
        ? { lastName: optionalTrim(args.lastName) }
        : {}),
      ...(emailNorm ? { email: emailNorm } : {}),
      ...(phonePair ? { phone: phonePair.phone, phoneE164: phonePair.phoneE164 } : {}),
      ...(optionalTrim(args.jobTitle) !== undefined
        ? { jobTitle: optionalTrim(args.jobTitle) }
        : {}),
      ...(leadNorm !== undefined ? { leadStage: leadNorm } : {}),
      ...(args.tags && args.tags.length > 0 ? { tags: args.tags } : {}),
      ...(optionalTrim(args.notes) !== undefined
        ? { notes: optionalTrim(args.notes) }
        : {}),
      ...(optionalTrim(args.company) !== undefined
        ? { company: optionalTrim(args.company) }
        : {}),
      ...(optionalTrim(args.firstSeenSource) !== undefined
        ? { firstSeenSource: optionalTrim(args.firstSeenSource) }
        : {}),
      ...(args.customFields && Object.keys(args.customFields).length > 0
        ? { customFields: args.customFields }
        : {}),
    });

    if (args.tags && args.tags.length > 0) {
      await syncContactTagsChange(ctx, workspaceId, [], args.tags);
    }

    if (args.customerId) {
      await adjustCustomerContactCount(ctx, args.customerId, +1, now);
    }

    await recordAudit(ctx, {
      entity: "contact",
      entityId: contactId,
      action: "created",
      workspaceId,
    });

    const createdDoc = await ctx.db.get(contactId);
    if (createdDoc) {
      await ctx.runMutation(internal.workflowDispatch.emit, {
        workspaceId,
        kind: "contact.created",
        payload: { contact: workflowContactSnapshot(createdDoc) },
      });
    }

    return { conflict: false as const, contactId };
  },
});

export const update = mutation({
  args: {
    contactId: v.id("contacts"),
    displayName: v.optional(v.string()),
    customerId: v.optional(v.id("customers")),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    jobTitle: v.optional(v.string()),
    leadStage: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    company: v.optional(v.string()),
    firstSeenSource: v.optional(v.string()),
    customFields: v.optional(v.record(v.string(), v.string())),
  },
  handler: async (ctx, { contactId, ...fields }): Promise<CreateOrUpdateResult> => {
    const cur = await ctx.db.get(contactId);
    if (!cur) {
      throw new Error("Contact not found");
    }

    const patch: Record<string, unknown> = { updatedAt: Date.now() };

    if (fields.displayName !== undefined) {
      const d = fields.displayName.trim();
      if (!d) {
        throw new Error("displayName cannot be empty");
      }
      patch.displayName = d;
    }

    if (fields.customerId !== undefined) {
      const next = fields.customerId;
      if (cur.customerId !== next) {
        if (cur.customerId) {
          await adjustCustomerContactCount(ctx, cur.customerId, -1);
        }
        if (next) {
          await adjustCustomerContactCount(ctx, next, +1, Date.now());
        }
      }
      patch.customerId = next;
    }

    if (fields.firstName !== undefined) {
      patch.firstName = optionalTrim(fields.firstName);
    }
    if (fields.lastName !== undefined) {
      patch.lastName = optionalTrim(fields.lastName);
    }

    if (fields.email !== undefined) {
      const e = fields.email.trim();
      if (!e) {
        patch.email = undefined;
      } else {
        const emailNorm = normalizeEmailInput(e);
        assertValidEmail(emailNorm);
        const ex = await ctx.db
          .query("contacts")
          .withIndex("by_email", (q) => q.eq("email", emailNorm))
          .first();
        if (ex && ex._id !== contactId) {
          return { conflict: true, existingId: ex._id };
        }
        patch.email = emailNorm;
      }
    }

    if (fields.phone !== undefined) {
      const p = fields.phone.trim();
      if (!p) {
        patch.phone = undefined;
        patch.phoneE164 = undefined;
      } else {
        const pair = phonePairFromInput(p);
        if (!pair) {
          throw new Error("Invalid phone number");
        }
        const ex = await ctx.db
          .query("contacts")
          .withIndex("by_phoneE164", (q) => q.eq("phoneE164", pair.phoneE164))
          .first();
        if (ex && ex._id !== contactId) {
          return { conflict: true, existingId: ex._id };
        }
        patch.phone = pair.phone;
        patch.phoneE164 = pair.phoneE164;
      }
    }

    if (fields.jobTitle !== undefined) {
      patch.jobTitle = optionalTrim(fields.jobTitle);
    }
    if (fields.leadStage !== undefined) {
      const ls = optionalTrim(fields.leadStage);
      if (ls !== undefined) {
        const ws = await resolveContactWorkspaceId(ctx, cur);
        await assertLeadStageKeyAllowed(ctx, ws, ls);
      }
      patch.leadStage = ls;
    }
    if (fields.tags !== undefined) {
      patch.tags = fields.tags;
    }
    if (fields.notes !== undefined) {
      patch.notes = optionalTrim(fields.notes);
    }
    if (fields.company !== undefined) {
      patch.company = optionalTrim(fields.company);
    }
    if (fields.firstSeenSource !== undefined) {
      patch.firstSeenSource = optionalTrim(fields.firstSeenSource);
    }
    if (fields.customFields !== undefined) {
      const merged: Record<string, string> = { ...(cur.customFields ?? {}) };
      for (const [k, val] of Object.entries(fields.customFields)) {
        const trimmed = val.trim();
        if (trimmed === "") {
          delete merged[k];
        } else {
          merged[k] = trimmed;
        }
      }
      patch.customFields =
        Object.keys(merged).length > 0 ? merged : undefined;
    }

    if (fields.tags !== undefined) {
      const ws = await resolveContactWorkspaceId(ctx, cur);
      await syncContactTagsChange(ctx, ws, cur.tags, fields.tags);
    }

    const changes = diffPatch(
      cur as unknown as Record<string, unknown>,
      patch,
    );
    await ctx.db.patch(contactId, patch);
    if (changes) {
      await recordAudit(ctx, {
        entity: "contact",
        entityId: contactId,
        action: "updated",
        changes,
        workspaceId: cur.workspaceId,
      });
      const fresh = await ctx.db.get(contactId);
      const wsId =
        fresh?.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx));
      if (fresh) {
        await ctx.runMutation(internal.workflowDispatch.emit, {
          workspaceId: wsId,
          kind: "contact.updated",
          payload: {
            contact: workflowContactSnapshot(fresh),
            changes,
          },
        });
      }
    }
    return { conflict: false };
  },
});

const csvImportRow = v.object({
  displayName: v.string(),
  firstName: v.optional(v.string()),
  lastName: v.optional(v.string()),
  email: v.optional(v.string()),
  phone: v.optional(v.string()),
  company: v.optional(v.string()),
  jobTitle: v.optional(v.string()),
  leadStage: v.optional(v.string()),
  tags: v.optional(v.string()),
  notes: v.optional(v.string()),
});

/** Bulk CSV import — upserts by phoneE164 and/or email (same identity must resolve to one contact). */
export const bulkImport = mutation({
  args: { rows: v.array(csvImportRow) },
  handler: async (ctx, { rows }) => {
    type RowOutcome = {
      row: number;
      action: "inserted" | "updated" | "skipped";
      reason?: string;
      contactId?: string;
    };
    const results: RowOutcome[] = [];
    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 1;
      const row = rows[i];
      const displayName = (row.displayName ?? "").trim();
      if (!displayName) {
        results.push({
          row: rowNum,
          action: "skipped",
          reason: "empty displayName",
        });
        skipped += 1;
        continue;
      }

      let emailNorm: string | undefined;
      if (row.email !== undefined && row.email.trim()) {
        try {
          emailNorm = normalizeEmailInput(row.email);
          assertValidEmail(emailNorm);
        } catch {
          results.push({
            row: rowNum,
            action: "skipped",
            reason: "invalid email",
          });
          skipped += 1;
          continue;
        }
      }

      let phonePair: { phone: string; phoneE164: string } | undefined;
      if (row.phone !== undefined && row.phone.trim()) {
        phonePair = phonePairFromInput(row.phone);
        if (!phonePair) {
          results.push({
            row: rowNum,
            action: "skipped",
            reason: "invalid phone",
          });
          skipped += 1;
          continue;
        }
      }

      let byPhone: Doc<"contacts"> | null = null;
      let byEmail: Doc<"contacts"> | null = null;
      if (phonePair) {
        byPhone = await ctx.db
          .query("contacts")
          .withIndex("by_phoneE164", (q) =>
            q.eq("phoneE164", phonePair!.phoneE164),
          )
          .first();
      }
      if (emailNorm) {
        byEmail = await ctx.db
          .query("contacts")
          .withIndex("by_email", (q) => q.eq("email", emailNorm))
          .first();
      }
      if (byPhone && byEmail && byPhone._id !== byEmail._id) {
        results.push({
          row: rowNum,
          action: "skipped",
          reason: "email and phone match different contacts",
        });
        skipped += 1;
        continue;
      }

      const existing = byPhone ?? byEmail;

      const now = Date.now();

      let csvLeadStage: string | undefined;
      if (row.leadStage !== undefined && row.leadStage.trim()) {
        const ls = optionalTrim(row.leadStage)!;
        const ws = existing?.workspaceId ?? workspaceId;
        try {
          await assertLeadStageKeyAllowed(ctx, ws, ls);
          csvLeadStage = ls;
        } catch {
          results.push({
            row: rowNum,
            action: "skipped",
            reason: "invalid lead stage",
          });
          skipped += 1;
          continue;
        }
      }

      if (existing) {
        const patch: Record<string, unknown> = {
          updatedAt: now,
          displayName,
        };

        if (row.firstName !== undefined && row.firstName.trim()) {
          patch.firstName = optionalTrim(row.firstName);
        }
        if (row.lastName !== undefined && row.lastName.trim()) {
          patch.lastName = optionalTrim(row.lastName);
        }
        if (row.company !== undefined && row.company.trim()) {
          patch.company = optionalTrim(row.company);
        }
        if (row.jobTitle !== undefined && row.jobTitle.trim()) {
          patch.jobTitle = optionalTrim(row.jobTitle);
        }
        if (csvLeadStage !== undefined) {
          patch.leadStage = csvLeadStage;
        }
        if (row.notes !== undefined && row.notes.trim()) {
          patch.notes = optionalTrim(row.notes);
        }

        if (row.tags !== undefined && row.tags.trim()) {
          patch.tags = row.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
        }

        if (row.email !== undefined && row.email.trim()) {
          const ex = await ctx.db
            .query("contacts")
            .withIndex("by_email", (q) => q.eq("email", emailNorm!))
            .first();
          if (ex && ex._id !== existing._id) {
            results.push({
              row: rowNum,
              action: "skipped",
              reason: "email already used by another contact",
            });
            skipped += 1;
            continue;
          }
          patch.email = emailNorm;
        }

        if (row.phone !== undefined && row.phone.trim()) {
          const ex = await ctx.db
            .query("contacts")
            .withIndex("by_phoneE164", (q) =>
              q.eq("phoneE164", phonePair!.phoneE164),
            )
            .first();
          if (ex && ex._id !== existing._id) {
            results.push({
              row: rowNum,
              action: "skipped",
              reason: "phone already used by another contact",
            });
            skipped += 1;
            continue;
          }
          patch.phone = phonePair!.phone;
          patch.phoneE164 = phonePair!.phoneE164;
        }

        const updChanges = diffPatch(
          existing as unknown as Record<string, unknown>,
          patch,
        );
        const impWs = await resolveContactWorkspaceId(ctx, existing);
        if (patch.tags !== undefined) {
          await syncContactTagsChange(
            ctx,
            impWs,
            existing.tags,
            patch.tags as string[],
          );
        }
        await ctx.db.patch(existing._id, patch);
        if (updChanges) {
          await recordAudit(ctx, {
            entity: "contact",
            entityId: existing._id,
            action: "updated",
            changes: updChanges,
            workspaceId: existing.workspaceId,
          });
        }
        results.push({
          row: rowNum,
          action: "updated",
          contactId: existing._id,
        });
        updated += 1;
      } else {
        let tags: string[] | undefined;
        if (row.tags !== undefined && row.tags.trim()) {
          tags = row.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
        }

        const contactId = await ctx.db.insert("contacts", {
          displayName,
          interactionCount: 0,
          updatedAt: now,
          createdAt: now,
          workspaceId,
          ...(optionalTrim(row.firstName) !== undefined
            ? { firstName: optionalTrim(row.firstName) }
            : {}),
          ...(optionalTrim(row.lastName) !== undefined
            ? { lastName: optionalTrim(row.lastName) }
            : {}),
          ...(emailNorm ? { email: emailNorm } : {}),
          ...(phonePair
            ? { phone: phonePair.phone, phoneE164: phonePair.phoneE164 }
            : {}),
          ...(optionalTrim(row.jobTitle) !== undefined
            ? { jobTitle: optionalTrim(row.jobTitle) }
            : {}),
          ...(csvLeadStage !== undefined ? { leadStage: csvLeadStage } : {}),
          ...(tags && tags.length > 0 ? { tags } : {}),
          ...(optionalTrim(row.notes) !== undefined
            ? { notes: optionalTrim(row.notes) }
            : {}),
          ...(optionalTrim(row.company) !== undefined
            ? { company: optionalTrim(row.company) }
            : {}),
        });

        if (tags && tags.length > 0) {
          await syncContactTagsChange(ctx, workspaceId, [], tags);
        }

        await recordAudit(ctx, {
          entity: "contact",
          entityId: contactId,
          action: "created",
          workspaceId,
        });
        results.push({
          row: rowNum,
          action: "inserted",
          contactId,
        });
        inserted += 1;
      }
    }

    return {
      totalRows: rows.length,
      inserted,
      updated,
      skipped,
      errors,
      results,
    };
  },
});

export const archive = mutation({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    const cur = await ctx.db.get(contactId);
    if (!cur) {
      throw new Error("Contact not found");
    }
    const arcPatch = { archived: true, updatedAt: Date.now() };
    const arcChanges = diffPatch(
      cur as unknown as Record<string, unknown>,
      arcPatch,
    );
    await ctx.db.patch(contactId, arcPatch);
    if (arcChanges) {
      await recordAudit(ctx, {
        entity: "contact",
        entityId: contactId,
        action: "updated",
        changes: arcChanges,
        workspaceId: cur.workspaceId,
      });
    }
  },
});

export const unarchive = mutation({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    const cur = await ctx.db.get(contactId);
    if (!cur) {
      throw new Error("Contact not found");
    }
    const unArcPatch = { archived: false, updatedAt: Date.now() };
    const unArcChanges = diffPatch(
      cur as unknown as Record<string, unknown>,
      unArcPatch,
    );
    await ctx.db.patch(contactId, unArcPatch);
    if (unArcChanges) {
      await recordAudit(ctx, {
        entity: "contact",
        entityId: contactId,
        action: "updated",
        changes: unArcChanges,
        workspaceId: cur.workspaceId,
      });
    }
  },
});

export const mergeInto = mutation({
  args: {
    sourceContactId: v.id("contacts"),
    targetContactId: v.id("contacts"),
  },
  handler: async (ctx, { sourceContactId, targetContactId }) => {
    if (sourceContactId === targetContactId) {
      throw new Error("sourceContactId and targetContactId must differ");
    }

    const source = await ctx.db.get(sourceContactId);
    const target = await ctx.db.get(targetContactId);
    if (!source || !target) {
      throw new Error("Contact not found");
    }

    await recordAudit(ctx, {
      entity: "contact",
      entityId: sourceContactId,
      action: "merged",
      changes: { mergedInto: { from: null, to: targetContactId } },
      workspaceId: source.workspaceId,
    });

    const now = Date.now();

    const callLogs = await ctx.db
      .query("callLogs")
      .withIndex("by_contactId_startedAt", (q) =>
        q.eq("contactId", sourceContactId),
      )
      .collect();
    for (const log of callLogs) {
      await ctx.db.patch(log._id, { contactId: targetContactId });
    }

    const capturedRows = await ctx.db
      .query("capturedData")
      .withIndex("by_contactId_capturedAt", (q) =>
        q.eq("contactId", sourceContactId),
      )
      .collect();
    for (const row of capturedRows) {
      await ctx.db.patch(row._id, { contactId: targetContactId });
    }

    const allExceptions = await ctx.db.query("exceptions").collect();
    for (const ex of allExceptions) {
      if (ex.contactId === sourceContactId) {
        await ctx.db.patch(ex._id, { contactId: targetContactId });
      }
    }

    const mergePatch: Record<string, unknown> = { updatedAt: now };

    if (strEmpty(target.displayName) && !strEmpty(source.displayName)) {
      mergePatch.displayName = source.displayName!.trim();
    }

    if (strEmpty(target.firstName) && !strEmpty(source.firstName)) {
      mergePatch.firstName = source.firstName!.trim();
    }
    if (strEmpty(target.lastName) && !strEmpty(source.lastName)) {
      mergePatch.lastName = source.lastName!.trim();
    }
    if (strEmpty(target.email) && !strEmpty(source.email)) {
      mergePatch.email = normalizeEmailInput(source.email!);
    }
    if (strEmpty(target.phone) && strEmpty(target.phoneE164)) {
      if (!strEmpty(source.phone)) {
        mergePatch.phone = source.phone!.trim();
      }
      if (!strEmpty(source.phoneE164)) {
        mergePatch.phoneE164 = source.phoneE164!.trim();
      }
    }
    if (strEmpty(target.jobTitle) && !strEmpty(source.jobTitle)) {
      mergePatch.jobTitle = source.jobTitle!.trim();
    }
    if (strEmpty(target.leadStage) && !strEmpty(source.leadStage)) {
      mergePatch.leadStage = source.leadStage!.trim();
    }
    if (strEmpty(target.company) && !strEmpty(source.company)) {
      mergePatch.company = source.company!.trim();
    }
    if (strEmpty(target.notes) && !strEmpty(source.notes)) {
      mergePatch.notes = source.notes!.trim();
    }
    if (!target.customerId && source.customerId) {
      mergePatch.customerId = source.customerId;
    }
    if (strEmpty(target.firstSeenSource) && !strEmpty(source.firstSeenSource)) {
      mergePatch.firstSeenSource = source.firstSeenSource!.trim();
    }

    const targetHasTags = target.tags?.some((t) => t.trim().length > 0);
    const sourceHasTags = source.tags?.some((t) => t.trim().length > 0);
    if (!targetHasTags && sourceHasTags) {
      mergePatch.tags = source.tags;
    }

    if (!target.lastCallAt && source.lastCallAt) {
      mergePatch.lastCallAt = source.lastCallAt;
    }
    if (strEmpty(target.lastCallSummary) && !strEmpty(source.lastCallSummary)) {
      mergePatch.lastCallSummary = source.lastCallSummary!.trim();
    }
    if (strEmpty(target.lastCallDisposition) && !strEmpty(source.lastCallDisposition)) {
      mergePatch.lastCallDisposition = source.lastCallDisposition!.trim();
    }

    const mergedCustom: Record<string, string> = { ...(target.customFields ?? {}) };
    for (const [k, val] of Object.entries(source.customFields ?? {})) {
      const existing = mergedCustom[k];
      if (strEmpty(existing) && !strEmpty(val)) {
        mergedCustom[k] = val.trim();
      }
    }
    if (Object.keys(mergedCustom).length > 0) {
      mergePatch.customFields = mergedCustom;
    }

    const customerIdsToRecompute = new Set<Id<"customers">>();
    if (source.customerId) {
      customerIdsToRecompute.add(source.customerId);
    }
    if (target.customerId) {
      customerIdsToRecompute.add(target.customerId);
    }

    const mergeWs = await resolveContactWorkspaceId(ctx, target);
    let finalTargetTags = target.tags ?? [];
    if (!targetHasTags && sourceHasTags) {
      finalTargetTags = source.tags ?? [];
    }
    await syncContactTagsChange(ctx, mergeWs, target.tags ?? [], finalTargetTags);
    await syncAfterMergeSourceDeleted(ctx, mergeWs, source.tags, finalTargetTags);

    await ctx.db.patch(targetContactId, mergePatch);
    await ctx.db.delete(sourceContactId);

    await recomputeContactStats(ctx, targetContactId);
    const finalTarget = await ctx.db.get(targetContactId);
    if (finalTarget?.customerId) {
      customerIdsToRecompute.add(finalTarget.customerId);
    }
    for (const cid of customerIdsToRecompute) {
      await recomputeCustomerStats(ctx, cid);
    }

    const mergeFieldChanges =
      diffPatch(target as unknown as Record<string, unknown>, mergePatch) ?? {};
    await recordAudit(ctx, {
      entity: "contact",
      entityId: targetContactId,
      action: "merged",
      changes: {
        ...mergeFieldChanges,
        mergedFrom: { from: null, to: sourceContactId },
      },
      workspaceId: target.workspaceId,
    });
  },
});

export const setLeadStage = mutation({
  args: {
    contactId: v.id("contacts"),
    leadStage: v.string(),
  },
  handler: async (ctx, { contactId, leadStage }) => {
    const cur = await ctx.db.get(contactId);
    if (!cur) {
      throw new Error("Contact not found");
    }
    const t = leadStage.trim();
    if (!t) {
      throw new Error("leadStage cannot be empty");
    }
    const ws = await resolveContactWorkspaceId(ctx, cur);
    await assertLeadStageKeyAllowed(ctx, ws, t);
    const lsPatch = { leadStage: t, updatedAt: Date.now() };
    const lsChanges = diffPatch(
      cur as unknown as Record<string, unknown>,
      lsPatch,
    );
    await ctx.db.patch(contactId, lsPatch);
    if (lsChanges) {
      await recordAudit(ctx, {
        entity: "contact",
        entityId: contactId,
        action: "updated",
        changes: lsChanges,
        workspaceId: cur.workspaceId,
      });
    }
  },
});

export const setTags = mutation({
  args: {
    contactId: v.id("contacts"),
    tags: v.array(v.string()),
  },
  handler: async (ctx, { contactId, tags }) => {
    const cur = await ctx.db.get(contactId);
    if (!cur) {
      throw new Error("Contact not found");
    }
    const ws = await resolveContactWorkspaceId(ctx, cur);
    const tagsPatch = { tags, updatedAt: Date.now() };
    await syncContactTagsChange(ctx, ws, cur.tags, tags);
    const tagsChanges = diffPatch(
      cur as unknown as Record<string, unknown>,
      tagsPatch,
    );
    await ctx.db.patch(contactId, tagsPatch);
    if (tagsChanges) {
      await recordAudit(ctx, {
        entity: "contact",
        entityId: contactId,
        action: "updated",
        changes: tagsChanges,
        workspaceId: cur.workspaceId,
      });
      const fresh = await ctx.db.get(contactId);
      if (fresh) {
        const wsId =
          fresh.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx));
        const prev = cur.tags ?? [];
        const addedTags = tags.filter((t) => !prev.includes(t));
        await ctx.runMutation(internal.workflowDispatch.emit, {
          workspaceId: wsId,
          kind: "contact.tagged",
          payload: {
            contact: workflowContactSnapshot(fresh),
            tags,
            previousTags: prev,
            addedTags,
          },
        });
      }
    }
  },
});

/** Add one tag to each contact (keeps existing tags; dedupes by exact string). */
export const bulkTag = mutation({
  args: {
    ids: v.array(v.id("contacts")),
    tag: v.string(),
  },
  handler: async (ctx, { ids, tag }) => {
    const t = tag.trim();
    if (!t) {
      throw new Error("tag cannot be empty");
    }
    const uniqueIds = [...new Set(ids)];
    for (const contactId of uniqueIds) {
      const cur = await ctx.db.get(contactId);
      if (!cur) {
        continue;
      }
      const prev = cur.tags ?? [];
      if (prev.includes(t)) {
        continue;
      }
      const ws = await resolveContactWorkspaceId(ctx, cur);
      const tags = [t, ...prev];
      await syncContactTagsChange(ctx, ws, prev, tags);
      const tagsPatch = { tags, updatedAt: Date.now() };
      const tagsChanges = diffPatch(
        cur as unknown as Record<string, unknown>,
        tagsPatch,
      );
      await ctx.db.patch(contactId, tagsPatch);
      if (tagsChanges) {
        await recordAudit(ctx, {
          entity: "contact",
          entityId: contactId,
          action: "updated",
          changes: tagsChanges,
          workspaceId: cur.workspaceId,
        });
        const fresh = await ctx.db.get(contactId);
        if (fresh) {
          const wsId =
            fresh.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx));
          await ctx.runMutation(internal.workflowDispatch.emit, {
            workspaceId: wsId,
            kind: "contact.tagged",
            payload: {
              contact: workflowContactSnapshot(fresh),
              tags,
              previousTags: prev,
              addedTags: [t],
            },
          });
        }
      }
    }
  },
});

export const bulkSetLeadStage = mutation({
  args: {
    ids: v.array(v.id("contacts")),
    leadStage: v.string(),
  },
  handler: async (ctx, { ids, leadStage }) => {
    const t = leadStage.trim();
    if (!t) {
      throw new Error("leadStage cannot be empty");
    }
    const uniqueIds = [...new Set(ids)];
    for (const contactId of uniqueIds) {
      const cur = await ctx.db.get(contactId);
      if (!cur) {
        continue;
      }
      const ws = await resolveContactWorkspaceId(ctx, cur);
      await assertLeadStageKeyAllowed(ctx, ws, t);
      const lsPatch = { leadStage: t, updatedAt: Date.now() };
      const lsChanges = diffPatch(
        cur as unknown as Record<string, unknown>,
        lsPatch,
      );
      await ctx.db.patch(contactId, lsPatch);
      if (lsChanges) {
        await recordAudit(ctx, {
          entity: "contact",
          entityId: contactId,
          action: "updated",
          changes: lsChanges,
          workspaceId: cur.workspaceId,
        });
      }
    }
  },
});

export const bulkArchive = mutation({
  args: { ids: v.array(v.id("contacts")) },
  handler: async (ctx, { ids }) => {
    const uniqueIds = [...new Set(ids)];
    for (const contactId of uniqueIds) {
      const cur = await ctx.db.get(contactId);
      if (!cur) {
        continue;
      }
      const arcPatch = { archived: true, updatedAt: Date.now() };
      const arcChanges = diffPatch(
        cur as unknown as Record<string, unknown>,
        arcPatch,
      );
      await ctx.db.patch(contactId, arcPatch);
      if (arcChanges) {
        await recordAudit(ctx, {
          entity: "contact",
          entityId: contactId,
          action: "updated",
          changes: arcChanges,
          workspaceId: cur.workspaceId,
        });
      }
    }
  },
});

async function unlinkContactRelations(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
): Promise<void> {
  const callLogs = await ctx.db
    .query("callLogs")
    .withIndex("by_contactId_startedAt", (q) =>
      q.eq("contactId", contactId),
    )
    .collect();
  for (const log of callLogs) {
    await ctx.db.patch(log._id, { contactId: undefined });
  }

  const capturedRows = await ctx.db
    .query("capturedData")
    .withIndex("by_contactId_capturedAt", (q) =>
      q.eq("contactId", contactId),
    )
    .collect();
  for (const row of capturedRows) {
    await ctx.db.patch(row._id, { contactId: undefined });
  }

  const noteRows = await ctx.db
    .query("notes")
    .withIndex("by_contactId_createdAt", (q) => q.eq("contactId", contactId))
    .collect();
  for (const n of noteRows) {
    await ctx.db.patch(n._id, { contactId: undefined });
  }

  const followRows = await ctx.db
    .query("followUps")
    .withIndex("by_contactId_dueAt", (q) => q.eq("contactId", contactId))
    .collect();
  for (const f of followRows) {
    await ctx.db.patch(f._id, { contactId: undefined });
  }

  const exRows = await ctx.db
    .query("exceptions")
    .filter((q) => q.eq(q.field("contactId"), contactId))
    .collect();
  for (const ex of exRows) {
    await ctx.db.patch(ex._id, { contactId: undefined });
  }
}

export const bulkDelete = mutation({
  args: { ids: v.array(v.id("contacts")) },
  handler: async (ctx, { ids }) => {
    const uniqueIds = [...new Set(ids)];
    const idSet = new Set(uniqueIds);
    const allDeals = await ctx.db.query("deals").collect();
    for (const d of allDeals) {
      if (d.primaryContactId && idSet.has(d.primaryContactId)) {
        await ctx.db.patch(d._id, { primaryContactId: undefined });
      }
    }
    const now = Date.now();
    for (const contactId of uniqueIds) {
      const cur = await ctx.db.get(contactId);
      if (!cur) {
        continue;
      }
      const workspaceId = cur.workspaceId;
      const customerId = cur.customerId;
      const ws = await resolveContactWorkspaceId(ctx, cur);
      await syncContactTagsChange(ctx, ws, cur.tags, []);
      await unlinkContactRelations(ctx, contactId);
      if (customerId) {
        await adjustCustomerContactCount(ctx, customerId, -1, now);
      }
      await recordAudit(ctx, {
        entity: "contact",
        entityId: contactId,
        action: "deleted",
        workspaceId,
      });
      await ctx.db.delete(contactId);
    }
  },
});

export const setNotes = mutation({
  args: {
    contactId: v.id("contacts"),
    text: v.string(),
  },
  handler: async (ctx, { contactId, text }) => {
    const cur = await ctx.db.get(contactId);
    if (!cur) {
      throw new Error("Contact not found");
    }
    const block = text.trim();
    if (!block) {
      throw new Error("text cannot be empty");
    }
    const stamp = new Date().toISOString();
    const prev = cur.notes?.trim() ?? "";
    const appended = prev
      ? `${prev}\n\n[${stamp}]\n${block}`
      : `[${stamp}]\n${block}`;
    const notesPatch = { notes: appended, updatedAt: Date.now() };
    const notesChanges = diffPatch(
      cur as unknown as Record<string, unknown>,
      notesPatch,
    );
    await ctx.db.patch(contactId, notesPatch);
    if (notesChanges) {
      await recordAudit(ctx, {
        entity: "contact",
        entityId: contactId,
        action: "updated",
        changes: notesChanges,
        workspaceId: cur.workspaceId,
      });
    }
  },
});
