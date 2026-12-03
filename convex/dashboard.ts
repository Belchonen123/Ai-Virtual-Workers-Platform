import { query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";

function startOfUtcDay(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function isInUtcDay(ts: number, dayStart: number): boolean {
  const dayEnd = dayStart + 86400000;
  return ts >= dayStart && ts < dayEnd;
}

function utcDayLabel(ts: number): string {
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
  const d = new Date(ts);
  return `${wd[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/**
 * Daily task volume (UTC) for the trailing 7 days and status mix for today.
 */
export const chartData = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const todayStart = startOfUtcDay(now);
    const rangeStart = todayStart - 6 * 86400000;
    const tomorrowStart = todayStart + 86400000;

    const volume = [0, 0, 0, 0, 0, 0, 0];
    const statusMap = new Map<string, number>();

    const recent = await ctx.db.query("tasks").order("desc").take(15000);

    for (const t of recent) {
      const started = t.startedAt ?? t._creationTime;
      if (started >= rangeStart && started < tomorrowStart) {
        const idx = Math.floor((started - rangeStart) / 86400000);
        if (idx >= 0 && idx < 7) {
          volume[idx] += 1;
        }
      }
      if (isInUtcDay(started, todayStart)) {
        const s = t.status.trim() || "unknown";
        statusMap.set(s, (statusMap.get(s) ?? 0) + 1);
      }
    }

    const volumeByDay = volume.map((count, i) => ({
      label: utcDayLabel(rangeStart + i * 86400000),
      count,
    }));

    const statusToday = Array.from(statusMap.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    return { volumeByDay, statusToday };
  },
});

/**
 * KPIs for the dashboard home: today's task volume & quality,
 * open exceptions, and operational worker count.
 */
export const summary = query({
  args: {},
  handler: async (ctx) => {
    const dayStart = startOfUtcDay(Date.now());

    const recentTasks = await ctx.db.query("tasks").order("desc").take(5000);

    let tasksToday = 0;
    let completedToday = 0;
    let succeededToday = 0;

    for (const t of recentTasks) {
      const started = t.startedAt ?? t._creationTime;
      if (isInUtcDay(started, dayStart)) {
        tasksToday += 1;
      }
      if (
        t.completedAt !== undefined &&
        isInUtcDay(t.completedAt, dayStart)
      ) {
        completedToday += 1;
        const st = t.status.toLowerCase();
        const isFail =
          st === "failed" ||
          st === "error" ||
          st === "cancelled" ||
          st === "canceled" ||
          Boolean(t.errorMessage);
        if (!isFail) succeededToday += 1;
      }
    }

    const successRateToday =
      completedToday === 0
        ? null
        : Math.round((succeededToday / completedToday) * 100);

    const allExceptions = await ctx.db.query("exceptions").collect();
    let exceptionsNeedingReview = 0;
    for (const e of allExceptions) {
      const s = e.status.toLowerCase();
      if (s !== "resolved" && s !== "dismissed") {
        exceptionsNeedingReview += 1;
      }
    }

    const allWorkers = await ctx.db.query("workers").collect();
    let activeWorkers = 0;
    for (const w of allWorkers) {
      const s = w.status.toLowerCase();
      if (
        s.includes("archiv") ||
        s.includes("disabl") ||
        /\b(fail|failed)\b/.test(s)
      ) {
        continue;
      }
      activeWorkers += 1;
    }

    return {
      tasksToday,
      successRateToday,
      exceptionsNeedingReview,
      activeWorkers,
    };
  },
});

type ActivityTone = "neutral" | "success" | "warning";

function callLogAction(log: Doc<"callLogs">): {
  action: string;
  tone: ActivityTone;
} {
  const disp = log.disposition.toLowerCase().replace(/\s+/g, "_");
  const dir = log.direction === "inbound" ? "inbound" : "outbound";
  if (disp === "completed") {
    if (log.summary && /\bintake\b/i.test(log.summary)) {
      return { action: "completed an intake call", tone: "success" };
    }
    return { action: `completed an ${dir} call`, tone: "success" };
  }
  if (disp === "no_answer") {
    return { action: `had no answer on an ${dir} call`, tone: "neutral" };
  }
  if (disp === "voicemail") {
    return { action: `reached voicemail on an ${dir} call`, tone: "neutral" };
  }
  if (disp === "failed") {
    return { action: `${dir} call failed`, tone: "warning" };
  }
  return {
    action: `logged an ${dir} call (${String(log.disposition ?? "no outcome").replace(/_/g, " ")})`,
    tone: "neutral",
  };
}

function taskCompletedAction(task: Doc<"tasks">): {
  action: string;
  tone: ActivityTone;
} {
  const st = task.status.toLowerCase();
  const isFail =
    st === "failed" ||
    st === "error" ||
    st === "cancelled" ||
    st === "canceled" ||
    Boolean(task.errorMessage);
  if (task.taskType === "browser") {
    if (isFail) {
      return { action: "had a browser run fail", tone: "warning" };
    }
    return { action: "completed a browser run", tone: "success" };
  }
  if (isFail) {
    return { action: "had a voice task fail", tone: "warning" };
  }
  return { action: "completed a voice task", tone: "success" };
}

/**
 * Recent activity from call logs and completed tasks, merged by time.
 * Subscribers (useQuery) receive updates when `tasks` or `callLogs` change.
 */
export const activityFeed = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit: limitArg }) => {
    const limit = Math.min(Math.max(limitArg ?? 24, 1), 48);

    const recentCalls = await ctx.db.query("callLogs").order("desc").take(45);
    const taskIdsWithCall = new Set<string>();
    for (const c of recentCalls) {
      if (c.taskId) {
        taskIdsWithCall.add(c.taskId);
      }
    }

    const recentTasks = await ctx.db.query("tasks").order("desc").take(80);
    const completedTasks = recentTasks.filter((t) => t.completedAt !== undefined);

    const workerNames = new Map<Id<"workers">, string>();
    const workerName = async (id: Id<"workers"> | undefined) => {
      if (!id) {
        return "A worker";
      }
      const hit = workerNames.get(id);
      if (hit !== undefined) {
        return hit;
      }
      const w = await ctx.db.get(id);
      const n = w?.name ?? "Unknown worker";
      workerNames.set(id, n);
      return n;
    };

    type Row = {
      key: string;
      at: number;
      workerId: Id<"workers"> | null;
      workerName: string;
      action: string;
      tone: ActivityTone;
    };

    const rows: Row[] = [];

    for (const log of recentCalls) {
      const at = log.endedAt ?? log.startedAt ?? log.createdAt;
      const wid = log.workerId ?? null;
      const name = await workerName(wid ?? undefined);
      const { action, tone } = callLogAction(log);
      rows.push({
        key: `call:${log._id}`,
        at,
        workerId: wid,
        workerName: name,
        action,
        tone,
      });
    }

    for (const task of completedTasks) {
      if (task.taskType === "voice" && taskIdsWithCall.has(task._id)) {
        continue;
      }
      const at = task.completedAt!;
      const { action, tone } = taskCompletedAction(task);
      rows.push({
        key: `task:${task._id}`,
        at,
        workerId: task.workerId,
        workerName: await workerName(task.workerId),
        action,
        tone,
      });
    }

    rows.sort((a, b) => b.at - a.at || b.key.localeCompare(a.key));
    const sliced = rows.slice(0, limit);

    return sliced.map(({ key, at, workerId, workerName: wn, action, tone }) => ({
      key,
      at,
      workerId,
      workerName: wn,
      action,
      tone,
    }));
  },
});

function utcDayKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function utcDayLabelLong(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function effectiveCallTime(log: Doc<"callLogs">): number {
  return log.endedAt ?? log.startedAt ?? log.createdAt;
}

function normalizeDisposition(d: string): string {
  const t = d.trim().toLowerCase().replace(/\s+/g, "_");
  return t.length ? t : "unknown";
}

function isCompletedDisposition(norm: string): boolean {
  return norm !== "failed" && norm !== "registered";
}

function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1),
  );
  return sortedAsc[idx];
}

/**
 * Voice analytics for a time window [from, to] inclusive (ms UTC).
 * Call inclusion uses endedAt ?? startedAt ?? createdAt on each call log row.
 */
export const callMetrics = query({
  args: {
    from: v.number(),
    to: v.number(),
  },
  handler: async (ctx, args) => {
    const from = Math.min(args.from, args.to);
    const to = Math.max(args.from, args.to);

    const padMs = 2 * 86400000;
    const batch = await ctx.db
      .query("callLogs")
      .withIndex("by_createdAt", (q) =>
        q.gte("createdAt", from - padMs).lte("createdAt", to + padMs),
      )
      .take(25_000);

    const inWindow: Doc<"callLogs">[] = [];
    for (const log of batch) {
      const t = effectiveCallTime(log);
      if (t >= from && t <= to) {
        inWindow.push(log);
      }
    }

    const totalCalls = inWindow.length;
    let completedCalls = 0;
    let bookedCount = 0;
    const dispositionBreakdown: Record<string, number> = {};
    const durations: number[] = [];

    const dayMap = new Map<
      string,
      { dayStart: number; total: number; booked: number; byDisp: Map<string, number> }
    >();

    const workerMap = new Map<
      Id<"workers"> | "__none__",
      { total: number; booked: number; completed: number }
    >();

    for (const log of inWindow) {
      const norm = normalizeDisposition(log.disposition);
      dispositionBreakdown[norm] = (dispositionBreakdown[norm] ?? 0) + 1;

      if (isCompletedDisposition(norm)) {
        completedCalls += 1;
      }
      if (norm === "booked") {
        bookedCount += 1;
      }

      const dMs = log.durationMs;
      if (typeof dMs === "number" && dMs > 0) {
        durations.push(dMs);
      }

      const dayStart = startOfUtcDay(effectiveCallTime(log));
      const dateKey = utcDayKey(dayStart);
      let dm = dayMap.get(dateKey);
      if (!dm) {
        dm = { dayStart, total: 0, booked: 0, byDisp: new Map() };
        dayMap.set(dateKey, dm);
      }
      dm.total += 1;
      if (norm === "booked") {
        dm.booked += 1;
      }
      dm.byDisp.set(norm, (dm.byDisp.get(norm) ?? 0) + 1);

      const wkey = log.workerId ?? "__none__";
      let wm = workerMap.get(wkey);
      if (!wm) {
        wm = { total: 0, booked: 0, completed: 0 };
        workerMap.set(wkey, wm);
      }
      wm.total += 1;
      if (norm === "booked") {
        wm.booked += 1;
      }
      if (isCompletedDisposition(norm)) {
        wm.completed += 1;
      }
    }

    durations.sort((a, b) => a - b);
    const avgTalkTimeMs =
      durations.length === 0
        ? 0
        : Math.round(durations.reduce((s, x) => s + x, 0) / durations.length);
    const p50TalkTimeMs = percentile(durations, 50);
    const p95TalkTimeMs = percentile(durations, 95);

    const bookingRate =
      completedCalls === 0 ? 0 : bookedCount / completedCalls;

    const byDay = [...dayMap.entries()]
      .sort((a, b) => a[1].dayStart - b[1].dayStart)
      .map(([date, dm]) => {
        const row: Record<string, string | number> = {
          date,
          label: utcDayLabelLong(dm.dayStart),
          total: dm.total,
          booked: dm.booked,
        };
        for (const [disp, c] of dm.byDisp) {
          row[disp] = c;
        }
        return row as {
          date: string;
          label: string;
          total: number;
          booked: number;
          [k: string]: string | number;
        };
      });

    const workerIds = [...workerMap.keys()].filter(
      (k): k is Id<"workers"> => k !== "__none__",
    );
    const workerNamesLookup = new Map<Id<"workers">, string>();
    for (const wid of workerIds) {
      const w = await ctx.db.get(wid);
      workerNamesLookup.set(wid, w?.name ?? "Unknown worker");
    }

    const byWorker = [...workerMap.entries()]
      .map(([wid, stats]) => {
        const wRate =
          stats.completed === 0 ? 0 : stats.booked / stats.completed;
        return {
          workerId: wid === "__none__" ? "" : wid,
          workerName:
            wid === "__none__"
              ? "Unassigned"
              : (workerNamesLookup.get(wid as Id<"workers">) ??
                "Unknown worker"),
          total: stats.total,
          booked: stats.booked,
          bookingRate: wRate,
        };
      })
      .filter((r) => r.total > 0)
      .sort((a, b) => b.booked - a.booked || b.total - a.total);

    return {
      totalCalls,
      completedCalls,
      avgTalkTimeMs,
      p50TalkTimeMs,
      p95TalkTimeMs,
      dispositionBreakdown,
      bookingRate,
      byDay,
      byWorker,
    };
  },
});

function previewPayload(payload: unknown): string {
  try {
    const s = JSON.stringify(payload);
    if (s.length <= 140) return s;
    return `${s.slice(0, 137)}…`;
  } catch {
    return "";
  }
}

/** Latest captured rows across all workers (by `capturedAt`). */
export const recentCapturedData = query({
  args: {},
  handler: async (ctx) => {
    const batch = await ctx.db.query("capturedData").order("desc").take(60);
    const sorted = [...batch].sort((a, b) => b.capturedAt - a.capturedAt);
    const top = sorted.slice(0, 5);

    const workerNames = new Map<Id<"workers">, string>();
    const resolveName = async (id: Id<"workers"> | undefined) => {
      if (!id) {
        return "Unknown worker";
      }
      const hit = workerNames.get(id);
      if (hit !== undefined) {
        return hit;
      }
      const w = await ctx.db.get(id);
      const n = w?.name ?? "Unknown worker";
      workerNames.set(id, n);
      return n;
    };

    return await Promise.all(
      top.map(async (row) => ({
        id: row._id,
        kind: row.kind,
        label: row.label ?? null,
        capturedAt: row.capturedAt,
        workerId: row.workerId ?? null,
        taskId: row.taskId ?? null,
        workerName: await resolveName(row.workerId),
        payloadPreview: previewPayload(row.payload),
      })),
    );
  },
});
