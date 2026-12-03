import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { diffPatch, record as recordAudit } from "./audit";
import { internal } from "./_generated/api";

export const create = mutation({
  args: {
    customerId: v.id("customers"),
    title: v.string(),
    stage: v.string(),
    primaryContactId: v.optional(v.id("contacts")),
    value: v.optional(v.number()),
    currency: v.optional(v.string()),
    expectedCloseAt: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const customer = await ctx.db.get(args.customerId);
    if (!customer) {
      throw new Error("Customer not found");
    }
    const title = args.title.trim();
    if (!title) {
      throw new Error("title is required");
    }
    const stage = args.stage.trim();
    if (!stage) {
      throw new Error("stage is required");
    }
    if (args.primaryContactId) {
      const contact = await ctx.db.get(args.primaryContactId);
      if (!contact) {
        throw new Error("Contact not found");
      }
    }
    const now = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const dealId = await ctx.db.insert("deals", {
      customerId: args.customerId,
      title,
      stage,
      createdAt: now,
      updatedAt: now,
      workspaceId,
      ...(args.primaryContactId
        ? { primaryContactId: args.primaryContactId }
        : {}),
      ...(args.value !== undefined ? { value: args.value } : {}),
      ...(args.currency?.trim() ? { currency: args.currency.trim() } : {}),
      ...(args.expectedCloseAt !== undefined
        ? { expectedCloseAt: args.expectedCloseAt }
        : {}),
      ...(args.notes?.trim() ? { notes: args.notes.trim() } : {}),
    });
    await recordAudit(ctx, {
      entity: "deal",
      entityId: dealId,
      action: "created",
      workspaceId,
    });
    return dealId;
  },
});

export const update = mutation({
  args: {
    dealId: v.id("deals"),
    customerId: v.optional(v.id("customers")),
    primaryContactId: v.optional(v.id("contacts")),
    title: v.optional(v.string()),
    stage: v.optional(v.string()),
    value: v.optional(v.number()),
    currency: v.optional(v.string()),
    expectedCloseAt: v.optional(v.number()),
    closedAt: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, { dealId, ...fields }) => {
    const cur = await ctx.db.get(dealId);
    if (!cur) {
      throw new Error("Deal not found");
    }
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (fields.customerId !== undefined) {
      const cust = await ctx.db.get(fields.customerId);
      if (!cust) {
        throw new Error("Customer not found");
      }
      patch.customerId = fields.customerId;
    }
    if (fields.primaryContactId !== undefined) {
      if (fields.primaryContactId) {
        const c = await ctx.db.get(fields.primaryContactId);
        if (!c) {
          throw new Error("Contact not found");
        }
      }
      patch.primaryContactId = fields.primaryContactId;
    }
    if (fields.title !== undefined) {
      const t = fields.title.trim();
      if (!t) {
        throw new Error("title cannot be empty");
      }
      patch.title = t;
    }
    if (fields.stage !== undefined) {
      const s = fields.stage.trim();
      if (!s) {
        throw new Error("stage cannot be empty");
      }
      patch.stage = s;
    }
    if (fields.value !== undefined) {
      patch.value = fields.value;
    }
    if (fields.currency !== undefined) {
      patch.currency = fields.currency.trim() || undefined;
    }
    if (fields.expectedCloseAt !== undefined) {
      patch.expectedCloseAt = fields.expectedCloseAt;
    }
    if (fields.closedAt !== undefined) {
      patch.closedAt = fields.closedAt;
    }
    if (fields.notes !== undefined) {
      patch.notes = fields.notes.trim() || undefined;
    }
    const changes = diffPatch(
      cur as unknown as Record<string, unknown>,
      patch,
    );
    await ctx.db.patch(dealId, patch);
    if (changes) {
      await recordAudit(ctx, {
        entity: "deal",
        entityId: dealId,
        action: "updated",
        changes,
        workspaceId: cur.workspaceId,
      });
      if (
        fields.stage !== undefined &&
        typeof patch.stage === "string" &&
        cur.stage !== patch.stage
      ) {
        const wsId =
          cur.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx));
        await ctx.runMutation(internal.workflowDispatch.emit, {
          workspaceId: wsId,
          kind: "deal.stage_changed",
          payload: {
            dealId,
            fromStage: cur.stage,
            toStage: patch.stage,
            customerId: cur.customerId,
            primaryContactId: cur.primaryContactId ?? undefined,
          },
        });
      }
    }
    return dealId;
  },
});

export const remove = mutation({
  args: { dealId: v.id("deals") },
  handler: async (ctx, { dealId }) => {
    const cur = await ctx.db.get(dealId);
    if (!cur) {
      throw new Error("Deal not found");
    }
    await ctx.db.delete(dealId);
    await recordAudit(ctx, {
      entity: "deal",
      entityId: dealId,
      action: "deleted",
      changes: {
        title: { from: cur.title, to: null },
      },
      workspaceId: cur.workspaceId,
    });
    return { deleted: true as const };
  },
});

