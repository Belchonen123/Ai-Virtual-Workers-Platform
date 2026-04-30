import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

function isOpenExceptionStatus(status: string): boolean {
  const s = status.toLowerCase().trim();
  return s === "open" || s === "acknowledged";
}

type CustomerTableRow = {
  _id: Id<"customers">;
  name: string;
  domain: string | null;
  industry: string | null;
  status: string;
  planTier: string | null;
  contactCount: number;
  callCount: number;
  capturedCount: number;
  openExceptions: number;
  lastActivityAt: number | null;
  createdAt: number;
};

/**
 * Customers with rolled-up CRM-style stats for the list view.
 * Stats come from contacts, callLogs, capturedData, and exceptions grouped by customerId.
 */
export const listForTable = query({
  args: {},
  handler: async (ctx): Promise<CustomerTableRow[]> => {
    const customers = await ctx.db.query("customers").collect();

    const contactCounts = new Map<string, number>();
    const contactLast = new Map<string, number>();
    const contacts = await ctx.db.query("contacts").collect();
    for (const c of contacts) {
      if (!c.customerId) continue;
      const k = c.customerId as string;
      contactCounts.set(k, (contactCounts.get(k) ?? 0) + 1);
      const ts = Math.max(c.updatedAt, c.createdAt);
      const prev = contactLast.get(k) ?? 0;
      if (ts > prev) contactLast.set(k, ts);
    }

    const callCounts = new Map<string, number>();
    const callLast = new Map<string, number>();
    const calls = await ctx.db.query("callLogs").collect();
    for (const cl of calls) {
      if (!cl.customerId) continue;
      const k = cl.customerId as string;
      callCounts.set(k, (callCounts.get(k) ?? 0) + 1);
      const ts = cl.endedAt ?? cl.startedAt ?? cl.createdAt;
      const prev = callLast.get(k) ?? 0;
      if (ts > prev) callLast.set(k, ts);
    }

    const capturedCounts = new Map<string, number>();
    const capturedLast = new Map<string, number>();
    const capturedRows = await ctx.db.query("capturedData").collect();
    for (const row of capturedRows) {
      if (!row.customerId) continue;
      const k = row.customerId as string;
      capturedCounts.set(k, (capturedCounts.get(k) ?? 0) + 1);
      const prev = capturedLast.get(k) ?? 0;
      if (row.capturedAt > prev) capturedLast.set(k, row.capturedAt);
    }

    const openExceptions = new Map<string, number>();
    const exceptionLast = new Map<string, number>();
    const exceptions = await ctx.db.query("exceptions").collect();
    for (const ex of exceptions) {
      if (!ex.customerId) continue;
      const k = ex.customerId as string;
      if (isOpenExceptionStatus(ex.status)) {
        openExceptions.set(k, (openExceptions.get(k) ?? 0) + 1);
      }
      const prev = exceptionLast.get(k) ?? 0;
      if (ex.createdAt > prev) exceptionLast.set(k, ex.createdAt);
    }

    const rows: CustomerTableRow[] = customers.map((cust) => {
      const idKey = cust._id as string;
      const activityTs = Math.max(
        contactLast.get(idKey) ?? 0,
        callLast.get(idKey) ?? 0,
        capturedLast.get(idKey) ?? 0,
        exceptionLast.get(idKey) ?? 0,
      );

      return {
        _id: cust._id,
        name: cust.name,
        domain: cust.domain ?? null,
        industry: cust.industry ?? null,
        status: cust.status,
        planTier: cust.planTier ?? null,
        contactCount: contactCounts.get(idKey) ?? 0,
        callCount: callCounts.get(idKey) ?? 0,
        capturedCount: capturedCounts.get(idKey) ?? 0,
        openExceptions: openExceptions.get(idKey) ?? 0,
        lastActivityAt: activityTs > 0 ? activityTs : null,
        createdAt: cust.createdAt,
      };
    });

    rows.sort((a, b) => {
      const sortA = a.lastActivityAt ?? a.createdAt;
      const sortB = b.lastActivityAt ?? b.createdAt;
      if (sortB !== sortA) return sortB - sortA;
      return b.createdAt - a.createdAt;
    });

    return rows;
  },
});

/** Minimal rows for pickers / filters — alphabetical by name. */
export const listForPicker = query({
  args: {},
  handler: async (ctx) => {
    const customers = await ctx.db.query("customers").collect();
    const rows = customers.map((c) => ({ _id: c._id, name: c.name }));
    rows.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
    return rows;
  },
});

type ActivityItem =
  | {
      kind: "call";
      at: number;
      id: Id<"callLogs">;
      direction: "inbound" | "outbound";
      fromNumber: string;
      toNumber: string;
      disposition: string;
      summary: string | null;
      workerName: string | null;
    }
  | {
      kind: "capture";
      at: number;
      id: Id<"capturedData">;
      captureKind: string;
      label: string | null;
      workerName: string | null;
    }
  | {
      kind: "exception";
      at: number;
      id: Id<"exceptions">;
      title: string;
      severity: "low" | "medium" | "high" | "critical";
      status: string;
      workerName: string | null;
    };

const ACTIVITY_CAP = 200;

