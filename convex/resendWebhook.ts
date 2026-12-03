import { type MutationCtx } from "./_generated/server";
import { mutation } from "./functions";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";

function requireIngestSecret(provided: string) {
  const expected = process.env.INBOUND_INGEST_SECRET?.trim();
  if (!expected || provided !== expected) {
    throw new Error("Unauthorized");
  }
}

/** Higher = more recent / severe for campaignSends.status roll-up. */
const STATUS_RANK: Record<string, number> = {
  queued: -3,
  sending: -2,
  skipped: -2,
  failed: -1,
  sent: 0,
  delivered: 1,
  opened: 2,
  clicked: 3,
  bounced: 4,
  complained: 5,
};

function shouldRollupToStatus(
  current: string | undefined,
  incoming: string,
): boolean {
  const a = STATUS_RANK[current ?? ""] ?? -99;
  const b = STATUS_RANK[incoming] ?? -99;
  return b > a;
}

async function bumpCampaignStat(
  ctx: MutationCtx,
  campaignId: Id<"campaigns">,
  key: "delivered" | "opened" | "clicked" | "bounced" | "complained",
) {
  const camp = await ctx.db.get(campaignId);
  if (!camp?.stats || typeof camp.stats !== "object") return;
  const stats = { ...(camp.stats as Record<string, number>) };
  stats[key] = (stats[key] ?? 0) + 1;
  await ctx.db.patch(campaignId, {
    stats,
    updatedAt: Date.now(),
  });
}

export const ingestResendEvent = mutation({
  args: {
    ingestSecret: v.string(),
    type: v.string(),
    emailId: v.string(),
    clickUrl: v.optional(v.string()),
    bounceMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    requireIngestSecret(args.ingestSecret);

    const tracked = new Set([
      "email.delivered",
      "email.opened",
      "email.clicked",
      "email.bounced",
      "email.complained",
    ]);
    if (!tracked.has(args.type)) {
      return { ok: true as const, ignored: true };
    }

    const emailId = args.emailId.trim();
    if (!emailId) {
      return { ok: true as const, ignored: true };
    }

    const msg = await ctx.db
      .query("inboxMessages")
      .withIndex("by_externalId", (q) => q.eq("externalId", emailId))
      .first();

    if (!msg) {
      return { ok: true as const, unknownEmail: true };
    }
    if (msg.channel !== "email" || msg.direction !== "outbound") {
      return { ok: true as const, ignored: true };
    }

    const send = await ctx.db
      .query("campaignSends")
      .withIndex("by_messageId", (q) => q.eq("messageId", msg._id))
      .first();

    const now = Date.now();

    switch (args.type) {
      case "email.delivered": {
        const first = msg.deliveredAt == null;
        await ctx.db.patch(msg._id, {
          deliveredAt: msg.deliveredAt ?? now,
        });
        if (send && first) {
          if (shouldRollupToStatus(send.status, "delivered")) {
            await ctx.db.patch(send._id, { status: "delivered" });
          }
          await bumpCampaignStat(ctx, send.campaignId, "delivered");
        }
        break;
      }
      case "email.opened": {
        const first = msg.readAt == null;
        await ctx.db.patch(msg._id, {
          readAt: msg.readAt ?? now,
        });
        if (send && first) {
          if (shouldRollupToStatus(send.status, "opened")) {
            await ctx.db.patch(send._id, { status: "opened" });
          }
          await bumpCampaignStat(ctx, send.campaignId, "opened");
        }
        break;
      }
      case "email.clicked": {
        const url = args.clickUrl?.trim() || undefined;
        const first = msg.lastClickedAt == null;
        await ctx.db.patch(msg._id, {
          lastClickedAt: now,
          ...(url ? { lastClickedUrl: url } : {}),
        });
        if (send && first) {
          if (shouldRollupToStatus(send.status, "clicked")) {
            await ctx.db.patch(send._id, { status: "clicked" });
          }
          await bumpCampaignStat(ctx, send.campaignId, "clicked");
        }
        break;
      }
      case "email.bounced": {
        const firstBounce = send?.status !== "bounced";
        const reason =
          args.bounceMessage?.trim().slice(0, 500) || "email bounced";
        await ctx.db.patch(msg._id, {
          status: "failed",
          errorMessage: reason,
        });
        if (send) {
          if (shouldRollupToStatus(send.status, "bounced")) {
            await ctx.db.patch(send._id, { status: "bounced", errorMessage: reason });
          }
          if (firstBounce) {
            await bumpCampaignStat(ctx, send.campaignId, "bounced");
          }
        }
        break;
      }
      case "email.complained": {
        const first = send?.status !== "complained";
        const reason = args.bounceMessage?.trim().slice(0, 500) || "spam complaint";
        await ctx.db.patch(msg._id, {
          status: "failed",
          errorMessage: reason,
        });
        if (send) {
          if (shouldRollupToStatus(send.status, "complained")) {
            await ctx.db.patch(send._id, {
              status: "complained",
              errorMessage: reason,
            });
          }
          if (first) {
            await bumpCampaignStat(ctx, send.campaignId, "complained");
          }
        }
        break;
      }
      default:
        break;
    }

    return { ok: true as const };
  },
});
