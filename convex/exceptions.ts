import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

export const getById = query({
  args: { id: v.id("exceptions") },
  handler: async (ctx, { id }) => {
    return await ctx.db.get(id);
  },
});

/**
 * Exceptions linked to a task, with worker name and task start time for the table.
 */
export const listWithTasks = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("exceptions").collect();
    const withTask = all.filter(
      (e): e is typeof e & { taskId: Id<"tasks"> } =>
        e.taskId !== undefined,
    );

    const rows = await Promise.all(
      withTask.map(async (ex) => {
        const task = await ctx.db.get(ex.taskId);
        const workerId = ex.workerId ?? task?.workerId;
        let workerName = "—";
        if (workerId) {
          const w = await ctx.db.get(workerId);
          workerName = w?.name ?? "Unknown worker";
        }
        const startedAt = task
          ? (task.startedAt ?? task._creationTime)
          : ex.createdAt;

        return {
          _id: ex._id,
          taskId: ex.taskId,
          workerId: workerId ?? null,
          workerName,
          issueType: ex.category,
          severity: ex.severity,
          startedAt,
          status: ex.status,
          title: ex.title,
        };
      }),
    );

    rows.sort((a, b) => b.startedAt - a.startedAt);
    return rows;
  },
});

export const detail = query({
  args: { exceptionId: v.id("exceptions") },
  handler: async (ctx, { exceptionId }) => {
    const ex = await ctx.db.get(exceptionId);
    if (!ex) {
      return null;
    }

    const task = ex.taskId ? await ctx.db.get(ex.taskId) : null;
    const workerId = ex.workerId ?? task?.workerId ?? null;
    let workerName = "—";
    if (workerId) {
      const w = await ctx.db.get(workerId);
      workerName = w?.name ?? "Unknown worker";
    }

    return {
      exception: {
        _id: ex._id,
        taskId: ex.taskId ?? null,
        workerId,
        workerName,
        category: ex.category,
        severity: ex.severity,
        status: ex.status,
        title: ex.title,
        detail: ex.detail ?? null,
        errorMessage: ex.errorMessage ?? null,
        context: ex.context ?? null,
        createdAt: ex.createdAt,
        resolvedAt: ex.resolvedAt ?? null,
        resolvedBy: ex.resolvedBy ?? null,
        resolutionNotes: ex.resolutionNotes ?? null,
      },
      task: task
        ? {
            _id: task._id,
            taskType: task.taskType,
            status: task.status,
            transcript: task.transcript ?? null,
            startedAt: task.startedAt ?? null,
            completedAt: task.completedAt ?? null,
          }
        : null,
    };
  },
});

export const resolve = mutation({
  args: {
    exceptionId: v.id("exceptions"),
    resolutionNotes: v.optional(v.string()),
  },
  handler: async (ctx, { exceptionId, resolutionNotes }) => {
    const ex = await ctx.db.get(exceptionId);
    if (!ex) {
      throw new Error("Exception not found");
    }
    const s = ex.status.toLowerCase().trim();
    if (s === "resolved" || s === "dismissed") {
      return;
    }
    if (resolutionNotes !== undefined) {
      await ctx.db.patch(exceptionId, {
        status: "resolved",
        resolvedAt: Date.now(),
        resolvedBy: "dashboard",
        resolutionNotes,
      });
      return;
    }
    await ctx.db.patch(exceptionId, {
      status: "resolved",
      resolvedAt: Date.now(),
      resolvedBy: "dashboard",
    });
  },
});

export const saveResolutionNotes = mutation({
  args: {
    exceptionId: v.id("exceptions"),
    notes: v.string(),
  },
  handler: async (ctx, { exceptionId, notes }) => {
    const ex = await ctx.db.get(exceptionId);
    if (!ex) {
      throw new Error("Exception not found");
    }
    await ctx.db.patch(exceptionId, { resolutionNotes: notes });
  },
});

/** Recent exceptions for dashboard toast notifications. */
export const watchListForToasts = query({
  args: {},
  handler: async (ctx) => {
    const items = await ctx.db.query("exceptions").order("desc").take(25);
    return items.map((e) => ({
      _id: e._id,
      title: e.title,
      severity: e.severity,
      category: e.category,
      taskId: e.taskId,
    }));
  },
});
