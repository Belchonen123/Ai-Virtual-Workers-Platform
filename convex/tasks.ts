import { internalMutation, internalQuery } from "./_generated/server";
import { mutation, query } from "./functions";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const taskTypeValidator = v.union(v.literal("voice"), v.literal("browser"));

/** Single task by id. */
export const get = query({
  args: { id: v.id("tasks") },
  handler: async (ctx, { id }) => {
    return await ctx.db.get(id);
  },
});

/** Tasks for one worker, newest by startedAt when present (desc). */
export const listByWorker = query({
  args: { workerId: v.id("workers") },
  handler: async (ctx, { workerId }) => {
    return await ctx.db
      .query("tasks")
      .withIndex("by_workerId_startedAt", (q) => q.eq("workerId", workerId))
      .order("desc")
      .collect();
  },
});

/** Recent tasks across all workers (for dashboard). */
export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 50, 200);
    return await ctx.db.query("tasks").order("desc").take(take);
  },
});

/** Tasks with resolved worker name for dashboard tables (optional filters). */
export const listWithWorkers = query({
  args: {
    limit: v.optional(v.number()),
    workerId: v.optional(v.id("workers")),
    /** Case-insensitive substring match on `status`. */
    statusContains: v.optional(v.string()),
    /** Inclusive start of range (ms) on effective start time. */
    dateFrom: v.optional(v.number()),
    /** Inclusive end of range (ms) on effective start time. */
    dateTo: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const maxResults = Math.min(args.limit ?? 200, 400);
    const poolSize = Math.min(maxResults * 10, 2500);

    let tasks =
      args.workerId !== undefined
        ? await ctx.db
            .query("tasks")
            .withIndex("by_workerId", (q) => q.eq("workerId", args.workerId!))
            .order("desc")
            .take(poolSize)
        : await ctx.db.query("tasks").order("desc").take(poolSize);

    let dateFrom = args.dateFrom;
    let dateTo = args.dateTo;
    if (
      dateFrom !== undefined &&
      dateTo !== undefined &&
      dateFrom > dateTo
    ) {
      const swap = dateFrom;
      dateFrom = dateTo;
      dateTo = swap;
    }

    const statusNeedle = args.statusContains?.trim().toLowerCase();

    const filtered = tasks.filter((t) => {
      if (statusNeedle && !t.status.toLowerCase().includes(statusNeedle)) {
        return false;
      }
      const started = t.startedAt ?? t._creationTime;
      if (dateFrom !== undefined && started < dateFrom) {
        return false;
      }
      if (dateTo !== undefined && started > dateTo) {
        return false;
      }
      return true;
    });

    const slice = filtered.slice(0, maxResults);

    return await Promise.all(
      slice.map(async (task) => {
        const worker = await ctx.db.get(task.workerId);
        return {
          ...task,
          workerName: worker?.name ?? "Unknown worker",
        };
      }),
    );
  },
});

/** Captured rows + exceptions for expandable task row UI. */
export const expansionData = query({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const captured = await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .collect();

    const exceptions = await ctx.db
      .query("exceptions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .collect();

    return { captured, exceptions };
  },
});

/**
 * Re-run Claude structured extraction for a task (e.g. after a parse/API/skip failure).
 * Schedules `internal.taskStructuredExtract.runForTask`.
 */
export const triggerStructuredExtraction = mutation({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
      taskId,
    });
  },
});

/** @internal Voice task in "queued" state before Retell accepts the outbound call. */
export const insertQueuedVoiceTask = internalMutation({
  args: {
    workerId: v.id("workers"),
    triggerSource: v.string(),
  },
  handler: async (ctx, { workerId, triggerSource }) => {
    const worker = await ctx.db.get(workerId);
    if (!worker) {
      throw new Error("Worker not found");
    }
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, worker);
    return await ctx.db.insert("tasks", {
      workerId,
      taskType: "voice",
      status: "queued",
      triggerSource,
      workspaceId,
    });
  },
});

/** @internal If Retell rejects the call request, mark the task failed so it does not stay orphaned as queued. */
export const markVoiceTaskDispatchFailed = internalMutation({
  args: {
    taskId: v.id("tasks"),
    errorMessage: v.string(),
  },
  handler: async (ctx, { taskId, errorMessage }) => {
    const task = await ctx.db.get(taskId);
    if (!task) {
      return;
    }
    await ctx.db.patch(taskId, {
      status: "failed",
      errorMessage,
      completedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
      taskId,
    });
    await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
      taskId,
    });
  },
});

/** @internal Browser automation task (Browser Use) — created in `in_progress`. */
export const insertBrowserRunTask = internalMutation({
  args: {
    workerId: v.id("workers"),
    triggerSource: v.string(),
  },
  handler: async (ctx, { workerId, triggerSource }) => {
    const worker = await ctx.db.get(workerId);
    if (!worker) {
      throw new Error("Worker not found");
    }
    const now = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, worker);
    return await ctx.db.insert("tasks", {
      workerId,
      taskType: "browser",
      status: "in_progress",
      triggerSource,
      startedAt: now,
      workspaceId,
    });
  },
});

/** @internal Finalize browser task after Browser Use returns. */
export const finishBrowserRunTask = internalMutation({
  args: {
    taskId: v.id("tasks"),
    status: v.string(),
    errorMessage: v.optional(v.string()),
    transcript: v.optional(v.string()),
  },
  handler: async (ctx, { taskId, status, errorMessage, transcript }) => {
    const task = await ctx.db.get(taskId);
    if (!task) {
      return;
    }
    const now = Date.now();
    await ctx.db.patch(taskId, {
      status,
      completedAt: now,
      duration:
        task.startedAt !== undefined ? now - task.startedAt : undefined,
      errorMessage,
      transcript,
    });
    if (status === "completed" || status === "failed") {
      await ctx.db.patch(task.workerId, { lastRun: now });
      await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
        taskId,
      });
    }
  },
});

export const create = mutation({
  args: {
    workerId: v.id("workers"),
    taskType: taskTypeValidator,
    status: v.string(),
    triggerSource: v.string(),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    duration: v.optional(v.number()),
    cost: v.optional(v.number()),
    transcript: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const worker = await ctx.db.get(args.workerId);
    if (!worker) {
      throw new Error("Worker not found");
    }
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, worker);
    return await ctx.db.insert("tasks", { ...args, workspaceId });
  },
});

/** Minimal task rows for dashboard toast notifications (live subscription). */
export const watchListForToasts = query({
  args: {},
  handler: async (ctx) => {
    const tasks = await ctx.db.query("tasks").order("desc").take(50);
    return await Promise.all(
      tasks.map(async (t) => {
        const worker = await ctx.db.get(t.workerId);
        return {
          _id: t._id,
          status: t.status,
          taskType: t.taskType,
          startedAt: t.startedAt,
          completedAt: t.completedAt,
          errorMessage: t.errorMessage,
          workerName: worker?.name ?? "Unknown worker",
        };
      }),
    );
  },
});
/** For background jobs only: no workspace check, because they run without a signed-in caller. */
export const getInternal = internalQuery({
  args: { id: v.id("tasks") },
  handler: async (ctx, { id }) => await ctx.db.get(id),
});

/** For background jobs only: no workspace check, because they run without a signed-in caller. */
export const expansionDataInternal = internalQuery({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const captured = await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .collect();
    const exceptions = await ctx.db
      .query("exceptions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .collect();
    return { captured, exceptions };
  },
});
