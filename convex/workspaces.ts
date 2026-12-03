import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

const DEFAULT_WORKSPACE_SLUG = "default";

/** Used by mutations inserting tenant-scoped rows; keeps a single default workspace. */
export async function getOrCreateDefaultWorkspaceId(
  ctx: MutationCtx,
): Promise<Id<"workspaces">> {
  const existing = await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
    .unique();
  if (existing) {
    return existing._id;
  }
  const now = Date.now();
  return await ctx.db.insert("workspaces", {
    name: "Default",
    slug: DEFAULT_WORKSPACE_SLUG,
    createdAt: now,
  });
}

export const getOrCreateDefault = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await getOrCreateDefaultWorkspaceId(ctx);
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("workspaces").order("desc").collect();
  },
});

export const getById = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    return await ctx.db.get(workspaceId);
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const s = slug.trim().toLowerCase();
    if (!s) return null;
    return await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", s))
      .unique();
  },
});

/** Default workspace row for hosted surfaces branding (P4.4 / P9.3). */
export const getDefaultBranding = query({
  args: {},
  handler: async (ctx) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
      .unique();
    if (!ws) return null;
    return {
      workspaceId: ws._id,
      name: ws.name,
      brandLogoUrl: ws.brandLogoUrl,
      brandPrimaryHex: ws.brandPrimaryHex,
    };
  },
});

export const updateBranding = mutation({
  args: {
    brandLogoUrl: v.optional(v.string()),
    brandPrimaryHex: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const patch: Record<string, unknown> = {};
    if (args.brandLogoUrl !== undefined) {
      const t = args.brandLogoUrl.trim();
      patch.brandLogoUrl = t === "" ? undefined : t;
    }
    if (args.brandPrimaryHex !== undefined) {
      const t = args.brandPrimaryHex.trim();
      patch.brandPrimaryHex = t === "" ? undefined : t;
    }
    await ctx.db.patch(workspaceId, patch);
    return await ctx.db.get(workspaceId);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    slug: v.string(),
  },
  handler: async (ctx, { name, slug }) => {
    const n = name.trim();
    const s = slug.trim().toLowerCase();
    if (!n || !s) {
      throw new Error("Name and slug are required");
    }
    const clash = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", s))
      .unique();
    if (clash) {
      throw new Error("Slug already in use");
    }
    const now = Date.now();
    return await ctx.db.insert("workspaces", {
      name: n,
      slug: s,
      createdAt: now,
    });
  },
});

export const setEmailDefaults = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    defaultOutboundEmailFrom: v.optional(v.string()),
  },
  handler: async (ctx, { workspaceId, defaultOutboundEmailFrom }) => {
    const patch: { defaultOutboundEmailFrom?: string | undefined } = {};
    const trimmed = defaultOutboundEmailFrom?.trim();
    if (trimmed === undefined) {
      patch.defaultOutboundEmailFrom = undefined;
    } else if (trimmed === "") {
      patch.defaultOutboundEmailFrom = undefined;
    } else {
      patch.defaultOutboundEmailFrom = trimmed;
    }
    await ctx.db.patch(workspaceId, patch);
    return await ctx.db.get(workspaceId);
  },
});

export const setAiNextActionGuidance = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    aiNextActionGuidance: v.optional(v.string()),
  },
  handler: async (ctx, { workspaceId, aiNextActionGuidance }) => {
    const patch: { aiNextActionGuidance?: string | undefined } = {};
    if (aiNextActionGuidance === undefined) {
      patch.aiNextActionGuidance = undefined;
    } else {
      const t = aiNextActionGuidance.trim();
      patch.aiNextActionGuidance = t === "" ? undefined : t;
    }
    await ctx.db.patch(workspaceId, patch);
    return await ctx.db.get(workspaceId);
  },
});

export const setComplianceSettings = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    smsComplianceFooter: v.optional(v.string()),
    a2p10dlcSelfAttested: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    { workspaceId, smsComplianceFooter, a2p10dlcSelfAttested },
  ) => {
    const patch: Record<string, unknown> = {};
    if (smsComplianceFooter !== undefined) {
      const t = smsComplianceFooter.trim();
      patch.smsComplianceFooter = t === "" ? undefined : t;
    }
    if (a2p10dlcSelfAttested !== undefined) {
      patch.a2p10dlcSelfAttested = a2p10dlcSelfAttested;
    }
    if (Object.keys(patch).length === 0) {
      return await ctx.db.get(workspaceId);
    }
    await ctx.db.patch(workspaceId, patch);
    return await ctx.db.get(workspaceId);
  },
});

export const backfillDefaultWorkspace = mutation({
  args: {},
  handler: async (ctx) => {
    const wsId = await getOrCreateDefaultWorkspaceId(ctx);
    let patched = 0;

    const tables = [
      "workers",
      "tasks",
      "customers",
      "contacts",
      "callLogs",
      "voiceLiveCalls",
      "capturedData",
      "exceptions",
      "demoSessions",
      "leads",
      "browserLiveSessions",
      "notes",
      "followUps",
      "deals",
      "customFieldDefs",
      "apiKeys",
      "webhookDeliveries",
    ] as const;

    for (const table of tables) {
      const rows = await ctx.db.query(table).collect();
      for (const row of rows) {
        if (row.workspaceId === undefined) {
          await ctx.db.patch(row._id, { workspaceId: wsId });
          patched += 1;
        }
      }
    }

    return { workspaceId: wsId, patched };
  },
});
