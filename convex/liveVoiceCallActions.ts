"use node";

import Retell from "retell-sdk";
import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { mapRetellToLiveUiPhase } from "./retellCallUi";
import { normalizedRetellTranscriptFromPayload } from "./retellTranscript";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set in the Convex deployment environment.`);
  }
  return value;
}

/** Stops a caller from syncing or hanging up a call that is not in their workspace. */
async function requireVisibleCall(ctx: ActionCtx, retellCallId: string): Promise<void> {
  const visible = await ctx.runQuery(api.liveVoiceCall.getByRetellCallId, { retellCallId });
  if (!visible) {
    throw new Error("Live call session not found.");
  }
}

async function pullRetellIntoConvex(
  ctx: ActionCtx,
  retellCallId: string,
): Promise<{ uiPhase: string; retellCallStatus: string }> {
  const session = await ctx.runQuery(internal.liveVoiceCall.getByRetellCallIdInternal, {
    retellCallId,
  });
  if (!session) {
    throw new Error("Live call session not found.");
  }

  const retell = new Retell({ apiKey: requireEnv("RETELL_API_KEY") });
  const call = await retell.call.retrieve(retellCallId);
  const transcript = normalizedRetellTranscriptFromPayload(
    call as unknown as {
      transcript?: unknown;
      transcript_object?: unknown;
    },
  );
  const uiPhase = mapRetellToLiveUiPhase(call.call_status, transcript);

  const recordingUrl =
    call.call_status === "ended" &&
    typeof call.recording_url === "string" &&
    call.recording_url.trim() !== ""
      ? call.recording_url.trim()
      : undefined;

  await ctx.runMutation(internal.liveVoiceCall.ingestRetellSnapshot, {
    retellCallId,
    taskId: session.taskId,
    workerId: session.workerId,
    uiPhase,
    transcript,
    retellCallStatus: call.call_status,
    disconnectionReason: call.disconnection_reason ?? undefined,
    startTimestamp: call.start_timestamp ?? undefined,
    endTimestamp: call.end_timestamp ?? undefined,
    recordingUrl,
  });

  return { uiPhase, retellCallStatus: call.call_status };
}

/** Poll Retell REST `get-call` and push transcript + status into `voiceLiveCalls`. */
export const syncRetellCallForLiveView = action({
  args: { retellCallId: v.string() },
  handler: async (ctx, { retellCallId }) => {
    await requireVisibleCall(ctx, retellCallId);
    return await pullRetellIntoConvex(ctx, retellCallId);
  },
});

/** End the call in Retell, then ingest the latest snapshot. */
export const hangUpRetellCall = action({
  args: { retellCallId: v.string() },
  handler: async (ctx, { retellCallId }) => {
    await requireVisibleCall(ctx, retellCallId);
    const retell = new Retell({ apiKey: requireEnv("RETELL_API_KEY") });
    try {
      await retell.call.stop(retellCallId);
    } catch {
      /* already ended or stop failed — still try to sync */
    }
    return await pullRetellIntoConvex(ctx, retellCallId);
  },
});

const QUIET_MS = 2 * 60 * 1000;
const GIVE_UP_MS = 2 * 60 * 60 * 1000;

/**
 * Safety net for missed webhooks. Retell normally tells us when a call ends; if that
 * message never arrives the task would say "in progress" forever. Every couple of
 * minutes this asks Retell directly about any call that has gone quiet. A call Retell
 * can no longer report on is closed as failed after two hours.
 */
export const reconcileOpenCalls = internalAction({
  args: {},
  handler: async (ctx): Promise<{ checked: number; closed: number }> => {
    const open = await ctx.runQuery(internal.liveVoiceCall.listQuietOpenSessions, {
      quietForMs: QUIET_MS,
    });
    let closed = 0;
    for (const session of open) {
      try {
        const result = await pullRetellIntoConvex(ctx, session.retellCallId);
        if (result.uiPhase === "completed") closed++;
      } catch (err) {
        if (Date.now() - session.createdAt < GIVE_UP_MS) continue;
        await ctx.runMutation(internal.liveVoiceCall.ingestRetellSnapshot, {
          retellCallId: session.retellCallId,
          taskId: session.taskId,
          workerId: session.workerId,
          uiPhase: "completed",
          transcript: "",
          retellCallStatus: "error",
          disconnectionReason: `No end-of-call signal was received (${err instanceof Error ? err.message.slice(0, 120) : "unknown error"}).`,
        });
        closed++;
      }
    }
    return { checked: open.length, closed };
  },
});
