import { internalMutation } from "./_generated/server";
import { query } from "./functions";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { promoteStructuredExtractToContact } from "./contactPromotion";
import { incrementContactInteraction } from "./contactStats";
import { incrementCustomerCapturedCount } from "./customerStats";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const jsonObject = v.record(v.string(), v.any());

const extractDisposition = v.union(
  v.literal("booked"),
  v.literal("info_only"),
  v.literal("objection"),
  v.literal("voicemail"),
  v.literal("callback_requested"),
  v.literal("failed"),
  v.literal("other"),
);

const CALL_LOG_DISPOSITIONS_ENRICH_FROM_EXTRACT = new Set([
  "registered",
  "in_progress",
  "ringing",
]);

export const listByWorker = query({
  args: {
    workerId: v.id("workers"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { workerId, limit }) => {
    const take = Math.min(limit ?? 80, 300);
    return await ctx.db
      .query("capturedData")
      .withIndex("by_workerId_capturedAt", (q) => q.eq("workerId", workerId))
      .order("desc")
      .take(take);
  },
});

/** @internal Persist Browser Use result (metadata only; large screenshots stay in action output). */
export const insertBrowserUseCapture = internalMutation({
  args: {
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    payload: jsonObject,
    label: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const anchor = args.taskId
      ? await ctx.db.get(args.taskId)
      : args.workerId
        ? await ctx.db.get(args.workerId)
        : null;
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, anchor);
    await ctx.db.insert("capturedData", {
      workerId: args.workerId,
      taskId: args.taskId,
      kind: "browser_use_run",
      label: args.label,
      payload: args.payload,
      capturedAt: Date.now(),
      workspaceId,
    });
  },
});

/** @internal Merge Claude-extracted fields for a finished task (idempotent per task). */
export const upsertStructuredTaskExtract = internalMutation({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    structuredFields: v.record(v.string(), v.string()),
    disposition: extractDisposition,
    extractionSummary: v.string(),
    payload: jsonObject,
  },
  handler: async (ctx, args) => {
    const log = await ctx.db
      .query("callLogs")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .first();
    const contactId = log?.contactId;

    const rows = await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .collect();
    const existing = rows.find((r) => r.kind === "task_structured_extract");
    const contactRow = contactId ? await ctx.db.get(contactId) : null;
    const now = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, await ctx.db.get(args.taskId));
    let rowId;
    if (existing) {
      const linkedContactNow = contactId && !existing.contactId;
      await ctx.db.patch(existing._id, {
        workerId: args.workerId,
        structuredFields: args.structuredFields,
        extractionSummary: args.extractionSummary,
        payload: args.payload,
        capturedAt: now,
        label: "Structured extract",
        ...(contactId && !existing.contactId
          ? {
              contactId,
              ...(contactRow?.customerId
                ? { customerId: contactRow.customerId }
                : {}),
            }
          : {}),
      });
      rowId = existing._id;
      if (linkedContactNow && contactId) {
        await incrementContactInteraction(ctx, contactId, now);
        const cont = await ctx.db.get(contactId);
        if (cont?.customerId) {
          await incrementCustomerCapturedCount(ctx, cont.customerId, now);
        }
      }
    } else {
      rowId = await ctx.db.insert("capturedData", {
        workerId: args.workerId,
        taskId: args.taskId,
        contactId,
        ...(contactRow?.customerId ? { customerId: contactRow.customerId } : {}),
        kind: "task_structured_extract",
        label: "Structured extract",
        structuredFields: args.structuredFields,
        extractionSummary: args.extractionSummary,
        payload: args.payload,
        capturedAt: now,
        workspaceId,
      });
      if (contactId) {
        await incrementContactInteraction(ctx, contactId, now);
        if (contactRow?.customerId) {
          await incrementCustomerCapturedCount(
            ctx,
            contactRow.customerId,
            now,
          );
        }
      }
    }

    const logAfter = await ctx.db
      .query("callLogs")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .first();
    if (
      logAfter &&
      CALL_LOG_DISPOSITIONS_ENRICH_FROM_EXTRACT.has(logAfter.disposition)
    ) {
      await ctx.db.patch(logAfter._id, {
        summary: args.extractionSummary.slice(0, 280),
        disposition: args.disposition,
      });
    }

    const effectiveContactId: Id<"contacts"> | undefined = existing
      ? ((await ctx.db.get(existing._id))?.contactId ?? contactId ?? undefined)
      : (contactId ?? undefined);
    if (effectiveContactId) {
      try {
        await promoteStructuredExtractToContact(ctx, {
          contactId: effectiveContactId,
          structuredFields: args.structuredFields,
          summary: args.extractionSummary,
          disposition: args.disposition,
          taskId: args.taskId,
        });
      } catch {
        /* promotion must not roll back extraction row */
      }
    }

    // `call.ended` fires before the summary exists, so its disposition is still the
    // placeholder. This event carries the real outcome for workflows to filter on.
    if (!existing) {
      await ctx.runMutation(internal.workflowDispatch.emit, {
        workspaceId,
        kind: "call.analyzed",
        payload: {
          taskId: args.taskId,
          workerId: args.workerId,
          contactId: effectiveContactId,
          disposition: args.disposition,
          summary: args.extractionSummary,
          fields: args.structuredFields,
        },
      });
      await ctx.scheduler.runAfter(0, internal.followUpCalls.enqueueFromCallDisposition, {
        taskId: args.taskId,
        contactId: effectiveContactId,
        disposition: args.disposition,
        summary: args.extractionSummary.slice(0, 500),
      });
    }

    return rowId;
  },
});

