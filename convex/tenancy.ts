import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

/**
 * Who sees what.
 *
 * - Signed out: the caller works in the shared demo workspace (slug "default").
 *   Anyone can read and change it; nothing in it is private.
 * - Signed in: the caller works in a workspace owned by their account. Its rows
 *   are invisible to the demo and to every other account.
 *
 * Rows written before accounts existed have no `workspaceId`; they belong to the demo.
 *
 * Public queries and mutations get this enforced on every read and write by
 * `functions.ts`. Background work (webhooks, scheduled jobs) runs without a
 * caller, so it must take the workspace from the row it is working on, never
 * from `getOrCreateCallerWorkspaceId`.
 */
export const DEMO_WORKSPACE_SLUG = "default";

type RawDb = QueryCtx["db"];

/** The signed-in account's id (from Clerk), or null when signed out. */
export async function callerUserId(ctx: QueryCtx | MutationCtx): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  return identity?.subject ?? null;
}

export async function demoWorkspaceId(db: RawDb): Promise<Id<"workspaces"> | null> {
  const row = await db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", DEMO_WORKSPACE_SLUG))
    .unique();
  return row?._id ?? null;
}

/** The workspace this caller reads from; null when it has not been created yet. */
export async function callerWorkspaceId(ctx: QueryCtx | MutationCtx): Promise<Id<"workspaces"> | null> {
  const userId = await callerUserId(ctx);
  if (!userId) return await demoWorkspaceId(ctx.db);
  const mine = await ctx.db
    .query("workspaces")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", userId))
    .first();
  return mine?._id ?? null;
}

/** The workspace this caller writes to, created on first use. */
export async function getOrCreateCallerWorkspaceId(ctx: MutationCtx): Promise<Id<"workspaces">> {
  const existing = await callerWorkspaceId(ctx);
  if (existing) return existing;
  const userId = await callerUserId(ctx);
  const now = Date.now();
  if (!userId) {
    return await ctx.db.insert("workspaces", { name: "Demo", slug: DEMO_WORKSPACE_SLUG, createdAt: now });
  }
  return await ctx.db.insert("workspaces", {
    name: "My workspace",
    slug: `u-${userId.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    ownerId: userId,
    createdAt: now,
  });
}

/** The workspace a row belongs to (rows without one are demo rows). */
export function workspaceOfRow(
  row: { workspaceId?: Id<"workspaces"> },
  demoId: Id<"workspaces"> | null,
): Id<"workspaces"> | null {
  return row.workspaceId ?? demoId;
}

/**
 * For background work: the workspace of the row being processed. Falls back to the
 * demo only for rows that predate accounts.
 */
export async function workspaceForRow(
  ctx: MutationCtx,
  row: { workspaceId?: Id<"workspaces"> } | null | undefined,
): Promise<Id<"workspaces">> {
  if (row?.workspaceId) return row.workspaceId;
  const demo = await demoWorkspaceId(ctx.db);
  if (demo) return demo;
  return await ctx.db.insert("workspaces", { name: "Demo", slug: DEMO_WORKSPACE_SLUG, createdAt: Date.now() });
}

/**
 * The caller's workspace row. Replaces the old "look up the workspace named default":
 * signed out this is still the demo workspace; signed in it is the account's own.
 */
export async function callerWorkspaceDoc(ctx: QueryCtx | MutationCtx) {
  const id = await callerWorkspaceId(ctx);
  return id ? await ctx.db.get(id) : null;
}
