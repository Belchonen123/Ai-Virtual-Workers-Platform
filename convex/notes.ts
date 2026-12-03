import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { diffPatch, record as recordAudit } from "./audit";

export const create = mutation({
  args: {
    body: v.string(),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    taskId: v.optional(v.id("tasks")),
    author: v.optional(v.string()),
    pinned: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const body = args.body.trim();
    if (!body) {
      throw new Error("body is required");
    }
    const now = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const noteId = await ctx.db.insert("notes", {
      body,
      createdAt: now,
      updatedAt: now,
      workspaceId,
      ...(args.contactId ? { contactId: args.contactId } : {}),
      ...(args.customerId ? { customerId: args.customerId } : {}),
      ...(args.taskId ? { taskId: args.taskId } : {}),
      ...(args.author?.trim() ? { author: args.author.trim() } : {}),
      ...(args.pinned !== undefined ? { pinned: args.pinned } : {}),
    });
    await recordAudit(ctx, {
      entity: "note",
      entityId: noteId,
      action: "created",
      workspaceId,
    });
    return noteId;
  },
});

export const update = mutation({
  args: {
    noteId: v.id("notes"),
    body: v.optional(v.string()),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    taskId: v.optional(v.id("tasks")),
    author: v.optional(v.string()),
    pinned: v.optional(v.boolean()),
  },
  handler: async (ctx, { noteId, ...fields }) => {
    const cur = await ctx.db.get(noteId);
    if (!cur) {
      throw new Error("Note not found");
    }
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (fields.body !== undefined) {
      const b = fields.body.trim();
      if (!b) {
        throw new Error("body cannot be empty");
      }
      patch.body = b;
    }
    if (fields.contactId !== undefined) {
      patch.contactId = fields.contactId;
    }
    if (fields.customerId !== undefined) {
      patch.customerId = fields.customerId;
    }
    if (fields.taskId !== undefined) {
      patch.taskId = fields.taskId;
    }
    if (fields.author !== undefined) {
      patch.author = fields.author.trim() || undefined;
    }
    if (fields.pinned !== undefined) {
      patch.pinned = fields.pinned;
    }
    const changes = diffPatch(
      cur as unknown as Record<string, unknown>,
      patch,
    );
    await ctx.db.patch(noteId, patch);
    if (changes) {
      await recordAudit(ctx, {
        entity: "note",
        entityId: noteId,
        action: "updated",
        changes,
        workspaceId: cur.workspaceId,
      });
    }
    return noteId;
  },
});

export const remove = mutation({
  args: { noteId: v.id("notes") },
  handler: async (ctx, { noteId }) => {
    const cur = await ctx.db.get(noteId);
    if (!cur) {
      throw new Error("Note not found");
    }
    await ctx.db.delete(noteId);
    await recordAudit(ctx, {
      entity: "note",
      entityId: noteId,
      action: "deleted",
      changes: {
        body: { from: cur.body.slice(0, 500), to: null },
      },
      workspaceId: cur.workspaceId,
    });
    return { deleted: true as const };
  },
});

export const listForContact = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    return await ctx.db
      .query("notes")
      .withIndex("by_contactId_createdAt", (q) => q.eq("contactId", contactId))
      .order("desc")
      .collect();
  },
});

export const listForCustomer = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    return await ctx.db
      .query("notes")
      .withIndex("by_customerId_createdAt", (q) =>
        q.eq("customerId", customerId),
      )
      .order("desc")
      .collect();
  },
});
