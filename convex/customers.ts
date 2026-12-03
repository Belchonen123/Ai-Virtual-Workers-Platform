import { promoteStructuredExtractToContact } from "./contactPromotion";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { mutation, query } from "./functions";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { adjustCustomerContactCount, recomputeCustomerStats } from "./customerStats";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { demoWorkspaceId } from "./tenancy";
import { diffPatch, record as recordAudit } from "./audit";

function normalizeDomainLookup(raw: string | undefined): string | null {
  if (raw == null) return null;
  const t = raw.trim().toLowerCase();
  return t.length > 0 ? t : null;
}

function customerNameKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Match existing account by company name (case-insensitive) or domain; otherwise create prospect.
 * Not a Convex mutation — call from other mutations/helpers in-process.
 */
export async function findOrCreateByName(
  ctx: MutationCtx,
  args: {
    name: string;
    domain?: string | undefined;
    source: string;
    /** The contact (or other row) this account is being created for; decides the workspace. */
    anchor?: { workspaceId?: Id<"workspaces"> } | null;
  },
): Promise<Id<"customers"> | null> {
  const displayName = args.name.trim();
  const nameKey = customerNameKey(displayName);
  if (!nameKey) {
    return null;
  }

  // Accounts are matched inside one workspace only, so a private contact can never
  // be attached to a demo account with the same name (or the reverse).
  const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, args.anchor);
  const demoId = await demoWorkspaceId(ctx.db);
  const here = (c: Doc<"customers">) => (c.workspaceId ?? demoId) === workspaceId;

  const byName = (
    await ctx.db
      .query("customers")
      .withIndex("by_nameKey", (q) => q.eq("nameKey", nameKey))
      .collect()
  ).find(here);
  if (byName) {
    return byName._id;
  }

  const domainKey = normalizeDomainLookup(args.domain);
  if (domainKey) {
    const byDom = (
      await ctx.db
        .query("customers")
        .withIndex("by_domain", (q) => q.eq("domain", domainKey))
        .collect()
    ).find(here);
    if (byDom) {
      return byDom._id;
    }
  }

  const now = Date.now();
  const newId = await ctx.db.insert("customers", {
    name: displayName,
    nameKey,
    domain: domainKey ?? undefined,
    status: "prospect",
    firstSeenSource: args.source,
    contactCount: 0,
    callCount: 0,
    capturedCount: 0,
    openExceptionCount: 0,
    createdAt: now,
    updatedAt: now,
    workspaceId,
  });
  await recordAudit(ctx, {
    entity: "customer",
    entityId: newId,
    action: "created",
    workspaceId,
  });
  return newId;
}

function isOpenExceptionStatus(status: string): boolean {
  const s = status.toLowerCase().trim();
  return s === "open" || s === "acknowledged";
}

function contactHasDemoTag(c: { tags?: string[] }): boolean {
  return c.tags?.includes("actualizer_demo") ?? false;
}

