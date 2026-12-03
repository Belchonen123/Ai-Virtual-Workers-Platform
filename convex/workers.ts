import { internalMutation, internalQuery } from "./_generated/server";
import { mutation, query } from "./functions";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const jsonObject = v.record(v.string(), v.any());

function startOfUtcDay(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function isInUtcDay(ts: number, dayStart: number): boolean {
  const dayEnd = dayStart + 86400000;
  return ts >= dayStart && ts < dayEnd;
}

/** List workers (most recently created first). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("workers")
      .withIndex("by_createdAt")
      .order("desc")
      .collect();
  },
});

/** Single worker by id; `null` if missing. */
export const get = query({
  args: { id: v.id("workers") },
  handler: async (ctx, { id }) => {
    return await ctx.db.get(id);
  },
});

/** Workers with task counts today and same-day success rate (finished tasks only). */
export const listWithStats = query({
  args: {},
  handler: async (ctx) => {
    const dayStart = startOfUtcDay(Date.now());
    const workerDocs = await ctx.db
      .query("workers")
      .withIndex("by_createdAt")
      .order("desc")
      .collect();

    const out: Array<{
      worker: (typeof workerDocs)[number];
      tasksToday: number;
      successRatePercent: number | null;
    }> = [];

    for (const worker of workerDocs) {
      const tasks = await ctx.db
        .query("tasks")
        .withIndex("by_workerId", (q) => q.eq("workerId", worker._id))
        .collect();

      let tasksToday = 0;
      for (const t of tasks) {
        const t0 = t.startedAt ?? t._creationTime;
        if (isInUtcDay(t0, dayStart)) tasksToday += 1;
      }

      let finishedToday = 0;
      let succeededToday = 0;
      for (const t of tasks) {
        if (
          t.completedAt === undefined ||
          !isInUtcDay(t.completedAt, dayStart)
        ) {
          continue;
        }
        finishedToday += 1;
        const st = t.status.toLowerCase();
        const isFail =
          st === "failed" ||
          st === "error" ||
          st === "cancelled" ||
          st === "canceled" ||
          Boolean(t.errorMessage);
        if (!isFail) succeededToday += 1;
      }

      const successRatePercent =
        finishedToday === 0
          ? null
          : Math.round((succeededToday / finishedToday) * 100);

      out.push({ worker, tasksToday, successRatePercent });
    }

    return out;
  },
});

/** Set Retell voice agent id after provisioning (internal — use `workerVoiceAgent` action). */
export const setRetellAgentId = internalMutation({
  args: {
    workerId: v.id("workers"),
    retellAgentId: v.string(),
  },
  handler: async (ctx, { workerId, retellAgentId }) => {
    const worker = await ctx.db.get(workerId);
    if (!worker) {
      throw new Error("Worker not found");
    }
    await ctx.db.patch(workerId, { retellAgentId });
  },
});

export const setBrowserCompiledSteps = internalMutation({
  args: {
    workerId: v.id("workers"),
    compiledSteps: v.any(),
  },
  handler: async (ctx, { workerId, compiledSteps }) => {
    const w = await ctx.db.get(workerId);
    if (!w) {
      throw new Error("Worker not found");
    }
    const prev = w.browserUseConfig ?? {};
    await ctx.db.patch(workerId, {
      browserUseConfig: {
        ...prev,
        compiledSteps,
        compiledAt: Date.now(),
      },
    });
  },
});

/** Create a worker row (e.g. from dashboard onboarding). */
export const create = mutation({
  args: {
    name: v.string(),
    type: v.string(),
    status: v.string(),
    description: v.string(),
    configuration: jsonObject,
    retellAgentId: v.optional(v.string()),
    browserUseConfig: v.optional(jsonObject),
  },
  handler: async (ctx, args) => {
    const createdAt = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    return await ctx.db.insert("workers", {
      ...args,
      createdAt,
      workspaceId,
    });
  },
});

/** Update browser worker natural-language task brief (Configuration tab). */
export const updateBrowserTaskBrief = mutation({
  args: {
    id: v.id("workers"),
    naturalLanguageTask: v.string(),
  },
  handler: async (ctx, { id, naturalLanguageTask }) => {
    const w = await ctx.db.get(id);
    if (!w) {
      throw new Error("Worker not found");
    }
    const prev = w.browserUseConfig ?? {};
    await ctx.db.patch(id, {
      browserUseConfig: {
        ...prev,
        naturalLanguageTask: naturalLanguageTask.trim(),
      },
    });
  },
});

/** Rename a worker or change what it does. A changed description rebuilds the phone agent on the next call. */
export const update = mutation({
  args: {
    id: v.id("workers"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, { id, name, description }) => {
    const worker = await ctx.db.get(id);
    if (!worker) {
      throw new Error("Worker not found");
    }
    const patch: { name?: string; description?: string; retellAgentId?: undefined } = {};
    const nextName = name?.trim();
    if (nextName && nextName !== worker.name) {
      patch.name = nextName.slice(0, 120);
    }
    const nextDescription = description?.trim();
    if (nextDescription && nextDescription !== worker.description) {
      patch.description = nextDescription.slice(0, 8000);
      if (worker.retellAgentId) {
        patch.retellAgentId = undefined;
      }
    }
    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(id, patch);
    }
  },
});
/** For background jobs only: no workspace check, because they run without a signed-in caller. */
export const getInternal = internalQuery({
  args: { id: v.id("workers") },
  handler: async (ctx, { id }) => await ctx.db.get(id),
});
