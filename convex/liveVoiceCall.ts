import { internalMutation, query } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const uiPhaseValidator = v.union(
  v.literal("dialing"),
  v.literal("connected"),
  v.literal("talking"),
  v.literal("completed"),
);

/** Dashboard: subscribe to live call row by Retell `call_id`. */
export const getByRetellCallId = query({
  args: { retellCallId: v.string() },
  handler: async (ctx, { retellCallId }) => {
    return await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_retellCallId", (q) => q.eq("retellCallId", retellCallId))
      .unique();
  },
});

/** @internal Seed live-call row when an outbound dial is created. */
export const createLiveSession = internalMutation({
  args: {
    retellCallId: v.string(),
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
  },
  handler: async (ctx, { retellCallId, taskId, workerId }) => {
    const existing = await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_retellCallId", (q) => q.eq("retellCallId", retellCallId))
      .unique();
    const now = Date.now();
    if (existing) {
      return existing._id;
    }
    return await ctx.db.insert("voiceLiveCalls", {
      retellCallId,
      taskId,
      workerId,
      uiPhase: "dialing",
      transcript: "",
      retellCallStatus: "registered",
      updatedAt: now,
      createdAt: now,
    });
  },
});

type IngestArgs = {
  retellCallId: string;
  taskId: Id<"tasks">;
  workerId: Id<"workers">;
  uiPhase: "dialing" | "connected" | "talking" | "completed";
  transcript: string;
  retellCallStatus: string;
  disconnectionReason?: string;
  startTimestamp?: number;
  endTimestamp?: number;
};

async function syncLinkedTask(
  ctx: {
    db: {
      get: (id: Id<"tasks">) => Promise<{
        startedAt?: number;
        status: string;
      } | null>;
      patch: (
        id: Id<"tasks">,
        patch: Record<string, unknown>,
      ) => Promise<void>;
    };
  },
  args: IngestArgs,
): Promise<void> {
  const task = await ctx.db.get(args.taskId);
  if (!task) {
    return;
  }
  const now = Date.now();

  if (args.uiPhase === "completed") {
    const failed = args.retellCallStatus === "error";
    await ctx.db.patch(args.taskId, {
      status: failed ? "failed" : "completed",
      transcript: args.transcript.trim() ? args.transcript : undefined,
      startedAt: args.startTimestamp ?? task.startedAt ?? now,
      completedAt: args.endTimestamp ?? now,
      errorMessage: failed
        ? (args.disconnectionReason ?? "Call ended with error")
        : undefined,
    });
    return;
  }

  if (args.uiPhase === "dialing") {
    return;
  }

  if (task.status === "queued") {
    await ctx.db.patch(args.taskId, {
      status: "in_progress",
      startedAt: args.startTimestamp ?? task.startedAt ?? now,
    });
  }
}

/** @internal Apply Retell call snapshot (from API poll or webhook). */
export const ingestRetellSnapshot = internalMutation({
  args: {
    retellCallId: v.string(),
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    uiPhase: uiPhaseValidator,
    transcript: v.string(),
    retellCallStatus: v.string(),
    disconnectionReason: v.optional(v.string()),
    startTimestamp: v.optional(v.number()),
    endTimestamp: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_retellCallId", (q) => q.eq("retellCallId", args.retellCallId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        taskId: args.taskId,
        workerId: args.workerId,
        uiPhase: args.uiPhase,
        transcript: args.transcript,
        retellCallStatus: args.retellCallStatus,
        disconnectionReason: args.disconnectionReason,
        startTimestamp: args.startTimestamp,
        endTimestamp: args.endTimestamp,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("voiceLiveCalls", {
        retellCallId: args.retellCallId,
        taskId: args.taskId,
        workerId: args.workerId,
        uiPhase: args.uiPhase,
        transcript: args.transcript,
        retellCallStatus: args.retellCallStatus,
        disconnectionReason: args.disconnectionReason,
        startTimestamp: args.startTimestamp,
        endTimestamp: args.endTimestamp,
        createdAt: now,
        updatedAt: now,
      });
    }

    await syncLinkedTask(ctx, args);

    if (args.uiPhase === "completed") {
      const task = await ctx.db.get(args.taskId);
      if (task) {
        if (task.status === "failed") {
          const existing = await ctx.db
            .query("exceptions")
            .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
            .first();
          let newExceptionId: Id<"exceptions"> | null = null;
          if (!existing) {
            newExceptionId = await ctx.db.insert("exceptions", {
              workerId: args.workerId,
              taskId: args.taskId,
              severity: "medium",
              category: "automation_failure",
              status: "open",
              title: "Voice task failed",
              errorMessage: task.errorMessage,
              detail: args.disconnectionReason,
              createdAt: Date.now(),
            });
          }
          if (newExceptionId) {
            await ctx.scheduler.runAfter(
              0,
              internal.integrationWebhooks.deliverExceptionEvent,
              { exceptionId: newExceptionId },
            );
          }
        } else if (task.transcript?.trim()) {
          const cap = await ctx.db
            .query("capturedData")
            .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
            .first();
          if (!cap) {
            await ctx.db.insert("capturedData", {
              taskId: args.taskId,
              workerId: args.workerId,
              kind: "voice_transcript",
              label: "Transcript excerpt",
              payload: { text: task.transcript.slice(0, 4000) },
              capturedAt: Date.now(),
            });
          }
        }
      }

      await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
        taskId: args.taskId,
      });
      await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
        taskId: args.taskId,
      });
    }
  },
});
