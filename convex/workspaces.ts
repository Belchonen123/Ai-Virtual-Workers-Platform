import { internalMutation, type MutationCtx, internalQuery } from "./_generated/server";
import { mutation, query } from "./functions";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

import { callerWorkspaceId, getOrCreateCallerWorkspaceId } from "./tenancy";

const DEFAULT_WORKSPACE_SLUG = "default";

/**
 * The workspace new rows belong to.
 *
 * Pass `anchor` (the task, worker or contact being worked on) whenever one exists:
 * background jobs and webhooks run without a signed-in caller, and the anchor keeps
 * their rows in the right workspace. Without an anchor this is the caller's own
 * workspace: private when signed in, the shared demo when not.
 */
export async function getOrCreateDefaultWorkspaceId(
  ctx: MutationCtx,
  anchor?: { workspaceId?: Id<"workspaces"> } | null,
): Promise<Id<"workspaces">> {
  if (anchor?.workspaceId) {
    return anchor.workspaceId;
  }
  return await getOrCreateCallerWorkspaceId(ctx);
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
/** For background jobs only: no workspace check, because they run without a signed-in caller. */
export const getByIdInternal = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => await ctx.db.get(workspaceId),
});

/** The caller's workspace: their own when signed in, the shared demo when not. */
export const current = query({
  args: {},
  handler: async (ctx) => {
    const id = await callerWorkspaceId(ctx);
    const row = id ? await ctx.db.get(id) : null;
    return row ? { _id: row._id, name: row.name, slug: row.slug, isDemo: !row.ownerId } : null;
  },
});

/** Creates the signed-in account's private workspace the first time it is needed. */
export const ensureMine = mutation({
  args: {},
  handler: async (ctx) => await getOrCreateCallerWorkspaceId(ctx),
});

/** For background jobs only: no workspace check, because they run without a signed-in caller. */
export const callerWorkspaceIdInternal = internalQuery({
  args: {},
  handler: async (ctx) => await callerWorkspaceId(ctx),
});

const WEEKDAYS_9_TO_5 = {
  mon: [{ start: "09:00", end: "17:00" }],
  tue: [{ start: "09:00", end: "17:00" }],
  wed: [{ start: "09:00", end: "17:00" }],
  thu: [{ start: "09:00", end: "17:00" }],
  fri: [{ start: "09:00", end: "17:00" }],
};

/**
 * Gives the caller's workspace what it needs to work out of the box. Today that is
 * one calendar, so a time agreed on a call has somewhere to land. Safe to call on
 * every visit: it does nothing once the calendar exists.
 */
export const ensureDefaults = mutation({
  args: { timeZone: v.optional(v.string()) },
  handler: async (ctx, { timeZone }) => {
    const workspaceId = await getOrCreateCallerWorkspaceId(ctx);
    const existing = await ctx.db
      .query("calendars")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .first();
    if (existing) {
      return { created: false };
    }
    const identity = await ctx.auth.getUserIdentity();
    const email = identity?.email?.trim().toLowerCase() || "owner@example.com";
    let zone = "America/New_York";
    if (timeZone) {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone });
        zone = timeZone;
      } catch {
        /* keep the default */
      }
    }
    const now = Date.now();
    await ctx.db.insert("calendars", {
      workspaceId,
      name: "Appointments",
      slug: `appointments-${workspaceId.slice(-8).toLowerCase()}`,
      ownerName: identity?.name?.trim() || email.split("@")[0],
      ownerEmail: email,
      timezone: zone,
      slotDurationMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 60,
      maxAdvanceDays: 60,
      availability: WEEKDAYS_9_TO_5,
      createdAt: now,
      updatedAt: now,
    });
    return { created: true };
  },
});
