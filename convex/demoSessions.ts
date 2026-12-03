import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

export const create = mutation({
  args: {
    kind: v.union(v.literal("template"), v.literal("custom")),
    templateId: v.optional(v.string()),
    visitorPhone: v.optional(v.string()),
    scenarioText: v.optional(v.string()),
    status: v.string(),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    return await ctx.db.insert("demoSessions", {
      kind: args.kind,
      templateId: args.templateId,
      visitorPhone: args.visitorPhone,
      scenarioText: args.scenarioText,
      status: args.status,
      createdAt: Date.now(),
      workspaceId,
    });
  },
});

export const linkWorkerAndTask = mutation({
  args: {
    sessionId: v.id("demoSessions"),
    workerId: v.id("workers"),
    taskId: v.optional(v.id("tasks")),
    retellCallId: v.optional(v.string()),
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const patch: Record<string, unknown> = {
      workerId: args.workerId,
    };
    if (args.taskId !== undefined) {
      patch.taskId = args.taskId;
    }
    if (args.retellCallId !== undefined) {
      patch.retellCallId = args.retellCallId;
    }
    if (args.status !== undefined) {
      patch.status = args.status;
    }
    await ctx.db.patch(args.sessionId, patch);
  },
});

export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 100, 500);
    const rows = await ctx.db
      .query("demoSessions")
      .withIndex("by_createdAt")
      .order("desc")
      .take(take);
    return await Promise.all(
      rows.map(async (r) => {
        let workerName: string | null = null;
        if (r.workerId) {
          const w = await ctx.db.get(r.workerId);
          workerName = w?.name ?? null;
        }
        return { ...r, workerName };
      }),
    );
  },
});

function payloadPreview(payload: unknown, maxLen: number): string {
  try {
    const s = JSON.stringify(payload, null, 0);
    if (s.length <= maxLen) return s;
    return `${s.slice(0, maxLen)}…`;
  } catch {
    return "[payload]";
  }
}

/** Demo sessions + task + captures for the admin / prospect activity view. */
export const listRecentForAdmin = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 80, 200);
    const rows = await ctx.db
      .query("demoSessions")
      .withIndex("by_createdAt")
      .order("desc")
      .take(take);

    return await Promise.all(
      rows.map(async (r) => {
        let workerName: string | null = null;
        if (r.workerId) {
          const w = await ctx.db.get(r.workerId);
          workerName = w?.name ?? null;
        }

        let task: {
          _id: string;
          status: string;
          taskType: string;
          triggerSource: string;
          transcriptExcerpt: string | null;
        } | null = null;
        let captured: Array<{
          kind: string;
          label: string | null;
          extractionSummary: string | null;
          payloadPreview: string;
          capturedAt: number;
        }> = [];
        let exceptions: Array<{
          title: string;
          severity: string;
          status: string;
        }> = [];

        if (r.taskId) {
          const t = await ctx.db.get(r.taskId);
          if (t) {
            const tr = t.transcript?.trim();
            task = {
              _id: t._id,
              status: t.status,
              taskType: t.taskType,
              triggerSource: t.triggerSource,
              transcriptExcerpt:
                tr && tr.length > 0
                  ? tr.length > 400
                    ? `${tr.slice(0, 400)}…`
                    : tr
                  : null,
            };
          }

          const capRows = await ctx.db
            .query("capturedData")
            .withIndex("by_taskId", (q) => q.eq("taskId", r.taskId!))
            .collect();

          capRows.sort((a, b) => b.capturedAt - a.capturedAt);

          captured = capRows.map((c) => ({
            kind: c.kind,
            label: c.label ?? null,
            extractionSummary: c.extractionSummary ?? null,
            payloadPreview: payloadPreview(c.payload, 500),
            capturedAt: c.capturedAt,
          }));

          const exRows = await ctx.db
            .query("exceptions")
            .withIndex("by_taskId", (q) => q.eq("taskId", r.taskId!))
            .collect();

          exRows.sort((a, b) => b.createdAt - a.createdAt);

          exceptions = exRows.map((e) => ({
            title: e.title,
            severity: e.severity,
            status: e.status,
          }));
        }

        return {
          ...r,
          workerName,
          task,
          captured,
          exceptions,
        };
      }),
    );
  },
});

export const get = query({
  args: { sessionId: v.id("demoSessions") },
  handler: async (ctx, { sessionId }) => {
    return await ctx.db.get(sessionId);
  },
});
