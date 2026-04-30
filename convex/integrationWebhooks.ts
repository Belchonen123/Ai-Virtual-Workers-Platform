"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { api, internal } from "./_generated/api";

/**
 * POST JSON to the workspace webhook when tasks finish (success or failure).
 * Scheduled from mutations so HTTP happens outside the transaction.
 */
export const deliverTaskEvent = internalAction({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const url = await ctx.runQuery(internal.settings.getOutboundWebhookUrlInternal, {});
    if (!url) {
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return;
    }

    const task = await ctx.runQuery(api.tasks.get, { id: taskId });
    if (!task) {
      return;
    }

    const worker = await ctx.runQuery(api.workers.get, {
      id: task.workerId,
    });

    const captured = await ctx.runQuery(api.tasks.expansionData, { taskId });

    const event =
      task.status === "failed" || task.errorMessage ? "task.failed" : "task.completed";

    const body = {
      event,
      task: {
        id: taskId,
        workerId: task.workerId,
        workerName: worker?.name ?? null,
        taskType: task.taskType,
        status: task.status,
        triggerSource: task.triggerSource,
        startedAt: task.startedAt ?? null,
        completedAt: task.completedAt ?? null,
        duration: task.duration ?? null,
        cost: task.cost ?? null,
        transcript: task.transcript ?? null,
        errorMessage: task.errorMessage ?? null,
      },
      capturedData: captured.captured.map((c) => ({
        id: c._id,
        kind: c.kind,
        label: c.label ?? null,
        payload: c.payload,
        capturedAt: c.capturedAt,
      })),
      exceptions: captured.exceptions.map((ex) => ({
        id: ex._id,
        severity: ex.severity,
        category: ex.category,
        status: ex.status,
        title: ex.title,
        detail: ex.detail ?? null,
        errorMessage: ex.errorMessage ?? null,
        createdAt: ex.createdAt,
      })),
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        console.warn("Webhook returned", res.status, await res.text());
      }
    } catch (e) {
      console.warn("Webhook delivery failed", e);
    }
  },
});

/**
 * POST JSON when a new exception row is created (automation failure, etc.).
 * Fires in addition to task.completed / task.failed if both occur for the same run.
 */
export const deliverExceptionEvent = internalAction({
  args: { exceptionId: v.id("exceptions") },
  handler: async (ctx, { exceptionId }) => {
    const url = await ctx.runQuery(internal.settings.getOutboundWebhookUrlInternal, {});
    if (!url) {
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return;
    }

    const ex = await ctx.runQuery(api.exceptions.getById, {
      id: exceptionId,
    });
    if (!ex) {
      return;
    }

    const task = ex.taskId ? await ctx.runQuery(api.tasks.get, { id: ex.taskId }) : null;
    const workerId = ex.workerId ?? task?.workerId;
    const worker = workerId
      ? await ctx.runQuery(api.workers.get, { id: workerId })
      : null;

    const body = {
      event: "exception.created",
      exception: {
        id: exceptionId,
        workerId: ex.workerId ?? null,
        taskId: ex.taskId ?? null,
        severity: ex.severity,
        category: ex.category,
        status: ex.status,
        title: ex.title,
        detail: ex.detail ?? null,
        errorMessage: ex.errorMessage ?? null,
        context: ex.context ?? null,
        createdAt: ex.createdAt,
      },
      task: task
        ? {
            id: task._id,
            workerId: task.workerId,
            taskType: task.taskType,
            status: task.status,
            triggerSource: task.triggerSource,
            startedAt: task.startedAt ?? null,
            completedAt: task.completedAt ?? null,
            errorMessage: task.errorMessage ?? null,
          }
        : null,
      workerName: worker?.name ?? null,
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        console.warn("Exception webhook returned", res.status, await res.text());
      }
    } catch (e) {
      console.warn("Exception webhook delivery failed", e);
    }
  },
});
