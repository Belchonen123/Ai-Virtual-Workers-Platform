import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const DEFAULT_SLUG = "default";
const SEVEN_DAYS_MS = 7 * 86_400_000;
const THIRTY_DAYS_MS = 30 * 86_400_000;

function parseWorkflowStepRows(
  raw: unknown[],
): { id: string; kind: string }[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: { id: string; kind: string }[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const o = item as Record<string, unknown>;
    const id = o.id;
    const kind = o.kind;
    if (typeof id === "string" && typeof kind === "string") {
      out.push({ id, kind });
    }
  }
  return out;
}

/** Furthest step index (0-based) this run has entered, from history + current step. */
function runMaxStepIndexReached(
  run: Doc<"workflowRuns">,
  idToIndex: Map<string, number>,
): number {
  let max = -1;
  for (const raw of run.stepHistory) {
    if (!raw || typeof raw !== "object") {
      continue;
    }
    const stepId = (raw as Record<string, unknown>).stepId;
    if (typeof stepId !== "string") {
      continue;
    }
    const ix = idToIndex.get(stepId);
    if (ix !== undefined && ix > max) {
      max = ix;
    }
  }
  if (run.currentStepId) {
    const ix = idToIndex.get(run.currentStepId);
    if (ix !== undefined && ix > max) {
      max = ix;
    }
  }
  return max;
}

function aggregateRunStats(
  runs: Doc<"workflowRuns">[],
  now: number,
): Map<Id<"workflows">, { lastTriggeredAt: number; runsLast7d: number }> {
  const map = new Map<
    Id<"workflows">,
    { lastTriggeredAt: number; runsLast7d: number }
  >();
  const cutoff = now - SEVEN_DAYS_MS;
  for (const r of runs) {
    const cur = map.get(r.workflowId) ?? {
      lastTriggeredAt: 0,
      runsLast7d: 0,
    };
    cur.lastTriggeredAt = Math.max(cur.lastTriggeredAt, r.startedAt);
    if (r.startedAt >= cutoff) {
      cur.runsLast7d += 1;
    }
    map.set(r.workflowId, cur);
  }
  return map;
}

/** All workflows for the default workspace with run stats (last trigger, 7d count). */
export const listWithStats = query({
  args: {},
  handler: async (ctx) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_SLUG))
      .unique();
    if (!ws) {
      return [];
    }
    const now = Date.now();
    const workflows = await ctx.db
      .query("workflows")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", ws._id))
      .collect();

    const runs = await ctx.db
      .query("workflowRuns")
      .withIndex("by_workspaceId_status", (q) =>
        q.eq("workspaceId", ws._id),
      )
      .collect();

    const stats = aggregateRunStats(runs, now);
    workflows.sort((a, b) => b.updatedAt - a.updatedAt);

    return workflows.map((w) => {
      const s = stats.get(w._id);
      return {
        ...w,
        lastTriggeredAt:
          s && s.lastTriggeredAt > 0 ? s.lastTriggeredAt : null,
        runsLast7d: s?.runsLast7d ?? 0,
      };
    });
  },
});

export const get = query({
  args: { workflowId: v.id("workflows") },
  handler: async (ctx, { workflowId }) => {
    return await ctx.db.get(workflowId);
  },
});

/**
 * Per-workflow analytics: run volumes, success rate, completion time, step funnel, recent failures.
 */
export const analytics = query({
  args: { workflowId: v.id("workflows") },
  handler: async (ctx, { workflowId }) => {
    const wf = await ctx.db.get(workflowId);
    if (!wf) {
      return null;
    }

    const now = Date.now();
    const runs = await ctx.db
      .query("workflowRuns")
      .withIndex("by_workflowId", (q) => q.eq("workflowId", workflowId))
      .collect();

    const cutoff7 = now - SEVEN_DAYS_MS;
    const cutoff30 = now - THIRTY_DAYS_MS;

    let totalLast7d = 0;
    let totalLast30d = 0;
    let completed = 0;
    let failed = 0;
    let canceled = 0;
    let completedDurationSum = 0;
    let completedDurationCount = 0;

    for (const r of runs) {
      if (r.startedAt >= cutoff7) {
        totalLast7d += 1;
      }
      if (r.startedAt >= cutoff30) {
        totalLast30d += 1;
      }
      const st = String(r.status ?? "").toLowerCase();
      if (st === "completed") {
        completed += 1;
        if (
          r.completedAt != null &&
          r.completedAt >= r.startedAt
        ) {
          completedDurationSum += r.completedAt - r.startedAt;
          completedDurationCount += 1;
        }
      } else if (st === "failed") {
        failed += 1;
      } else if (st === "canceled") {
        canceled += 1;
      }
    }

    const terminal = completed + failed + canceled;
    const successRate = terminal > 0 ? completed / terminal : null;

    const avgCompleteMs =
      completedDurationCount > 0
        ? Math.round(completedDurationSum / completedDurationCount)
        : null;

    const stepRows = parseWorkflowStepRows(wf.steps as unknown[]);
    const idToIndex = new Map<string, number>();
    stepRows.forEach((s, i) => idToIndex.set(s.id, i));

    const funnelBase = runs.length;
    const funnelSteps = stepRows.map((s, index) => {
      let reached = 0;
      for (const r of runs) {
        if (runMaxStepIndexReached(r, idToIndex) >= index) {
          reached += 1;
        }
      }
      return {
        stepIndex: index + 1,
        label: `${s.kind}`,
        reachedCount: reached,
      };
    });

    const recentFailed = runs
      .filter((r) => String(r.status ?? "").toLowerCase() === "failed")
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 15)
      .map((r) => ({
        _id: r._id,
        startedAt: r.startedAt,
        error: r.error ?? "Failed",
      }));

    return {
      workflowId,
      totalLifetime: runs.length,
      totalLast30d,
      totalLast7d,
      successRate,
      avgCompleteMs,
      funnelBase,
      funnelSteps,
      terminalCompleted: completed,
      terminalFailed: failed,
      terminalCanceled: canceled,
      recentFailed,
    };
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    enabled: v.boolean(),
    trigger: v.record(v.string(), v.any()),
    steps: v.array(v.record(v.string(), v.any())),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const now = Date.now();
    const name = args.name.trim() || "Untitled workflow";
    return await ctx.db.insert("workflows", {
      workspaceId,
      name,
      description: args.description?.trim() || undefined,
      enabled: args.enabled,
      trigger: args.trigger,
      steps: args.steps,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    workflowId: v.id("workflows"),
    name: v.string(),
    description: v.optional(v.string()),
    enabled: v.boolean(),
    trigger: v.record(v.string(), v.any()),
    steps: v.array(v.record(v.string(), v.any())),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.workflowId);
    if (!row) {
      throw new Error("Workflow not found");
    }
    const now = Date.now();
    await ctx.db.patch(args.workflowId, {
      name: args.name.trim() || "Untitled workflow",
      description: args.description?.trim() || undefined,
      enabled: args.enabled,
      trigger: args.trigger,
      steps: args.steps,
      updatedAt: now,
    });
  },
});

export const setEnabled = mutation({
  args: {
    workflowId: v.id("workflows"),
    enabled: v.boolean(),
  },
  handler: async (ctx, { workflowId, enabled }) => {
    const row = await ctx.db.get(workflowId);
    if (!row) {
      throw new Error("Workflow not found");
    }
    await ctx.db.patch(workflowId, {
      enabled,
      updatedAt: Date.now(),
    });
  },
});
