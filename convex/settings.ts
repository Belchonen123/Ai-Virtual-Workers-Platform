import { internalMutation, internalQuery } from "./_generated/server";
import { mutation, query } from "./functions";
import { v } from "convex/values";

const WEBHOOK_KEY = "outbound_webhook_url";
/** Workspace KV key for HMAC signing secret (32 bytes, hex-encoded). */
const WEBHOOK_SECRET_KEY = "outboundWebhookSecret";

function randomSecretHex64(): string {
  const u = new Uint8Array(32);
  crypto.getRandomValues(u);
  return Array.from(u, (b) => b.toString(16).padStart(2, "0")).join("");
}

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

export const getOutboundWebhookSecret = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_SECRET_KEY))
      .unique();
    return row?.value ?? "";
  },
});

export const getOutboundWebhookSecretInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_SECRET_KEY))
      .unique();
    const value = row?.value?.trim();
    return value && value.length > 0 ? value : null;
  },
});

export const ensureOutboundWebhookSecretInternal = internalMutation({
  args: {},
  handler: async (ctx) => {
    const urlRow = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_KEY))
      .unique();
    const trimmed = urlRow?.value?.trim() ?? "";
    if (!trimmed) {
      return;
    }
    const now = Date.now();
    const secretRow = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_SECRET_KEY))
      .unique();
    if (secretRow?.value?.trim()) {
      return;
    }
    const secret = randomSecretHex64();
    if (secretRow) {
      await ctx.db.patch(secretRow._id, { value: secret, updatedAt: now });
    } else {
      await ctx.db.insert("settingsKV", {
        key: WEBHOOK_SECRET_KEY,
        value: secret,
        updatedAt: now,
      });
    }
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
    } else {
      await ctx.db.insert("settingsKV", {
        key: WEBHOOK_KEY,
        value: trimmed,
        updatedAt: now,
      });
    }

    if (trimmed.length === 0) {
      return;
    }
    const secretRow = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_SECRET_KEY))
      .unique();
    if (secretRow?.value?.trim()) {
      return;
    }
    const secret = randomSecretHex64();
    if (secretRow) {
      await ctx.db.patch(secretRow._id, { value: secret, updatedAt: now });
    } else {
      await ctx.db.insert("settingsKV", {
        key: WEBHOOK_SECRET_KEY,
        value: secret,
        updatedAt: now,
      });
    }
  },
});
