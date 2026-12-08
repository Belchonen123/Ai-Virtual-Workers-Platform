import { internalMutation } from "./_generated/server";
import { query } from "./functions";
import { callerWorkspaceId } from "./tenancy";
import { countCall, emptyActivityCounts, renderDailyDigest, summarizeActivity, type ActivityCounts } from "../lib/worker-analytics";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

async function countsFor(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">,
  since: number,
): Promise<ActivityCounts> {
  const counts = emptyActivityCounts();
  const calls = await ctx.db
    .query("callLogs")
    .withIndex("by_createdAt", (q) => q.gte("createdAt", since))
    .take(400);
  for (const call of calls) {
    if (call.workspaceId && call.workspaceId !== workspaceId) continue;
    const rolled = countCall(call.disposition, call.direction);
    if (rolled.placed) counts.callsPlaced += 1;
    if (rolled.connected) counts.callsConnected += 1;
  }
  const bookings = await ctx.db
    .query("calendlyBookings")
    .withIndex("by_workspace_start", (q) => q.eq("workspaceId", workspaceId).gte("startAt", since))
    .take(200);
  for (const booking of bookings) {
    if (booking.createdAt >= since) counts.bookingsCreated += 1;
    if (booking.status === "canceled" && booking.updatedAt >= since) counts.bookingsCanceled += 1;
  }
  const queue = await ctx.db
    .query("followUpCalls")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
    .take(300);
  for (const row of queue) {
    if (row.updatedAt < since) continue;
    if (row.status === "completed") counts.followUpsCompleted += 1;
    if (row.status === "capped") counts.followUpsCapped += 1;
    if (row.lastOutcome === "opted_out" || row.status === "skipped") counts.optedOut += 1;
  }
  const drafts = await ctx.db
    .query("outreachDrafts")
    .withIndex("by_workspace_status", (q) => q.eq("workspaceId", workspaceId).eq("status", "draft"))
    .take(100);
  counts.draftsWaiting = drafts.length;
  return counts;
}

export const summary = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await callerWorkspaceId(ctx);
    const since = Date.now() - 7 * 86_400_000;
    if (!workspaceId) {
      return { since, counts: emptyActivityCounts(), connectRate: null, bookingRate: null, digest: null, activity: [] as { at: number; action: string; entity: string; entityId: string }[] };
    }
    const counts = await countsFor(ctx, workspaceId, since);
    const rolled = summarizeActivity(counts);
    const digests = await ctx.db
      .query("dailyDigests")
      .withIndex("by_workspace_day", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(1);
    const audit = await ctx.db.query("auditLog").withIndex("by_createdAt").order("desc").take(80);
    const activity = audit
      .filter((row) =>
        row.workspaceId === workspaceId &&
        (row.entity === "calendlyBooking" || row.entity === "followUpCall" || row.entity === "outreachDraft" || row.entity === "virtualWorker"),
      )
      .slice(0, 20)
      .map((row) => ({ at: row.createdAt, action: row.action, entity: row.entity, entityId: row.entityId }));
    return {
      since,
      counts: rolled.counts,
      connectRate: rolled.connectRate,
      bookingRate: rolled.bookingRate,
      digest: digests[0]?.body ?? null,
      activity,
    };
  },
});

export const generate = internalMutation({
  args: {},
  handler: async (ctx) => {
    const since = Date.now() - 86_400_000;
    const dayKey = new Date().toISOString().slice(0, 10);
    const workspaces = await ctx.db.query("workspaces").collect();
    for (const workspace of workspaces) {
      const counts = await countsFor(ctx, workspace._id, since);
      const body = renderDailyDigest(dayKey, counts);
      const existing = await ctx.db
        .query("dailyDigests")
        .withIndex("by_workspace_day", (q) => q.eq("workspaceId", workspace._id).eq("dayKey", dayKey))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, { body, stats: counts });
      } else {
        await ctx.db.insert("dailyDigests", {
          workspaceId: workspace._id,
          dayKey,
          body,
          stats: counts,
          createdAt: Date.now(),
        });
      }
    }
    return { workspaces: workspaces.length, dayKey };
  },
});
