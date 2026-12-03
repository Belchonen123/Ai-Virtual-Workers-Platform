import type { MutationCtx } from "./_generated/server";
import { internalMutation } from "./_generated/server";
import { mutation, query } from "./functions";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const verifyResult = v.union(
  v.object({
    valid: v.literal(true),
    scopes: v.array(v.string()),
    keyId: v.id("apiKeys"),
  }),
  v.object({
    valid: v.literal(false),
  }),
);

async function sha256Hex(message: string): Promise<string> {
  const data = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function generateFullKey(): string {
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  const hex = [...raw].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `vwp_${hex}`;
}

const DEFAULT_SCOPES = ["read", "write", "export"];

type VerifyOk = { valid: true; scopes: string[]; keyId: Id<"apiKeys"> };
type VerifyFail = { valid: false };
type VerifyOut = VerifyOk | VerifyFail;

async function verifyKey(ctx: MutationCtx, key: string): Promise<VerifyOut> {
  const trimmed = key.trim();
  if (trimmed.length < 8) {
    return { valid: false };
  }
  const prefix = trimmed.slice(0, 8);
  const hash = await sha256Hex(trimmed);
  const candidates = await ctx.db
    .query("apiKeys")
    .withIndex("by_prefix", (q) => q.eq("prefix", prefix))
    .collect();
  const row = candidates.find((c) => c.hash === hash);
  if (!row || row.revokedAt != null) {
    return { valid: false };
  }
  await ctx.db.patch(row._id, { lastUsedAt: Date.now() });
  return { valid: true, scopes: row.scopes, keyId: row._id };
}

/** @internal Used from other Convex functions; bumps `lastUsedAt` on success. */
export const verify = internalMutation({
  args: { key: v.string() },
  returns: verifyResult,
  handler: async (ctx, { key }): Promise<VerifyOut> => verifyKey(ctx, key),
});

/**
 * Public entry used by Next.js `requireApiAuth` only (same behavior as `verify`).
 * Exposed so `ConvexHttpClient` can call it; treat the raw key like a password.
 */
export const verifyForRoute = mutation({
  args: { key: v.string() },
  returns: verifyResult,
  handler: async (ctx, { key }): Promise<VerifyOut> => verifyKey(ctx, key),
});

export const create = mutation({
  args: {
    name: v.string(),
    scopes: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { name, scopes }) => {
    const fullKey = generateFullKey();
    const prefix = fullKey.slice(0, 8);
    const hash = await sha256Hex(fullKey);
    const now = Date.now();
    const sc =
      scopes && scopes.length > 0 ? scopes : [...DEFAULT_SCOPES];
    const keyId = await ctx.db.insert("apiKeys", {
      name: name.trim(),
      prefix,
      hash,
      scopes: sc,
      createdAt: now,
      workspaceId: await getOrCreateDefaultWorkspaceId(ctx),
    });
    return { keyId, key: fullKey, prefix };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("apiKeys").collect();
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(
        ({
          _id,
          name,
          prefix,
          scopes,
          createdAt,
          lastUsedAt,
          revokedAt,
        }) => ({
          keyId: _id,
          name,
          prefix,
          scopes,
          createdAt,
          lastUsedAt: lastUsedAt ?? null,
          revokedAt: revokedAt ?? null,
        }),
      );
  },
});

export const revoke = mutation({
  args: { keyId: v.id("apiKeys") },
  handler: async (ctx, { keyId }) => {
    const row = await ctx.db.get(keyId);
    if (!row) {
      throw new Error("API key not found");
    }
    if (row.revokedAt != null) {
      return;
    }
    await ctx.db.patch(keyId, { revokedAt: Date.now() });
  },
});
