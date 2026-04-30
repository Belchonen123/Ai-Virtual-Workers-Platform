import { internalQuery, mutation, query } from "./_generated/server";
import { v } from "convex/values";

const WEBHOOK_KEY = "outbound_webhook_url";

export const getOutboundWebhookUrl = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_KEY))
      .unique();
    return row?.value ?? "";
  },
});

export const getOutboundWebhookUrlInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_KEY))
      .unique();
    return row?.value?.trim() || null;
  },
});

export const setOutboundWebhookUrl = mutation({
  args: { url: v.string() },
  handler: async (ctx, { url }) => {
    const trimmed = url.trim();
    const now = Date.now();
    const existing = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_KEY))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { value: trimmed, updatedAt: now });
      return;
    }
    await ctx.db.insert("settingsKV", {
      key: WEBHOOK_KEY,
      value: trimmed,
      updatedAt: now,
    });
  },
});
