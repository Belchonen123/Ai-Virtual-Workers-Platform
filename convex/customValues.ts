import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const DEFAULT_WORKSPACE_SLUG = "default";

const jsonMap = v.record(v.string(), v.any());

export const getForDefaultWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
      .unique();
    if (!ws) {
      return null;
    }
    const raw = ws.customValues;
    const customValues =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {};
    return {
      workspaceId: ws._id,
      customValues,
    };
  },
});

export const setForDefaultWorkspace = mutation({
  args: { customValues: jsonMap },
  handler: async (ctx, { customValues }) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    await ctx.db.patch(workspaceId, { customValues });
    return { ok: true as const };
  },
});
