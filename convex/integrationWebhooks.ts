"use node";

import { createHmac, randomUUID } from "crypto";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";

function signBody(secretHex: string, bodyJson: string): string {
  return createHmac("sha256", Buffer.from(secretHex, "hex"))
    .update(bodyJson, "utf8")
    .digest("hex");
}

export const attemptWebhookDelivery = internalAction({
  args: { deliveryId: v.id("webhookDeliveries") },
  handler: async (ctx, { deliveryId }) => {
    const delivery = await ctx.runQuery(internal.webhookDeliveries.getDeliveryForAttempt, {
      deliveryId,
    });
    if (!delivery) {
      return;
    }
    if (delivery.succeededAt) {
      return;
    }
    if (delivery.abandonedAt) {
      return;
    }
    const now = Date.now();
    if (delivery.nextAttemptAt != null && delivery.nextAttemptAt > now) {
      return;
    }

    const secret = await ctx.runQuery(internal.settings.getOutboundWebhookSecretInternal, {});
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "X-Webhook-Event": delivery.event,
      "X-Webhook-Delivery": randomUUID(),
      "X-Webhook-Timestamp": String(now),
    };
    if (secret) {
      headers["X-Webhook-Signature"] = `sha256=${signBody(secret, delivery.bodyJson)}`;
    }

    try {
      const res = await fetch(delivery.url, {
        method: "POST",
        headers,
        body: delivery.bodyJson,
      });
      const text = await res.text();
      if (res.ok) {
        await ctx.runMutation(internal.webhookDeliveries.applyWebhookAttemptResult, {
          deliveryId,
          ok: true,
          statusCode: res.status,
        });
      } else {
        await ctx.runMutation(internal.webhookDeliveries.applyWebhookAttemptResult, {
          deliveryId,
          ok: false,
          statusCode: res.status,
          errorMessage: text.slice(0, 2048) || `HTTP ${res.status}`,
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await ctx.runMutation(internal.webhookDeliveries.applyWebhookAttemptResult, {
        deliveryId,
        ok: false,
        errorMessage: msg.slice(0, 2048),
      });
    }
  },
});

export const processWebhookRetries = internalAction({
  args: {},
  handler: async (ctx) => {
    const due = await ctx.runQuery(internal.webhookDeliveries.listDueRetries, { limit: 50 });
    for (const row of due) {
      await ctx.runAction(internal.integrationWebhooks.attemptWebhookDelivery, {
        deliveryId: row._id,
      });
    }
  },
});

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
      capturedData: captured.captured.map((c: Doc<"capturedData">) => ({
        id: c._id,
        kind: c.kind,
        label: c.label ?? null,
        payload: c.payload,
        capturedAt: c.capturedAt,
      })),
      exceptions: captured.exceptions.map((ex: Doc<"exceptions">) => ({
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

    await ctx.runMutation(internal.settings.ensureOutboundWebhookSecretInternal, {});
    const deliveryId = await ctx.runMutation(internal.webhookDeliveries.createDeliveryInternal, {
      url: parsed.href,
      event,
      bodyJson: JSON.stringify(body),
    });
    await ctx.scheduler.runAfter(0, internal.integrationWebhooks.attemptWebhookDelivery, {
      deliveryId,
    });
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

    await ctx.runMutation(internal.settings.ensureOutboundWebhookSecretInternal, {});
    const deliveryId = await ctx.runMutation(internal.webhookDeliveries.createDeliveryInternal, {
      url: parsed.href,
      event: "exception.created",
      bodyJson: JSON.stringify(body),
    });
    await ctx.scheduler.runAfter(0, internal.integrationWebhooks.attemptWebhookDelivery, {
      deliveryId,
    });
  },
});