export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 100, 400);
    return await ctx.db.query("capturedData").order("desc").take(take);
  },
});

/** Captured rows for one task (newest first). */
export const listByTaskId = query({
  args: {
    taskId: v.id("tasks"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { taskId, limit }) => {
    const take = Math.min(limit ?? 200, 500);
    return await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .order("desc")
      .take(take);
  },
});

/** CSV export — captured rows with worker / contact / customer names. */
export const listForExport = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    const take = Math.min(Math.max(1, args.limit), 50000);
    let req = ctx.db.query("capturedData").withIndex("by_capturedAt");
    if (args.from !== undefined && args.to !== undefined) {
      req = ctx.db
        .query("capturedData")
        .withIndex("by_capturedAt", (q) =>
          q.gte("capturedAt", args.from!).lte("capturedAt", args.to!),
        );
    } else if (args.from !== undefined) {
      req = ctx.db
        .query("capturedData")
        .withIndex("by_capturedAt", (q) =>
          q.gte("capturedAt", args.from!),
        );
    } else if (args.to !== undefined) {
      req = ctx.db
        .query("capturedData")
        .withIndex("by_capturedAt", (q) => q.lte("capturedAt", args.to!));
    }
    const rows = await req.order("desc").take(take);

    const workerIds = [
      ...new Set(rows.map((r) => r.workerId).filter(Boolean)),
    ] as Id<"workers">[];
    const contactIds = [
      ...new Set(rows.map((r) => r.contactId).filter(Boolean)),
    ] as Id<"contacts">[];
    const customerIds = [
      ...new Set(rows.map((r) => r.customerId).filter(Boolean)),
    ] as Id<"customers">[];

    const workerNames = new Map<string, string>();
    for (const id of workerIds) {
      const w = await ctx.db.get(id);
      if (w) workerNames.set(id as string, w.name);
    }
    const contactNames = new Map<string, string>();
    for (const id of contactIds) {
      const c = await ctx.db.get(id);
      if (c) contactNames.set(id as string, c.displayName);
    }
    const customerNames = new Map<string, string>();
    for (const id of customerIds) {
      const c = await ctx.db.get(id);
      if (c) customerNames.set(id as string, c.name);
    }

    return rows.map((r) => ({
      id: r._id,
      kind: r.kind,
      label: r.label ?? "",
      sourceUrl: r.sourceUrl ?? "",
      capturedAt: r.capturedAt,
      workerId: r.workerId ?? "",
      workerName: r.workerId
        ? (workerNames.get(r.workerId as string) ?? "")
        : "",
      taskId: r.taskId ?? "",
      contactId: r.contactId ?? "",
      contactName: r.contactId
        ? (contactNames.get(r.contactId as string) ?? "")
        : "",
      customerId: r.customerId ?? "",
      customerName: r.customerId
        ? (customerNames.get(r.customerId as string) ?? "")
        : "",
      extractionSummary: r.extractionSummary ?? "",
      structuredFieldsJson: r.structuredFields
        ? JSON.stringify(r.structuredFields)
        : "",
      payloadJson: JSON.stringify(r.payload),
    }));
  },
});