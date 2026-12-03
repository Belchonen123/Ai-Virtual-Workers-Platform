import {
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const jsonObject = v.record(v.string(), v.any());
const DEFAULT_WORKSPACE_SLUG = "default";

async function defaultWorkspaceIdQuery(
  ctx: QueryCtx,
): Promise<Id<"workspaces"> | null> {
  const ws = await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
    .unique();
  return ws?._id ?? null;
}

export const listForEntity = query({
  args: { entity: v.string() },
  handler: async (ctx, { entity }) => {
    const workspaceId = await defaultWorkspaceIdQuery(ctx);
    if (!workspaceId) return [];
    const rows = await ctx.db
      .query("smartLists")
      .withIndex("by_workspaceId_entity", (q) =>
        q.eq("workspaceId", workspaceId).eq("entity", entity),
      )
      .collect();
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    return rows;
  },
});

export const get = query({
  args: { listId: v.id("smartLists") },
  handler: async (ctx, { listId }) => {
    const workspaceId = await defaultWorkspaceIdQuery(ctx);
    if (!workspaceId) return null;
    const row = await ctx.db.get(listId);
    if (!row || row.workspaceId !== workspaceId) return null;
    return row;
  },
});

export const create = mutation({
  args: {
    entity: v.string(),
    name: v.string(),
    filterGroup: jsonObject,
    sortBy: v.optional(v.string()),
    sortDir: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const now = Date.now();
    const n = args.name.trim();
    if (!n) throw new Error("Name is required");
    const entity = args.entity.trim();
    if (!entity) throw new Error("Entity is required");
    return await ctx.db.insert("smartLists", {
      workspaceId,
      entity,
      name: n,
      filterGroup: args.filterGroup,
      sortBy: args.sortBy?.trim() || undefined,
      sortDir: args.sortDir?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    listId: v.id("smartLists"),
    name: v.optional(v.string()),
    filterGroup: v.optional(jsonObject),
    sortBy: v.optional(v.union(v.string(), v.null())),
    sortDir: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const row = await ctx.db.get(args.listId);
    if (!row || row.workspaceId !== workspaceId) {
      throw new Error("Smart list not found");
    }
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.name !== undefined) {
      const n = args.name.trim();
      if (!n) throw new Error("Name is required");
      patch.name = n;
    }
    if (args.filterGroup !== undefined) {
      patch.filterGroup = args.filterGroup;
    }
    if (args.sortBy !== undefined) {
      patch.sortBy = args.sortBy === null ? undefined : args.sortBy.trim() || undefined;
    }
    if (args.sortDir !== undefined) {
      patch.sortDir =
        args.sortDir === null ? undefined : args.sortDir.trim() || undefined;
    }
    await ctx.db.patch(args.listId, patch);
  },
});

export const remove = mutation({
  args: { listId: v.id("smartLists") },
  handler: async (ctx, { listId }) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const row = await ctx.db.get(listId);
    if (!row || row.workspaceId !== workspaceId) {
      throw new Error("Smart list not found");
    }
    await ctx.db.delete(listId);
  },
});
