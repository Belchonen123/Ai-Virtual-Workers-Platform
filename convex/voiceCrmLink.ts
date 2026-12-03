import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { toE164 } from "../lib/phone";
import { incrementContactInteraction } from "./contactStats";
import {
  incrementCustomerCallCount,
  incrementCustomerCapturedCount,
} from "./customerStats";
import { ensureLeadStagesSeededForWorkspace } from "./leadStages";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { internal } from "./_generated/api";
import { workflowContactSnapshot } from "./workflowDispatch";

/**
 * When an outbound voice call completes, ensure a Contact exists for the callee
 * (`toNumber`), link the call log, and attach all `capturedData` for the task
 * so /crm and contacts views reflect "after the call" state.
 */
export async function linkOutboundVoiceTaskToContact(
  ctx: MutationCtx,
  args: {
    taskId: Id<"tasks">;
    workerId: Id<"workers">;
  },
): Promise<Id<"contacts"> | null> {
  const log = await ctx.db
    .query("callLogs")
    .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
    .first();

  if (!log || log.direction !== "outbound") {
    return null;
  }

  const rawPhone = log.toNumber.trim();
  if (!rawPhone) {
    return null;
  }

  const phoneE164 = toE164(log.toNumber);

  const worker = await ctx.db.get(args.workerId);
  const cfg =
    worker?.configuration && typeof worker.configuration === "object"
      ? (worker.configuration as Record<string, unknown>)
      : {};
  const isDemo = cfg.demo === true;

  let contact =
    phoneE164 !== null
      ? await ctx.db
          .query("contacts")
          .withIndex("by_phoneE164", (q) => q.eq("phoneE164", phoneE164))
          .first()
      : null;

  if (!contact) {
    contact = await ctx.db
      .query("contacts")
      .withIndex("by_phone", (q) => q.eq("phone", rawPhone))
      .first();
  }

  if (!contact && phoneE164 !== null) {
    contact = await ctx.db
      .query("contacts")
      .withIndex("by_phone", (q) => q.eq("phone", phoneE164))
      .first();
  }

  const now = Date.now();
  let createdNewContact = false;
  if (!contact) {
    createdNewContact = true;
    const displayName = isDemo
      ? `Demo · ${rawPhone}`
      : `Caller ${rawPhone}`;
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    await ensureLeadStagesSeededForWorkspace(ctx, workspaceId);
    const id = await ctx.db.insert("contacts", {
      displayName,
      phone: rawPhone,
      interactionCount: 0,
      ...(phoneE164 !== null ? { phoneE164 } : {}),
      leadStage: "contacted",
      notes: isDemo
        ? "Created from Actualizer voice demo; captures sync after the call ends."
        : "Created automatically from an outbound voice task.",
      tags: isDemo ? ["actualizer_demo"] : undefined,
      createdAt: now,
      updatedAt: now,
      workspaceId,
    });
    contact = await ctx.db.get(id);
  } else {
    const patch: {
      updatedAt: number;
      phoneE164?: string;
    } = { updatedAt: now };
    if (phoneE164 !== null && !contact.phoneE164) {
      patch.phoneE164 = phoneE164;
    }
    await ctx.db.patch(contact._id, patch);
  }

  if (!contact) {
    return null;
  }

  if (createdNewContact) {
    await ctx.runMutation(internal.workflowDispatch.emit, {
      workspaceId: contact.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx)),
      kind: "contact.created",
      payload: {
        contact: workflowContactSnapshot(contact),
        source: "voice_outbound_link",
        taskId: args.taskId,
      },
    });
  }

  const logTs = log.endedAt ?? log.startedAt ?? log.createdAt ?? now;

  if (log.contactId !== contact._id) {
    const logPatch: Record<string, unknown> = {
      contactId: contact._id,
      workerId: args.workerId,
    };
    if (contact.customerId) {
      logPatch.customerId = contact.customerId;
    }
    await ctx.db.patch(log._id, logPatch);
    await incrementContactInteraction(ctx, contact._id, logTs);
    if (contact.customerId) {
      await incrementCustomerCallCount(ctx, contact.customerId, logTs);
    }
  }

  const captures = await ctx.db
    .query("capturedData")
    .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
    .collect();
  for (const c of captures) {
    if (!c.contactId) {
      const capPatch: Record<string, unknown> = { contactId: contact._id };
      if (contact.customerId) {
        capPatch.customerId = contact.customerId;
      }
      await ctx.db.patch(c._id, capPatch);
      await incrementContactInteraction(ctx, contact._id, c.capturedAt);
      if (contact.customerId) {
        await incrementCustomerCapturedCount(
          ctx,
          contact.customerId,
          c.capturedAt,
        );
      }
    }
  }

  return contact._id;
}
