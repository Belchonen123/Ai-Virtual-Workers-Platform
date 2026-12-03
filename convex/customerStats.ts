import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

function isOpenExceptionStatus(status: string): boolean {
  const s = status.toLowerCase().trim();
  return s === "open" || s === "acknowledged";
}

export async function adjustCustomerContactCount(
  ctx: MutationCtx,
  customerId: Id<"customers">,
  delta: number,
  touchAtMs?: number,
): Promise<void> {
  const c = await ctx.db.get(customerId);
  if (!c) {
    return;
  }
  const n = Math.max(0, (c.contactCount ?? 0) + delta);
  const last =
    touchAtMs != null
      ? Math.max(c.lastActivityAt ?? 0, touchAtMs)
      : (c.lastActivityAt ?? 0);
  await ctx.db.patch(customerId, {
    contactCount: n,
    lastActivityAt: last > 0 ? last : undefined,
    updatedAt: Date.now(),
  });
}

export async function incrementCustomerCallCount(
  ctx: MutationCtx,
  customerId: Id<"customers">,
  atMs: number,
): Promise<void> {
  const c = await ctx.db.get(customerId);
  if (!c) {
    return;
  }
  await ctx.db.patch(customerId, {
    callCount: (c.callCount ?? 0) + 1,
    lastActivityAt: Math.max(c.lastActivityAt ?? 0, atMs),
    updatedAt: Date.now(),
  });
}

export async function incrementCustomerCapturedCount(
  ctx: MutationCtx,
  customerId: Id<"customers">,
  atMs: number,
): Promise<void> {
  const c = await ctx.db.get(customerId);
  if (!c) {
    return;
  }
  await ctx.db.patch(customerId, {
    capturedCount: (c.capturedCount ?? 0) + 1,
    lastActivityAt: Math.max(c.lastActivityAt ?? 0, atMs),
    updatedAt: Date.now(),
  });
}

export async function adjustCustomerOpenExceptionCount(
  ctx: MutationCtx,
  customerId: Id<"customers">,
  delta: number,
): Promise<void> {
  const c = await ctx.db.get(customerId);
  if (!c) {
    return;
  }
  await ctx.db.patch(customerId, {
    openExceptionCount: Math.max(0, (c.openExceptionCount ?? 0) + delta),
    updatedAt: Date.now(),
  });
}

/** Recompute denormalized CRM rollups for one customer (from DB truth). */
export async function recomputeCustomerStats(
  ctx: MutationCtx,
  customerId: Id<"customers">,
): Promise<void> {
  const contacts = await ctx.db
    .query("contacts")
    .withIndex("by_customerId", (q) => q.eq("customerId", customerId))
    .collect();
  const calls = await ctx.db
    .query("callLogs")
    .withIndex("by_customerId_startedAt", (q) => q.eq("customerId", customerId))
    .collect();
  const caps = await ctx.db
    .query("capturedData")
    .withIndex("by_customerId_capturedAt", (q) =>
      q.eq("customerId", customerId),
    )
    .collect();
  const exceptions = await ctx.db
    .query("exceptions")
    .withIndex("by_customerId", (q) => q.eq("customerId", customerId))
    .collect();

  let last = 0;
  for (const c of contacts) {
    const t = Math.max(c.createdAt, c.updatedAt);
    if (t > last) last = t;
  }
  for (const cl of calls) {
    const t = cl.endedAt ?? cl.startedAt ?? cl.createdAt;
    if (t > last) last = t;
  }
  for (const row of caps) {
    if (row.capturedAt > last) last = row.capturedAt;
  }
  for (const ex of exceptions) {
    if (ex.createdAt > last) last = ex.createdAt;
  }

  const openExceptionCount = exceptions.filter((ex) =>
    isOpenExceptionStatus(ex.status),
  ).length;

  await ctx.db.patch(customerId, {
    contactCount: contacts.length,
    callCount: calls.length,
    capturedCount: caps.length,
    openExceptionCount,
    lastActivityAt: last > 0 ? last : undefined,
    updatedAt: Date.now(),
  });
}