export const listForContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) {
      return [];
    }
    const merged = new Map<string, Doc<"deals">>();

    if (contact.customerId) {
      const forCustomer = await ctx.db
        .query("deals")
        .withIndex("by_customerId", (q) =>
          q.eq("customerId", contact.customerId!),
        )
        .collect();
      for (const d of forCustomer) {
        merged.set(d._id, d);
      }
    }

    const forPrimary = await ctx.db
      .query("deals")
      .filter((q) => q.eq(q.field("primaryContactId"), contactId))
      .collect();
    for (const d of forPrimary) {
      merged.set(d._id, d);
    }

    return [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const listForCustomer = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const rows = await ctx.db
      .query("deals")
      .withIndex("by_customerId", (q) => q.eq("customerId", customerId))
      .collect();
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const listByStage = query({
  args: { stage: v.string() },
  handler: async (ctx, { stage }) => {
    const rows = await ctx.db
      .query("deals")
      .withIndex("by_stage", (q) => q.eq("stage", stage.trim()))
      .collect();
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

const PIPELINE_STAGE_IDS = [
  "new",
  "qualified",
  "proposal",
  "negotiation",
  "won",
  "lost",
] as const;

/** Full board + summary stats for the deals pipeline UI. */
export const listPipeline = query({
  args: {},
  handler: async (ctx) => {
    const deals = await ctx.db.query("deals").collect();
    const customerIds = [...new Set(deals.map((d) => d.customerId))];
    const customerNames = new Map<string, string>();
    for (const id of customerIds) {
      const c = await ctx.db.get(id);
      customerNames.set(id as string, c?.name ?? "Unknown account");
    }

    const utc = new Date();
    const y = utc.getUTCFullYear();
    const m = utc.getUTCMonth();
    const monthStart = Date.UTC(y, m, 1, 0, 0, 0, 0);
    const nextMonthStart = Date.UTC(y, m + 1, 1, 0, 0, 0, 0);

    let openPipelineValue = 0;
    let wonThisMonth = 0;
    let wonTotal = 0;
    let lostTotal = 0;

    for (const d of deals) {
      const st = (d.stage ?? "").trim().toLowerCase();
      if (st === "won") {
        wonTotal += 1;
        const closeTs = d.closedAt ?? d.updatedAt;
        if (closeTs >= monthStart && closeTs < nextMonthStart) {
          wonThisMonth += 1;
        }
      } else if (st === "lost") {
        lostTotal += 1;
      } else if (typeof d.value === "number" && !Number.isNaN(d.value)) {
        openPipelineValue += d.value;
      }
    }

    const closedTotal = wonTotal + lostTotal;
    const conversionRate = closedTotal > 0 ? wonTotal / closedTotal : null;

    const dealRows = deals.map((d) => ({
      _id: d._id,
      customerId: d.customerId,
      customerName:
        customerNames.get(d.customerId as string) ?? "Unknown account",
      title: d.title,
      stage: d.stage,
      value: d.value ?? null,
      currency: d.currency ?? null,
      expectedCloseAt: d.expectedCloseAt ?? null,
      closedAt: d.closedAt ?? null,
      updatedAt: d.updatedAt,
    }));

    return {
      deals: dealRows,
      stats: {
        openPipelineValue,
        wonThisMonth,
        conversionRate,
        wonTotal,
        lostTotal,
      },
    };
  },
});

export const setStage = mutation({
  args: {
    dealId: v.id("deals"),
    stage: v.string(),
  },
  handler: async (ctx, { dealId, stage }) => {
    const s = stage.trim().toLowerCase();
    const allowed = new Set<string>(PIPELINE_STAGE_IDS);
    if (!allowed.has(s)) {
      throw new Error(`Invalid stage: ${stage}`);
    }
    const cur = await ctx.db.get(dealId);
    if (!cur) {
      throw new Error("Deal not found");
    }
    const patch: Record<string, unknown> = {
      stage: s,
      updatedAt: Date.now(),
    };
    if (s === "won" || s === "lost") {
      patch.closedAt = cur.closedAt ?? Date.now();
    } else {
      patch.closedAt = undefined;
    }
    const stChanges = diffPatch(
      cur as unknown as Record<string, unknown>,
      patch,
    );
    await ctx.db.patch(dealId, patch);
    if (stChanges) {
      await recordAudit(ctx, {
        entity: "deal",
        entityId: dealId,
        action: "updated",
        changes: stChanges,
        workspaceId: cur.workspaceId,
      });
    }
    return dealId;
  },
});
