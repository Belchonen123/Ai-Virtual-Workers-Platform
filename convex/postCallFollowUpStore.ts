import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

export const FOLLOW_UP_KIND = "post_call_follow_up";

/** Everything the follow-up action needs about a finished voice task, in one read. */
export const context = internalQuery({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const task = await ctx.db.get(taskId);
    if (!task) return null;
    const worker = task.workerId ? await ctx.db.get(task.workerId) : null;
    const live = await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .first();
    const callLog = await ctx.db
      .query("callLogs")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .first();
    const contact = callLog?.contactId ? await ctx.db.get(callLog.contactId) : null;
    const taskT = task.transcript?.trim() ?? "";
    const liveT = live?.transcript?.trim() ?? "";
    return {
      taskType: task.taskType,
      status: task.status,
      workerId: task.workerId,
      transcript: liveT.length > taskT.length ? liveT : taskT,
      workerName: worker?.name ?? "",
      workerDescription: worker?.description?.trim().slice(0, 3000) ?? "",
      calledNumber: callLog?.toNumber ?? "",
      contact: contact
        ? {
            _id: contact._id,
            workspaceId: contact.workspaceId,
            email: contact.email ?? "",
            displayName: contact.displayName,
          }
        : null,
    };
  },
});

/**
 * Claims the follow-up for a task. Returns null when one already exists, so a
 * repeated webhook or a re-run of extraction cannot email the same person twice.
 */
export const claim = internalMutation({
  args: { taskId: v.id("tasks"), force: v.optional(v.boolean()) },
  handler: async (ctx, { taskId, force }) => {
    const task = await ctx.db.get(taskId);
    if (!task) return null;
    const rows = await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .collect();
    const existing = rows.find((r) => r.kind === FOLLOW_UP_KIND);
    if (existing) {
      const alreadySent = (existing.payload as { emailSent?: boolean }).emailSent === true;
      if (!force || alreadySent) return null;
      await ctx.db.delete(existing._id);
    }
    const callLog = await ctx.db
      .query("callLogs")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .first();
    return await ctx.db.insert("capturedData", {
      taskId,
      workerId: task.workerId,
      contactId: callLog?.contactId,
      kind: FOLLOW_UP_KIND,
      label: "Email follow-up",
      structuredFields: { Status: "Working on it" },
      extractionSummary: "Checking whether the call promised an email.",
      payload: { stage: "planning" },
      capturedAt: Date.now(),
      workspaceId: await getOrCreateDefaultWorkspaceId(ctx),
    });
  },
});

export const getRow = internalQuery({
  args: { rowId: v.id("capturedData") },
  handler: async (ctx, { rowId }) => await ctx.db.get(rowId),
});

/** Replaces the visible fields and summary, and merges `payload` into what is stored. */
export const update = internalMutation({
  args: {
    rowId: v.id("capturedData"),
    structuredFields: v.record(v.string(), v.string()),
    extractionSummary: v.string(),
    payload: v.record(v.string(), v.any()),
  },
  handler: async (ctx, { rowId, structuredFields, extractionSummary, payload }) => {
    const row = await ctx.db.get(rowId);
    if (!row) return;
    await ctx.db.patch(rowId, {
      structuredFields,
      extractionSummary,
      payload: { ...(row.payload as Record<string, unknown>), ...payload },
      capturedAt: Date.now(),
    });
  },
});

/**
 * The contact the email is filed under. Older contacts were saved without a
 * workspace; they are given the default one here so the inbox can accept the message.
 */
export const resolveContact = internalMutation({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const callLog = await ctx.db
      .query("callLogs")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .first();
    const contact = callLog?.contactId ? await ctx.db.get(callLog.contactId) : null;
    if (!contact) return null;
    let workspaceId = contact.workspaceId;
    if (!workspaceId) {
      workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
      await ctx.db.patch(contact._id, { workspaceId, updatedAt: Date.now() });
    }
    return { contactId: contact._id, workspaceId };
  },
});
