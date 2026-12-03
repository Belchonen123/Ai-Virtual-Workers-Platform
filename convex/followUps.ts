import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

export const create = mutation({
  args: {
    title: v.string(),
    dueAt: v.number(),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    priority: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const title = args.title.trim();
    if (!title) {
      throw new Error("title is required");
    }
    const now = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    return await ctx.db.insert("followUps", {
      title,
      dueAt: args.dueAt,
      createdAt: now,
      workspaceId,
      ...(args.contactId ? { contactId: args.contactId } : {}),
      ...(args.customerId ? { customerId: args.customerId } : {}),
      ...(args.priority?.trim() ? { priority: args.priority.trim() } : {}),
    });
  },
});

export const update = mutation({
  args: {
    followUpId: v.id("followUps"),
    title: v.optional(v.string()),
    dueAt: v.optional(v.number()),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    priority: v.optional(v.string()),
  },
  handler: async (ctx, { followUpId, ...fields }) => {
    const cur = await ctx.db.get(followUpId);
    if (!cur) {
      throw new Error("Follow-up not found");
    }
    const patch: Record<string, unknown> = {};
    if (fields.title !== undefined) {
      const t = fields.title.trim();
      if (!t) {
        throw new Error("title cannot be empty");
      }
      patch.title = t;
    }
    if (fields.dueAt !== undefined) {
      patch.dueAt = fields.dueAt;
    }
    if (fields.contactId !== undefined) {
      patch.contactId = fields.contactId;
    }
    if (fields.customerId !== undefined) {
      patch.customerId = fields.customerId;
    }
    if (fields.priority !== undefined) {
      patch.priority = fields.priority.trim() || undefined;
    }
    if (Object.keys(patch).length === 0) {
      return followUpId;
    }
    await ctx.db.patch(followUpId, patch);
    return followUpId;
  },
});

export const remove = mutation({
  args: { followUpId: v.id("followUps") },
  handler: async (ctx, { followUpId }) => {
    const cur = await ctx.db.get(followUpId);
    if (!cur) {
      throw new Error("Follow-up not found");
    }
    await ctx.db.delete(followUpId);
    return { deleted: true as const };
  },
});

export const markComplete = mutation({
  args: {
    followUpId: v.id("followUps"),
    completedBy: v.optional(v.string()),
  },
  handler: async (ctx, { followUpId, completedBy }) => {
    const cur = await ctx.db.get(followUpId);
    if (!cur) {
      throw new Error("Follow-up not found");
    }
    const now = Date.now();
    await ctx.db.patch(followUpId, {
      completedAt: now,
      ...(completedBy?.trim()
        ? { completedBy: completedBy.trim() }
        : {}),
    });
    return followUpId;
  },
});

export const listForContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    return await ctx.db
      .query("followUps")
      .withIndex("by_contactId_dueAt", (q) => q.eq("contactId", contactId))
      .order("asc")
      .collect();
  },
});

export const listForCustomer = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    return await ctx.db
      .query("followUps")
      .withIndex("by_customerId_dueAt", (q) =>
        q.eq("customerId", customerId),
      )
      .order("asc")
      .collect();
  },
});

/** Every follow-up that is not done yet, most overdue first. */
export const listOpen = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("followUps").withIndex("by_dueAt").collect();
    const open = rows.filter((f) => !f.completedAt).slice(0, 100);
    return await Promise.all(
      open.map(async (f) => {
        const contact = f.contactId ? await ctx.db.get(f.contactId) : null;
        return {
          _id: f._id,
          title: f.title,
          dueAt: f.dueAt,
          priority: f.priority ?? null,
          contactId: f.contactId ?? null,
          contactName: contact?.displayName ?? null,
        };
      }),
    );
  },
});
