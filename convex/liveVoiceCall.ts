import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { query } from "./functions";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { linkOutboundVoiceTaskToContact } from "./voiceCrmLink";
import { mergeRetellTranscriptChunks } from "./retellTranscript";
import { incrementContactInteraction } from "./contactStats";
import { incrementCustomerCapturedCount } from "./customerStats";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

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

/** Latest live row for a voice task (one outbound call per task in normal flows). */
export const getByTaskId = query({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    return await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .order("desc")
      .first();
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
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, await ctx.db.get(taskId));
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
      workspaceId,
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
  recordingUrl?: string;
};

/** Set `callLogs.recordingUrl` from Retell when present; never overwrite an existing URL. */
async function patchCallLogRecordingIfNeeded(
  ctx: MutationCtx,
  args: { taskId: Id<"tasks">; retellCallId: string; recordingUrl?: string },
): Promise<void> {
  const url = args.recordingUrl?.trim();
  if (!url) {
    return;
  }
  const logs = await ctx.db
    .query("callLogs")
    .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
    .collect();
  if (logs.length === 0) {
    return;
  }
  const row =
    logs.find((l) => l.retellCallId === args.retellCallId) ??
    logs.reduce((a, b) => (a.createdAt >= b.createdAt ? a : b));
  const existing = row.recordingUrl?.trim();
  if (existing) {
    return;
  }
  await ctx.db.patch(row._id, { recordingUrl: url });
}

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
    const neverConnected = args.retellCallStatus === "not_connected";
    const failed = args.retellCallStatus === "error" || neverConnected;
    await ctx.db.patch(args.taskId, {
      status: failed ? "failed" : "completed",
      transcript: args.transcript.trim() ? args.transcript : undefined,
      startedAt: args.startTimestamp ?? task.startedAt ?? now,
      completedAt: args.endTimestamp ?? now,
      errorMessage: failed
        ? neverConnected
          ? `The call did not connect${args.disconnectionReason ? ` (${args.disconnectionReason.replace(/_/g, " ")})` : ""}.`
          : (args.disconnectionReason ?? "Call ended with error")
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
    recordingUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, await ctx.db.get(args.taskId));
    const now = Date.now();
    const existing = await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_retellCallId", (q) => q.eq("retellCallId", args.retellCallId))
      .unique();

    const transcriptMerged = mergeRetellTranscriptChunks(
      existing?.transcript,
      args.transcript,
    );
    const ingest = { ...args, transcript: transcriptMerged };

    if (existing) {
      await ctx.db.patch(existing._id, {
        taskId: ingest.taskId,
        workerId: ingest.workerId,
        uiPhase: ingest.uiPhase,
        transcript: ingest.transcript,
        retellCallStatus: ingest.retellCallStatus,
        disconnectionReason: ingest.disconnectionReason,
        startTimestamp: ingest.startTimestamp,
        endTimestamp: ingest.endTimestamp,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("voiceLiveCalls", {
        retellCallId: ingest.retellCallId,
        taskId: ingest.taskId,
        workerId: ingest.workerId,
        uiPhase: ingest.uiPhase,
        transcript: ingest.transcript,
        retellCallStatus: ingest.retellCallStatus,
        disconnectionReason: ingest.disconnectionReason,
        startTimestamp: ingest.startTimestamp,
        endTimestamp: ingest.endTimestamp,
        createdAt: now,
        updatedAt: now,
        workspaceId,
      });
    }

    await syncLinkedTask(ctx, ingest);

    await patchCallLogRecordingIfNeeded(ctx, {
      taskId: ingest.taskId,
      retellCallId: ingest.retellCallId,
      recordingUrl: ingest.recordingUrl,
    });

    if (ingest.uiPhase === "completed") {
      /** Retell is at-least-once; skip one-shot side effects if we already finished. */
      const wasAlreadyCompleted = existing?.uiPhase === "completed";

      if (!wasAlreadyCompleted) {
        // Order matters:
        // 1. Create or find the contact by phone (linkOutboundVoiceTaskToContact)
        // 2. Persist the transcript on capturedData
        // 3. Schedule extraction → which writes structured fields AND promotes them onto
        //    the contact (firstName/lastName/email/company/lastCallSummary). The contact
        //    name "Caller +1..." gets replaced once extraction completes (~5-10s).

        let contactId: Id<"contacts"> | null = null;
        try {
          contactId = await linkOutboundVoiceTaskToContact(ctx, {
            taskId: ingest.taskId,
            workerId: ingest.workerId,
          });
        } catch {
          /* still complete call flow if CRM link fails */
        }

        const task = await ctx.db.get(ingest.taskId);
        if (task) {
          if (task.status === "failed") {
            const existingEx = await ctx.db
              .query("exceptions")
              .withIndex("by_taskId", (q) => q.eq("taskId", ingest.taskId))
              .first();
            let newExceptionId: Id<"exceptions"> | null = null;
            if (!existingEx) {
              newExceptionId = await ctx.db.insert("exceptions", {
                workerId: ingest.workerId,
                taskId: ingest.taskId,
                severity: "medium",
                category: "automation_failure",
                status: "open",
                title: "Voice task failed",
                errorMessage: task.errorMessage,
                detail: ingest.disconnectionReason,
                createdAt: Date.now(),
                workspaceId,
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
            const taskCaps = await ctx.db
              .query("capturedData")
              .withIndex("by_taskId", (q) => q.eq("taskId", ingest.taskId))
              .collect();
            const hasVoiceTranscript = taskCaps.some(
              (c) => c.kind === "voice_transcript",
            );
            if (!hasVoiceTranscript) {
              const insertNow = Date.now();
              let customerId: Id<"customers"> | undefined;
              if (contactId) {
                const co = await ctx.db.get(contactId);
                customerId = co?.customerId;
              }
              await ctx.db.insert("capturedData", {
                taskId: ingest.taskId,
                workerId: ingest.workerId,
                contactId: contactId ?? undefined,
                ...(customerId ? { customerId } : {}),
                kind: "voice_transcript",
                label: "Transcript excerpt",
                payload: { text: task.transcript.slice(0, 4000) },
                capturedAt: insertNow,
                workspaceId,
              });
              if (contactId) {
                await incrementContactInteraction(ctx, contactId, insertNow);
                if (customerId) {
                  await incrementCustomerCapturedCount(ctx, customerId, insertNow);
                }
              }
            }
          }
        }

        const callLogRow = await ctx.db
          .query("callLogs")
          .withIndex("by_taskId", (q) => q.eq("taskId", ingest.taskId))
          .first();
        const taskAfter = await ctx.db.get(ingest.taskId);
        await ctx.runMutation(internal.workflowDispatch.emit, {
          workspaceId,
          kind: "call.ended",
          payload: {
            taskId: ingest.taskId,
            workerId: ingest.workerId,
            contactId: contactId ?? undefined,
            retellCallId: ingest.retellCallId,
            uiPhase: ingest.uiPhase,
            retellCallStatus: ingest.retellCallStatus,
            disconnectionReason: ingest.disconnectionReason ?? undefined,
            transcript: taskAfter?.transcript?.slice(0, 2000),
            disposition: callLogRow?.disposition,
            callLog: callLogRow
              ? {
                  _id: callLogRow._id,
                  direction: callLogRow.direction,
                  disposition: callLogRow.disposition,
                  fromNumber: callLogRow.fromNumber,
                  toNumber: callLogRow.toNumber,
                }
              : null,
          },
        });

        await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
          taskId: ingest.taskId,
        });
        await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
          taskId: ingest.taskId,
        });
      }
    }
  },
});

/** Calls that still look open but have not heard from Retell for a while. */
export const listQuietOpenSessions = internalQuery({
  args: { quietForMs: v.number() },
  handler: async (ctx, { quietForMs }) => {
    const cutoff = Date.now() - quietForMs;
    const recent = await ctx.db.query("voiceLiveCalls").order("desc").take(200);
    return recent
      .filter((s) => s.uiPhase !== "completed" && s.updatedAt < cutoff)
      .slice(0, 20)
      .map((s) => ({
        retellCallId: s.retellCallId,
        taskId: s.taskId,
        workerId: s.workerId,
        createdAt: s.createdAt,
      }));
  },
});
/** For background jobs only: no workspace check, because they run without a signed-in caller. */
export const getByRetellCallIdInternal = internalQuery({
  args: { retellCallId: v.string() },
  handler: async (ctx, { retellCallId }) =>
    await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_retellCallId", (q) => q.eq("retellCallId", retellCallId))
      .unique(),
});

/** For background jobs only: no workspace check, because they run without a signed-in caller. */
export const getByTaskIdInternal = internalQuery({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) =>
    await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .order("desc")
      .first(),
});
