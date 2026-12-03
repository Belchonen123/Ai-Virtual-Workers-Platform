import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";

import {
  type CampaignAudience,
  type ContactFilter,
  type ContactRowForAudience,
  MAX_CAMPAIGN_RECIPIENTS,
  contactMatchesFilter,
} from "../lib/campaignAudience";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import {
  contactEmailOptedOut,
  contactSmsOptedOut,
} from "./compliance";

const jsonObject = v.record(v.string(), v.any());

const DEFAULT_SLUG = "default";

type CampaignStats = {
  queued: number;
  sent: number;
  failed: number;
  skipped: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  complained: number;
};

function emptyStats(): CampaignStats {
  return {
    queued: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    delivered: 0,
    opened: 0,
    clicked: 0,
    bounced: 0,
    complained: 0,
  };
}

async function defaultWorkspaceDoc(ctx: QueryCtx | MutationCtx) {
  return await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_SLUG))
    .unique();
}

function parseAudience(raw: unknown): CampaignAudience | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.kind === "contact_filter" && o.filter && typeof o.filter === "object") {
    return { kind: "contact_filter", filter: o.filter as ContactFilter };
  }
  if (o.kind === "contact_ids" && Array.isArray(o.contactIds)) {
    return {
      kind: "contact_ids",
      contactIds: o.contactIds.map((x) => String(x)),
    };
  }
  return null;
}

async function resolveRecipientIds(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">,
  audience: CampaignAudience,
): Promise<Id<"contacts">[]> {
  const out: Id<"contacts">[] = [];
  const ws = workspaceId as string;

  if (audience.kind === "contact_ids") {
    for (const idStr of audience.contactIds) {
      if (out.length >= MAX_CAMPAIGN_RECIPIENTS) break;
      const c = await ctx.db.get(idStr as Id<"contacts">);
      if (!c || (c.workspaceId as string | undefined) !== ws) continue;
      out.push(c._id);
    }
    return out;
  }

  const filter = audience.filter;
  const rows = await ctx.db
    .query("contacts")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .collect();

  for (const c of rows) {
    if (out.length >= MAX_CAMPAIGN_RECIPIENTS) break;
    const row: ContactRowForAudience = {
      _id: c._id,
      workspaceId: c.workspaceId as string | undefined,
      displayName: c.displayName,
      email: c.email,
      phone: c.phone,
      phoneE164: c.phoneE164,
      leadStage: c.leadStage,
      tags: c.tags,
      archived: c.archived,
      marketingOptOutEmail: c.marketingOptOutEmail,
      marketingOptOutSms: c.marketingOptOutSms,
    };
    if (contactMatchesFilter(row, ws, filter)) {
      out.push(c._id);
    }
  }
  return out;
}

export const previewAudienceCount = query({
  args: { audience: jsonObject },
  handler: async (ctx, { audience }) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_SLUG))
      .unique();
    if (!ws) {
      return { count: 0, error: "No default workspace" };
    }
    const parsed = parseAudience(audience);
    if (!parsed) {
      return { count: 0, error: "Invalid audience" };
    }
    const ids = await resolveRecipientIds(ctx, ws._id, parsed);
    return { count: ids.length, error: undefined };
  },
});

export const listForDefaultWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_SLUG))
      .unique();
    if (!ws) return [];
    const rows = await ctx.db
      .query("campaigns")
      .withIndex("by_workspaceId_status", (q) => q.eq("workspaceId", ws._id))
      .collect();
    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows;
  },
});

export const get = query({
  args: { campaignId: v.id("campaigns") },
  handler: async (ctx, { campaignId }) => {
    const row = await ctx.db.get(campaignId);
    if (!row) return null;
    const ws = await defaultWorkspaceDoc(ctx);
    if (!ws || row.workspaceId !== ws._id) return null;
    return row;
  },
});

