"use node";

import Retell from "retell-sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { toE164 } from "../lib/phone";

const E164 = /^\+\d{10,15}$/;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set in the Convex deployment environment.`);
  }
  return value;
}

function normalizeToE164(raw: string): string {
  const parsed = toE164(raw);
  if (parsed && E164.test(parsed)) {
    return parsed;
  }
  throw new Error(
    "Phone number must be in E.164 format (e.g. +14155552671) or a normalizable US/local number.",
  );
}

type StartOutboundResult = {
  taskId: Id<"tasks">;
  retellCallId: string;
  callStatus: string;
};

/**
 * Starts an outbound Retell phone call for a worker’s agent and inserts a **voice** task with status `queued`.
 * On Retell API failure, the task is patched to `failed` with `errorMessage`.
 *
 * Env: `RETELL_API_KEY`, `RETELL_OUTBOUND_FROM_NUMBER` (E.164 caller id in your Retell account), optional `fromNumber` arg to override.
 * If the worker has no `retellAgentId` yet, one is created from its description first
 * (see `workerVoiceAgent.createAgentFromWorkerDescription`).
 */
export const startOutboundRetellCall = action({
  args: {
    workerId: v.id("workers"),
    /** Callee in E.164 (e.g. +14155552671). */
    toNumber: v.string(),
    /** Caller id override; defaults to `RETELL_OUTBOUND_FROM_NUMBER`. */
    fromNumber: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { workerId, toNumber, fromNumber },
  ): Promise<StartOutboundResult> => {
    const worker = await ctx.runQuery(api.workers.get, { id: workerId });
    if (!worker) {
      throw new Error("Worker not found");
    }

    const from =
      fromNumber?.trim() ||
      process.env.RETELL_OUTBOUND_FROM_NUMBER?.trim();
    if (!from) {
      throw new Error(
        "No caller number: pass fromNumber or set RETELL_OUTBOUND_FROM_NUMBER in Convex.",
      );
    }
    if (!E164.test(from)) {
      throw new Error(
        "from_number must be E.164 (e.g. +14155552671). Check RETELL_OUTBOUND_FROM_NUMBER.",
      );
    }

    const to = normalizeToE164(toNumber);

    // First call for this worker: build its voice agent from the description
    // now, so nobody has to set one up by hand before placing a call.
    let retellAgentId = worker.retellAgentId?.trim() ?? "";
    if (!retellAgentId) {
      if (!worker.description.trim()) {
        throw new Error(
          "This worker has no description yet. Open the worker, describe what it should say on the call, then run it again.",
        );
      }
      const created: { retellAgentId: string } = await ctx.runAction(
        api.workerVoiceAgent.createAgentFromWorkerDescription,
        { workerId },
      );
      retellAgentId = created.retellAgentId;
    }

    const taskId: Id<"tasks"> = await ctx.runMutation(
      internal.tasks.insertQueuedVoiceTask,
      {
        workerId,
        triggerSource: "outbound_retell",
      },
    );

    try {
      const retell = new Retell({ apiKey: requireEnv("RETELL_API_KEY") });
      const call = await retell.call.createPhoneCall({
        from_number: from,
        to_number: to,
        override_agent_id: retellAgentId,
        metadata: {
          convex_task_id: taskId,
          convex_worker_id: workerId,
        },
      });

      await ctx.runMutation(internal.callLogs.createOutboundInitiated, {
        workerId,
        taskId,
        fromNumber: from,
        toNumber: to,
        retellCallId: call.call_id,
      });

      await ctx.runMutation(internal.liveVoiceCall.createLiveSession, {
        workerId,
        taskId,
        retellCallId: call.call_id,
      });

      return {
        taskId,
        retellCallId: call.call_id,
        callStatus: call.call_status,
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const status = (err as { status?: unknown } | null)?.status;
      // Retell answers 404 when it cannot find the caller number (or the agent)
      // in the account behind this API key. Say that, not "404 Not Found".
      const message =
        status === 404 || /^404/.test(raw)
          ? `Retell could not place the call: the caller number ending ${from.slice(-4)} was not found in the Retell account. Check that the number still exists in Retell and belongs to the same account as the API key.`
          : `Retell could not place the call: ${raw}`;
      await ctx.runMutation(internal.tasks.markVoiceTaskDispatchFailed, {
        taskId,
        errorMessage: message,
      });
      throw new Error(message);
    }
  },
});
