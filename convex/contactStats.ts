import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/** Increment interaction stats when a row is linked to this contact (call log or capturedData). */
export async function incrementContactInteraction(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
  atMs: number,
): Promise<void> {
  const c = await ctx.db.get(contactId);
  if (!c) {
    return;
  }
  const n = (c.interactionCount ?? 0) + 1;
  const last = Math.max(c.lastCallAt ?? 0, atMs);
  await ctx.db.patch(contactId, {
    interactionCount: n,
    lastCallAt: last > 0 ? last : undefined,
    updatedAt: Date.now(),
  });
}

/** Full recompute from callLogs + capturedData (merge/backfill). */
export async function recomputeContactStats(
  ctx: MutationCtx,
  contactId: Id<"contacts">,
): Promise<void> {
  const logs = await ctx.db
    .query("callLogs")
    .withIndex("by_contactId_startedAt", (q) => q.eq("contactId", contactId))
    .collect();
  const caps = await ctx.db
    .query("capturedData")
    .withIndex("by_contactId_capturedAt", (q) => q.eq("contactId", contactId))
    .collect();

  let count = 0;
  let last = 0;
  for (const l of logs) {
    count += 1;
    const ts = l.endedAt ?? l.startedAt ?? l.createdAt;
    if (ts > last) last = ts;
  }
  for (const r of caps) {
    count += 1;
    if (r.capturedAt > last) last = r.capturedAt;
  }

  await ctx.db.patch(contactId, {
    interactionCount: count,
    lastCallAt: last > 0 ? last : undefined,
    updatedAt: Date.now(),
  });
}