export const getSends = query({
  args: {
    campaignId: v.id("campaigns"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { campaignId, limit }) => {
    const lim = Math.min(Math.max(limit ?? 100, 1), 500);
    const camp = await ctx.db.get(campaignId);
    if (!camp) return [];
    const ws = await defaultWorkspaceDoc(ctx);
    if (!ws || camp.workspaceId !== ws._id) return [];
    return await ctx.db
      .query("campaignSends")
      .withIndex("by_campaignId", (q) => q.eq("campaignId", campaignId))
      .order("desc")
      .take(lim);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    channel: v.union(v.literal("email"), v.literal("sms")),
    templateId: v.id("messageTemplates"),
    audience: jsonObject,
    scheduledAt: v.number(),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const now = Date.now();
    const name = args.name.trim();
    if (!name) throw new Error("Name is required.");

    const tmpl = await ctx.db.get(args.templateId);
    if (!tmpl || tmpl.workspaceId !== workspaceId) {
      throw new Error("Template not found.");
    }
    if (tmpl.channel !== args.channel) {
      throw new Error("Template channel must match the campaign channel.");
    }

    const parsed = parseAudience(args.audience);
    if (!parsed) {
      throw new Error("Invalid audience.");
    }

    const campaignId = await ctx.db.insert("campaigns", {
      workspaceId,
      channel: args.channel,
      name,
      templateId: args.templateId,
      audience: args.audience as Record<string, unknown>,
      scheduledAt: args.scheduledAt,
      status: "scheduled",
      stats: emptyStats(),
      createdAt: now,
      updatedAt: now,
    });

    if (args.scheduledAt <= Date.now()) {
      await ctx.scheduler.runAfter(0, internal.campaigns.beginSend, {
        campaignId,
      });
    }

    return campaignId;
  },
});

export const cancelScheduled = mutation({
  args: { campaignId: v.id("campaigns") },
  handler: async (ctx, { campaignId }) => {
    const row = await ctx.db.get(campaignId);
    if (!row) throw new Error("Campaign not found.");
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    if (row.workspaceId !== workspaceId) throw new Error("Campaign not found.");
    if (row.status !== "scheduled") {
      throw new Error("Only scheduled campaigns can be canceled.");
    }
    await ctx.db.patch(campaignId, {
      status: "canceled",
      updatedAt: Date.now(),
    });
  },
});

export const beginSend = internalMutation({
  args: { campaignId: v.id("campaigns") },
  handler: async (ctx, { campaignId }) => {
    const campaign = await ctx.db.get(campaignId);
    if (!campaign || campaign.status !== "scheduled") {
      return;
    }

    const tmpl = await ctx.db.get(campaign.templateId);
    if (!tmpl || tmpl.workspaceId !== campaign.workspaceId) {
      await ctx.db.patch(campaignId, {
        status: "failed",
        updatedAt: Date.now(),
      });
      return;
    }

    if (campaign.channel === "sms") {
      try {
        await ctx.runMutation(internal.compliance.assertBulkSmsCompliance, {
          workspaceId: campaign.workspaceId,
        });
      } catch {
        await ctx.db.patch(campaignId, {
          status: "failed",
          updatedAt: Date.now(),
        });
        return;
      }
    }

    const audienceParsed = parseAudience(campaign.audience);
    if (!audienceParsed) {
      await ctx.db.patch(campaignId, {
        status: "failed",
        updatedAt: Date.now(),
      });
      return;
    }

    const recipientIds = await resolveRecipientIds(
      ctx,
      campaign.workspaceId,
      audienceParsed,
    );

    const now = Date.now();
    let queued = 0;
    let skipped = 0;

    for (const contactId of recipientIds) {
      const contact = await ctx.db.get(contactId);
      if (!contact) {
        skipped += 1;
        continue;
      }

      if (campaign.channel === "email") {
        if (contactEmailOptedOut(contact)) {
          await ctx.db.insert("campaignSends", {
            campaignId,
            contactId,
            status: "skipped",
            errorMessage: "opted_out_email",
          });
          skipped += 1;
          continue;
        }
        if (!contact.email?.trim()) {
          await ctx.db.insert("campaignSends", {
            campaignId,
            contactId,
            status: "skipped",
            errorMessage: "missing_email",
          });
          skipped += 1;
          continue;
        }
      } else {
        if (contactSmsOptedOut(contact)) {
          await ctx.db.insert("campaignSends", {
            campaignId,
            contactId,
            status: "skipped",
            errorMessage: "opted_out_sms",
          });
          skipped += 1;
          continue;
        }
        const to = contact.phoneE164?.trim() || contact.phone?.trim();
        if (!to) {
          await ctx.db.insert("campaignSends", {
            campaignId,
            contactId,
            status: "skipped",
            errorMessage: "missing_phone",
          });
          skipped += 1;
          continue;
        }
      }

      await ctx.db.insert("campaignSends", {
        campaignId,
        contactId,
        status: "queued",
      });
      queued += 1;
    }

    const stats: CampaignStats = {
      queued,
      sent: 0,
      failed: 0,
      skipped,
      delivered: 0,
      opened: 0,
      clicked: 0,
      bounced: 0,
      complained: 0,
    };

    await ctx.db.patch(campaignId, {
      status: "sending",
      stats,
      lastDispatchAt: undefined,
      updatedAt: now,
    });

    if (queued === 0) {
      await ctx.db.patch(campaignId, {
        status: "sent",
        updatedAt: Date.now(),
      });
      return;
    }

    await ctx.scheduler.runAfter(
      0,
      internal.campaignActions.processCampaignStep,
      {
        campaignId,
      },
    );
  },
});

export const claimNextQueuedSend = internalMutation({
  args: { campaignId: v.id("campaigns") },
  handler: async (ctx, { campaignId }) => {
    const row = await ctx.db
      .query("campaignSends")
      .withIndex("by_campaignId_status", (q) =>
        q.eq("campaignId", campaignId).eq("status", "queued"),
      )
      .first();
    if (!row) {
      return null;
    }
    await ctx.db.patch(row._id, { status: "sending" });
    return { sendId: row._id, contactId: row.contactId };
  },
});

export const markSendResult = internalMutation({
  args: {
    sendId: v.id("campaignSends"),
    campaignId: v.id("campaigns"),
    status: v.union(
      v.literal("sent"),
      v.literal("failed"),
      v.literal("skipped"),
    ),
    messageId: v.optional(v.id("inboxMessages")),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const patch: Record<string, unknown> = {
      status: args.status,
      sentAt: args.status === "sent" ? now : undefined,
      errorMessage: args.errorMessage,
    };
    if (args.messageId) {
      patch.messageId = args.messageId;
    }
    await ctx.db.patch(args.sendId, patch);

    const camp = await ctx.db.get(args.campaignId);
    if (!camp?.stats) return;
    const stats = camp.stats as Record<string, number>;
    const next = { ...stats };
    if (args.status === "sent") {
      next.sent = (next.sent ?? 0) + 1;
      next.queued = Math.max(0, (next.queued ?? 0) - 1);
    } else if (args.status === "failed") {
      next.failed = (next.failed ?? 0) + 1;
      next.queued = Math.max(0, (next.queued ?? 0) - 1);
    } else {
      next.skipped = (next.skipped ?? 0) + 1;
      next.queued = Math.max(0, (next.queued ?? 0) - 1);
    }
    await ctx.db.patch(args.campaignId, { stats: next, updatedAt: now });
  },
});

export const bumpLastDispatch = internalMutation({
  args: {
    campaignId: v.id("campaigns"),
    at: v.number(),
  },
  handler: async (ctx, { campaignId, at }) => {
    await ctx.db.patch(campaignId, {
      lastDispatchAt: at,
      updatedAt: at,
    });
  },
});

export const tryFinishCampaign = internalMutation({
  args: { campaignId: v.id("campaigns") },
  handler: async (ctx, { campaignId }) => {
    const q = await ctx.db
      .query("campaignSends")
      .withIndex("by_campaignId_status", (q) =>
        q.eq("campaignId", campaignId).eq("status", "queued"),
      )
      .first();
    if (q) return;
    const s = await ctx.db
      .query("campaignSends")
      .withIndex("by_campaignId_status", (q) =>
        q.eq("campaignId", campaignId).eq("status", "sending"),
      )
      .first();
    if (s) return;
    await ctx.db.patch(campaignId, {
      status: "sent",
      updatedAt: Date.now(),
    });
  },
});

export const pollScheduledCampaigns = internalMutation({
  args: {},
  handler: async (ctx) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_SLUG))
      .unique();
    if (!ws) return;

    const now = Date.now();
    const candidates = await ctx.db
      .query("campaigns")
      .withIndex("by_workspaceId_status", (q) =>
        q.eq("workspaceId", ws._id).eq("status", "scheduled"),
      )
      .collect();

    for (const c of candidates) {
      if (c.scheduledAt != null && c.scheduledAt <= now) {
        await ctx.scheduler.runAfter(0, internal.campaigns.beginSend, {
          campaignId: c._id,
        });
      }
    }
  },
});

export const getCampaignForWorker = internalQuery({
  args: { campaignId: v.id("campaigns") },
  handler: async (ctx, { campaignId }) => {
    return await ctx.db.get(campaignId);
  },
});

export const getContactDoc = internalQuery({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    return await ctx.db.get(contactId);
  },
});

export const getTemplateDoc = internalQuery({
  args: { templateId: v.id("messageTemplates") },
  handler: async (ctx, { templateId }) => {
    return await ctx.db.get(templateId);
  },
});

export const getWorkspaceDoc = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    return await ctx.db.get(workspaceId);
  },
});
