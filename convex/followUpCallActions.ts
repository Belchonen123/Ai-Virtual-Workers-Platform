"use node";

import { internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { toE164 } from "../lib/phone";
import { decide } from "./followUpCalls";

const E164 = /^\+\d{10,15}$/;

function callsEnabled(): boolean {
  return process.env.FOLLOW_UP_CALLS_ENABLED?.trim() === "1";
}

function safeMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").slice(0, 300);
}

/**
 * Picks up approved follow-up calls that are due. Dials only when
 * FOLLOW_UP_CALLS_ENABLED is exactly "1" and the workspace switch is on.
 * Otherwise it pauses the row and returns before the Retell client is created.
 */
export const processDue = internalAction({
  args: {},
  handler: async (ctx): Promise<{ dialed: number; paused: number; held: boolean }> => {
    if (!callsEnabled()) {
      const paused = await ctx.runMutation(internal.followUpCalls.pauseDueBecauseDisabled, {});
      return { dialed: 0, paused, held: true as const };
    }
    const now = Date.now();
    const due = await ctx.runQuery(internal.followUpCalls.listDue, { now, limit: 8 });
    let dialed = 0;
    for (const item of due) {
      const decision = decide({ ...item, nowMs: now });
      if (decision.action !== "dial") {
        if (decision.action === "wait") continue;
        await ctx.runMutation(internal.followUpCalls.applyProcessorDecision, {
          followUpCallId: item.id,
          decision: decision.action,
          until: decision.action === "defer" ? decision.until : undefined,
          reason: "reason" in decision ? decision.reason : undefined,
        });
        continue;
      }
      const placed = await placeApprovedCall(ctx, item);
      if (placed) dialed += 1;
    }
    return { dialed, paused: 0, held: false as const };
  },
});

async function placeApprovedCall(
  ctx: ActionCtx,
  item: {
    id: Id<"followUpCalls">;
    workerId: Id<"workers"> | null;
    contactId: Id<"contacts"> | null;
    retellAgentId: string | null;
    phone: string | null;
    personaName: string;
  },
): Promise<boolean> {
  if (!callsEnabled()) return false;
  const phone = toE164(item.phone);
  if (!phone || !item.workerId) {
    await ctx.runMutation(internal.followUpCalls.applyProcessorDecision, {
      followUpCallId: item.id,
      decision: "skip",
      reason: phone ? "no_worker" : "no_phone",
    });
    return false;
  }
  if (!item.retellAgentId) {
    await ctx.runMutation(internal.followUpCalls.markDialHeld, {
      followUpCallId: item.id,
      reason: "This worker has no Retell agent yet. Open the worker and run it once so the agent is created. Nothing was dialed.",
    });
    return false;
  }
  const apiKey = process.env.RETELL_API_KEY?.trim();
  const from = process.env.RETELL_OUTBOUND_FROM_NUMBER?.trim();
  if (!apiKey || !from || !E164.test(from)) {
    await ctx.runMutation(internal.followUpCalls.markDialHeld, {
      followUpCallId: item.id,
      reason: "Voice calling is not configured (RETELL_API_KEY and RETELL_OUTBOUND_FROM_NUMBER). Nothing was dialed.",
    });
    return false;
  }

  const taskId = (await ctx.runMutation(internal.tasks.insertQueuedVoiceTask, {
    workerId: item.workerId,
    triggerSource: "follow_up_call",
  })) as Id<"tasks">;

  try {
    const { default: Retell } = await import("retell-sdk");
    const retell = new Retell({ apiKey });
    const call = await retell.call.createPhoneCall({
      from_number: from,
      to_number: phone,
      override_agent_id: item.retellAgentId,
      metadata: {
        convex_task_id: taskId,
        convex_worker_id: item.workerId,
        follow_up_call_id: item.id,
        persona_name: item.personaName.slice(0, 80),
      },
    });
    await ctx.runMutation(internal.callLogs.createOutboundInitiated, {
      workerId: item.workerId,
      taskId,
      fromNumber: from,
      toNumber: phone,
      retellCallId: call.call_id,
      contactId: item.contactId ?? undefined,
    });
    await ctx.runMutation(internal.liveVoiceCall.createLiveSession, {
      workerId: item.workerId,
      taskId,
      retellCallId: call.call_id,
    });
    await ctx.runMutation(internal.followUpCalls.markDialing, {
      followUpCallId: item.id,
      taskId,
      retellCallId: call.call_id,
      workerId: item.workerId,
      phoneE164: phone,
    });
    return true;
  } catch (err) {
    await ctx.runMutation(internal.tasks.markVoiceTaskDispatchFailed, {
      taskId,
      errorMessage: safeMessage(err),
    });
    await ctx.runMutation(internal.followUpCalls.markDialHeld, {
      followUpCallId: item.id,
      reason: safeMessage(err),
    });
    return false;
  }
}