/** Single-customer view: profile, aggregates, linked contacts, merged activity timeline. */
export const detail = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const customer = await ctx.db.get(customerId);
    if (!customer) {
      return null;
    }

    const linkedContacts = await ctx.db
      .query("contacts")
      .withIndex("by_customerId", (q) => q.eq("customerId", customerId))
      .collect();

    const callRows = await ctx.db
      .query("callLogs")
      .withIndex("by_customerId_startedAt", (q) =>
        q.eq("customerId", customerId),
      )
      .collect();

    const captureRows = await ctx.db
      .query("capturedData")
      .withIndex("by_customerId_capturedAt", (q) =>
        q.eq("customerId", customerId),
      )
      .collect();

    const exceptionRows = await ctx.db
      .query("exceptions")
      .withIndex("by_customerId", (q) => q.eq("customerId", customerId))
      .collect();

    const workerIds = new Set<Id<"workers">>();
    for (const c of callRows) {
      if (c.workerId) workerIds.add(c.workerId);
    }
    for (const row of captureRows) {
      if (row.workerId) workerIds.add(row.workerId);
    }
    for (const ex of exceptionRows) {
      if (ex.workerId) workerIds.add(ex.workerId);
    }

    const workerNames = new Map<Id<"workers">, string>();
    for (const wid of workerIds) {
      const w = await ctx.db.get(wid);
      workerNames.set(wid, w?.name ?? "Unknown worker");
    }

    const workerLabel = (id: Id<"workers"> | undefined) =>
      id ? (workerNames.get(id) ?? "Unknown worker") : null;

    const stats = {
      contactCount: linkedContacts.length,
      callCount: callRows.length,
      capturedCount: captureRows.length,
      openExceptions: exceptionRows.filter((ex) =>
        isOpenExceptionStatus(ex.status),
      ).length,
      activityTotalCount:
        callRows.length + captureRows.length + exceptionRows.length,
    };

    const activity: ActivityItem[] = [];

    for (const c of callRows) {
      activity.push({
        kind: "call",
        at: c.endedAt ?? c.startedAt ?? c.createdAt,
        id: c._id,
        direction: c.direction,
        fromNumber: c.fromNumber,
        toNumber: c.toNumber,
        disposition: c.disposition,
        summary: c.summary ?? null,
        workerName: workerLabel(c.workerId ?? undefined),
      });
    }

    for (const row of captureRows) {
      activity.push({
        kind: "capture",
        at: row.capturedAt,
        id: row._id,
        captureKind: row.kind,
        label: row.label ?? null,
        workerName: workerLabel(row.workerId ?? undefined),
      });
    }

    for (const ex of exceptionRows) {
      activity.push({
        kind: "exception",
        at: ex.createdAt,
        id: ex._id,
        title: ex.title,
        severity: ex.severity,
        status: ex.status,
        workerName: workerLabel(ex.workerId ?? undefined),
      });
    }

    activity.sort((a, b) => b.at - a.at);
    const activityCapped = activity.slice(0, ACTIVITY_CAP);

    return {
      customer,
      stats,
      contacts: linkedContacts,
      activity: activityCapped,
    };
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    domain: v.optional(v.string()),
    industry: v.optional(v.string()),
    status: v.optional(v.string()),
    planTier: v.optional(v.string()),
    notes: v.optional(v.string()),
    externalId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) {
      throw new Error("Name is required");
    }
    const now = Date.now();
    return await ctx.db.insert("customers", {
      name,
      domain: args.domain?.trim() || undefined,
      industry: args.industry?.trim() || undefined,
      status: (args.status?.trim() || "prospect").toLowerCase(),
      planTier: args.planTier?.trim() || undefined,
      notes: args.notes?.trim() || undefined,
      externalId: args.externalId?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    customerId: v.id("customers"),
    name: v.optional(v.string()),
    domain: v.optional(v.string()),
    industry: v.optional(v.string()),
    status: v.optional(v.string()),
    planTier: v.optional(v.string()),
    notes: v.optional(v.string()),
    externalId: v.optional(v.string()),
  },
  handler: async (ctx, { customerId, ...fields }) => {
    const cur = await ctx.db.get(customerId);
    if (!cur) {
      throw new Error("Customer not found");
    }
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (fields.name !== undefined) {
      const n = fields.name.trim();
      if (!n) {
        throw new Error("Name cannot be empty");
      }
      patch.name = n;
    }
    if (fields.domain !== undefined) {
      patch.domain = fields.domain.trim() || undefined;
    }
    if (fields.industry !== undefined) {
      patch.industry = fields.industry.trim() || undefined;
    }
    if (fields.status !== undefined) {
      patch.status = fields.status.trim().toLowerCase();
    }
    if (fields.planTier !== undefined) {
      patch.planTier = fields.planTier.trim() || undefined;
    }
    if (fields.notes !== undefined) {
      patch.notes = fields.notes.trim() || undefined;
    }
    if (fields.externalId !== undefined) {
      patch.externalId = fields.externalId.trim() || undefined;
    }
    await ctx.db.patch(customerId, patch);
  },
});

export const archive = mutation({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const cur = await ctx.db.get(customerId);
    if (!cur) {
      throw new Error("Customer not found");
    }
    await ctx.db.patch(customerId, {
      status: "archived",
      updatedAt: Date.now(),
    });
  },
});

export const linkContact = mutation({
  args: {
    contactId: v.id("contacts"),
    customerId: v.union(v.id("customers"), v.null()),
  },
  handler: async (ctx, { contactId, customerId }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) {
      throw new Error("Contact not found");
    }
    if (customerId !== null) {
      const cust = await ctx.db.get(customerId);
      if (!cust) {
        throw new Error("Customer not found");
      }
    }
    const now = Date.now();
    await ctx.db.patch(contactId, {
      customerId: customerId ?? undefined,
      updatedAt: now,
    });
  },
});
