import { internalMutation, internalQuery } from "./_generated/server";
import { query } from "./functions";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

export const createDeliveryInternal = internalMutation({
  args: {
    url: v.string(),
    event: v.string(),
    bodyJson: v.string(),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    return await ctx.db.insert("webhookDeliveries", {
      url: args.url,
      event: args.event,
      bodyJson: args.bodyJson,
      attemptCount: 0,
      createdAt: Date.now(),
      workspaceId,
    });
  },
});

export const applyWebhookAttemptResult = internalMutation({
  args: {
    deliveryId: v.id("webhookDeliveries"),
    ok: v.boolean(),
    statusCode: v.optional(v.number()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, { deliveryId, ok, statusCode, errorMessage }) => {
    const d = await ctx.db.get(deliveryId);
    if (!d) {
      return;
    }
    if (d.succeededAt) {
      return;
    }

    const now = Date.now();
    // After each failed attempt: 30s, 2m, 10m, then 1h; the 5th failure abandons.
    const BACKOFF_MS = [30_000, 120_000, 600_000, 3_600_000] as const;

    if (ok) {
      await ctx.db.patch(deliveryId, {
        succeededAt: now,
        lastAttemptAt: now,
        lastStatusCode: statusCode,
        lastError: undefined,
        nextAttemptAt: undefined,
      });
      return;
    }

    const nextCount = d.attemptCount + 1;
    if (nextCount >= 5) {
      await ctx.db.patch(deliveryId, {
        attemptCount: nextCount,
        abandonedAt: now,
        lastAttemptAt: now,
        lastStatusCode: statusCode,
        lastError: errorMessage ?? (statusCode != null ? `HTTP ${statusCode}` : "Request failed"),
        nextAttemptAt: undefined,
      });
      return;
    }

    const delayMs = BACKOFF_MS[nextCount - 1];
    await ctx.db.patch(deliveryId, {
      attemptCount: nextCount,
      lastAttemptAt: now,
      lastStatusCode: statusCode,
      lastError: errorMessage ?? (statusCode != null ? `HTTP ${statusCode}` : "Request failed"),
      nextAttemptAt: now + delayMs,
    });
  },
});

export const listDueRetries = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) => {
    const now = Date.now();
    const candidates = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_nextAttemptAt", (q) => q.lte("nextAttemptAt", now))
      .collect();
    return candidates
      .filter((d) => !d.succeededAt && !d.abandonedAt)
      .slice(0, limit);
  },
});

export const getDeliveryForAttempt = internalQuery({
  args: { deliveryId: v.id("webhookDeliveries") },
  handler: async (ctx, { deliveryId }) => {
    return await ctx.db.get(deliveryId);
  },
});

export const listRecentWebhookDeliveries = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("webhookDeliveries").order("desc").take(50);
  },
});