/** True when the account has ≥1 linked contact and every non-archived link is demo-tagged. */
function customerIsDemoOnlyAccount(
  customerId: Id<"customers">,
  contacts: Doc<"contacts">[],
): boolean {
  const linked = contacts.filter(
    (c) => c.customerId === customerId && c.archived !== true,
  );
  if (linked.length === 0) {
    return false;
  }
  return linked.every(contactHasDemoTag);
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
 * Customers with denormalized list stats (fast path). Pass recompute: true to use legacy full-table scan.
 */
export const listForTable = query({
  args: {
    recompute: v.optional(v.boolean()),
    includeDemo: v.optional(v.boolean()),
  },
  handler: async (ctx, { recompute, includeDemo }): Promise<CustomerTableRow[]> => {
    const showDemo = includeDemo === true;
    if (recompute === true) {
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

      const rowsLegacy: CustomerTableRow[] = customers.map((cust) => {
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

      rowsLegacy.sort((a, b) => {
        const sortA = a.lastActivityAt ?? a.createdAt;
        const sortB = b.lastActivityAt ?? b.createdAt;
        if (sortB !== sortA) return sortB - sortA;
        return b.createdAt - a.createdAt;
      });

      if (!showDemo) {
        return rowsLegacy.filter(
          (r) => !customerIsDemoOnlyAccount(r._id, contacts),
        );
      }
      return rowsLegacy;
    }

    const customers = await ctx.db.query("customers").collect();
    const contacts = await ctx.db.query("contacts").collect();
    const rows: CustomerTableRow[] = customers
      .filter(
        (cust) => showDemo || !customerIsDemoOnlyAccount(cust._id, contacts),
      )
      .map((cust) => ({
        _id: cust._id,
        name: cust.name,
        domain: cust.domain ?? null,
        industry: cust.industry ?? null,
        status: cust.status,
        planTier: cust.planTier ?? null,
        contactCount: cust.contactCount ?? 0,
        callCount: cust.callCount ?? 0,
        capturedCount: cust.capturedCount ?? 0,
        openExceptions: cust.openExceptionCount ?? 0,
        lastActivityAt: cust.lastActivityAt ?? null,
        createdAt: cust.createdAt,
      }));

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
/** How many accounts the "Show demo data" switch is currently hiding. */
export const hiddenDemoCount = query({
  args: {},
  handler: async (ctx): Promise<number> => {
    const customers = await ctx.db.query("customers").collect();
    const contacts = await ctx.db.query("contacts").collect();
    return customers.filter((cust) =>
      customerIsDemoOnlyAccount(cust._id, contacts),
    ).length;
  },
});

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

/** CSV export — flat rows with denormalized stats fields. */
export const listForExport = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    const take = Math.min(Math.max(1, args.limit), 50000);
    let req = ctx.db.query("customers").withIndex("by_createdAt");
    if (args.from !== undefined && args.to !== undefined) {
      req = ctx.db
        .query("customers")
        .withIndex("by_createdAt", (q) =>
          q.gte("createdAt", args.from!).lte("createdAt", args.to!),
        );
    } else if (args.from !== undefined) {
      req = ctx.db
        .query("customers")
        .withIndex("by_createdAt", (q) => q.gte("createdAt", args.from!));
    } else if (args.to !== undefined) {
      req = ctx.db
        .query("customers")
        .withIndex("by_createdAt", (q) => q.lte("createdAt", args.to!));
    }
    const rows = await req.order("desc").take(take);

    return rows.map((c) => ({
      id: c._id,
      name: c.name,
      domain: c.domain ?? "",
      industry: c.industry ?? "",
      status: c.status,
      planTier: c.planTier ?? "",
      notes: c.notes ?? "",
      externalId: c.externalId ?? "",
      firstSeenSource: c.firstSeenSource ?? "",
      contactCount: c.contactCount ?? "",
      callCount: c.callCount ?? "",
      capturedCount: c.capturedCount ?? "",
      openExceptionCount: c.openExceptionCount ?? "",
      lastActivityAt: c.lastActivityAt ?? "",
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));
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
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const customerId = await ctx.db.insert("customers", {
      name,
      nameKey: customerNameKey(name),
      domain: args.domain?.trim() || undefined,
      industry: args.industry?.trim() || undefined,
      status: (args.status?.trim() || "prospect").toLowerCase(),
      planTier: args.planTier?.trim() || undefined,
      notes: args.notes?.trim() || undefined,
      externalId: args.externalId?.trim() || undefined,
      contactCount: 0,
      callCount: 0,
      capturedCount: 0,
      openExceptionCount: 0,
      createdAt: now,
      updatedAt: now,
      workspaceId,
    });
    await recordAudit(ctx, {
      entity: "customer",
      entityId: customerId,
      action: "created",
      workspaceId,
    });
    return customerId;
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
      patch.nameKey = customerNameKey(n);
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
    const changes = diffPatch(
      cur as unknown as Record<string, unknown>,
      patch,
    );
    await ctx.db.patch(customerId, patch);
    if (changes) {
      await recordAudit(ctx, {
        entity: "customer",
        entityId: customerId,
        action: "updated",
        changes,
        workspaceId: cur.workspaceId,
      });
    }
  },
});

export const archive = mutation({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const cur = await ctx.db.get(customerId);
    if (!cur) {
      throw new Error("Customer not found");
    }
    const arcPatch = {
      status: "archived",
      updatedAt: Date.now(),
    };
    const arcChanges = diffPatch(
      cur as unknown as Record<string, unknown>,
      arcPatch,
    );
    await ctx.db.patch(customerId, arcPatch);
    if (arcChanges) {
      await recordAudit(ctx, {
        entity: "customer",
        entityId: customerId,
        action: "updated",
        changes: arcChanges,
        workspaceId: cur.workspaceId,
      });
    }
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
    const nextCustomerId = customerId ?? undefined;
    if (contact.customerId === nextCustomerId) {
      return;
    }
    if (contact.customerId) {
      await adjustCustomerContactCount(ctx, contact.customerId, -1);
    }
    if (nextCustomerId) {
      await adjustCustomerContactCount(ctx, nextCustomerId, +1, now);
    }
    const linkPatch = {
      customerId: nextCustomerId,
      updatedAt: now,
    };
    const linkChanges = diffPatch(
      contact as unknown as Record<string, unknown>,
      linkPatch,
    );
    await ctx.db.patch(contactId, linkPatch);
    if (linkChanges) {
      await recordAudit(ctx, {
        entity: "contact",
        entityId: contactId,
        action: "updated",
        changes: linkChanges,
        workspaceId: contact.workspaceId,
      });
    }
  },
});

/** One-shot: set `nameKey` from `name` for all customers (post–P3.7 deploy). */
export const backfillCustomerNameKeys = internalMutation({
  args: {},
  handler: async (ctx) => {
    const customers = await ctx.db.query("customers").collect();
    let updated = 0;
    for (const c of customers) {
      const nk = customerNameKey(c.name);
      if (!nk) {
        continue;
      }
      if (c.nameKey !== nk) {
        await ctx.db.patch(c._id, { nameKey: nk });
        updated += 1;
      }
    }
    return { scanned: customers.length, patched: updated };
  },
});

/** One-shot: recompute denormalized stats on all customers from DB truth. Run after deploy. */
export const backfillCustomerStats = internalMutation({
  args: {},
  handler: async (ctx) => {
    const customers = await ctx.db.query("customers").collect();
    for (const c of customers) {
      await recomputeCustomerStats(ctx, c._id);
    }
  },
});

/**
 * One-shot repair: re-apply each contact's latest call extraction, so companies
 * captured under labels the CRM used to ignore ("Business name") become customer
 * accounts with their calls rolled up. Safe to run again.
 */
export const relinkContactsFromCalls = internalMutation({
  args: {},
  handler: async (ctx) => {
    const contacts = await ctx.db.query("contacts").collect();
    let linked = 0;
    for (const contact of contacts) {
      if (contact.archived === true) continue;
      const rows = await ctx.db
        .query("capturedData")
        .withIndex("by_contactId_capturedAt", (q) =>
          q.eq("contactId", contact._id),
        )
        .order("desc")
        .collect();
      const latest = rows.find(
        (r) =>
          r.kind === "task_structured_extract" &&
          r.taskId &&
          r.structuredFields &&
          Object.keys(r.structuredFields).length > 0 &&
          // A failed run describes the error, not the person.
          !("Error" in r.structuredFields) &&
          !("Error detail" in r.structuredFields) &&
          !("Error code" in r.structuredFields),
      );
      if (latest?.taskId && latest.structuredFields) {
        const log = await ctx.db
          .query("callLogs")
          .withIndex("by_taskId", (q) => q.eq("taskId", latest.taskId!))
          .first();
        await promoteStructuredExtractToContact(ctx, {
          contactId: contact._id,
          structuredFields: latest.structuredFields,
          summary: latest.extractionSummary ?? contact.lastCallSummary ?? "",
          disposition: log?.disposition ?? contact.lastCallDisposition ?? "other",
          taskId: latest.taskId,
        });
      }
      const after = await ctx.db.get(contact._id);
      if (after?.customerId && after.customerId !== contact.customerId) linked++;
    }
    const customers = await ctx.db.query("customers").collect();
    for (const c of customers) {
      await recomputeCustomerStats(ctx, c._id);
    }
    return { contacts: contacts.length, newlyLinked: linked };
  },
});
