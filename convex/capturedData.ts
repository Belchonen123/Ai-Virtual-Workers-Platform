import { internalMutation, query } from "./_generated/server";
import { v } from "convex/values";

const jsonObject = v.record(v.string(), v.any());

export const listByWorker = query({
  args: {
    workerId: v.id("workers"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { workerId, limit }) => {
    const take = Math.min(limit ?? 80, 300);
    return await ctx.db
      .query("capturedData")
      .withIndex("by_workerId_capturedAt", (q) => q.eq("workerId", workerId))
      .order("desc")
      .take(take);
  },
});

/** @internal Persist Browser Use result (metadata only; large screenshots stay in action output). */
export const insertBrowserUseCapture = internalMutation({
  args: {
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    payload: jsonObject,
    label: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("capturedData", {
      workerId: args.workerId,
      taskId: args.taskId,
      kind: "browser_use_run",
      label: args.label,
      payload: args.payload,
      capturedAt: Date.now(),
    });
  },
});

/** @internal Merge Claude-extracted fields for a finished task (idempotent per task). */
export const upsertStructuredTaskExtract = internalMutation({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    structuredFields: v.record(v.string(), v.string()),
    extractionSummary: v.string(),
    payload: jsonObject,
  },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .collect();
    const existing = rows.find((r) => r.kind === "task_structured_extract");
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        workerId: args.workerId,
        structuredFields: args.structuredFields,
        extractionSummary: args.extractionSummary,
        payload: args.payload,
        capturedAt: now,
        label: "Structured extract",
      });
      return existing._id;
    }
    return await ctx.db.insert("capturedData", {
      workerId: args.workerId,
      taskId: args.taskId,
      kind: "task_structured_extract",
      label: "Structured extract",
      structuredFields: args.structuredFields,
      extractionSummary: args.extractionSummary,
      payload: args.payload,
      capturedAt: now,
    });
  },
});

export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 100, 400);
    return await ctx.db.query("capturedData").order("desc").take(take);
  },
});

/** Captured rows for one task (newest first). */
export const listByTaskId = query({
  args: {
    taskId: v.id("tasks"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { taskId, limit }) => {
    const take = Math.min(limit ?? 200, 500);
    return await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .order("desc")
      .take(take);
  },
});
