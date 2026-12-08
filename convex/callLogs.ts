import { internalMutation } from "./_generated/server";
import { query } from "./functions";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

/** @internal Row when an outbound dial is accepted by Retell (`call_status` typically `registered`). */
export const createOutboundInitiated = internalMutation({
  args: {
    workerId: v.id("workers"),
    taskId: v.id("tasks"),
    fromNumber: v.string(),
    toNumber: v.string(),
    retellCallId: v.string(),
    contactId: v.optional(v.id("contacts")),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, await ctx.db.get(args.taskId));
    await ctx.db.insert("callLogs", {
      workerId: args.workerId,
      taskId: args.taskId,
      ...(args.contactId ? { contactId: args.contactId } : {}),
      direction: "outbound",
      fromNumber: args.fromNumber,
      toNumber: args.toNumber,
      disposition: "registered",
      retellCallId: args.retellCallId,
      createdAt: Date.now(),
      workspaceId,
    });
  },
});

/** CSV export — call rows with human-readable worker / contact / customer / task. */
export const listForExport = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    const take = Math.min(Math.max(1, args.limit), 50000);
    let req = ctx.db.query("callLogs").withIndex("by_createdAt");
    if (args.from !== undefined && args.to !== undefined) {
      req = ctx.db
        .query("callLogs")
        .withIndex("by_createdAt", (q) =>
          q.gte("createdAt", args.from!).lte("createdAt", args.to!),
        );
    } else if (args.from !== undefined) {
      req = ctx.db
        .query("callLogs")
        .withIndex("by_createdAt", (q) => q.gte("createdAt", args.from!));
    } else if (args.to !== undefined) {
      req = ctx.db
        .query("callLogs")
        .withIndex("by_createdAt", (q) => q.lte("createdAt", args.to!));
    }
    const rows = await req.order("desc").take(take);

    const workerIds = [...new Set(rows.map((r) => r.workerId).filter(Boolean))] as Id<"workers">[];
    const contactIds = [...new Set(rows.map((r) => r.contactId).filter(Boolean))] as Id<"contacts">[];
    const customerIds = [...new Set(rows.map((r) => r.customerId).filter(Boolean))] as Id<"customers">[];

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
      direction: r.direction,
      fromNumber: r.fromNumber,
      toNumber: r.toNumber,
      disposition: r.disposition,
      summary: r.summary ?? "",
      startedAt: r.startedAt ?? "",
      endedAt: r.endedAt ?? "",
      durationMs: r.durationMs ?? "",
      retellCallId: r.retellCallId ?? "",
      recordingUrl: r.recordingUrl ?? "",
      workerId: r.workerId ?? "",
      workerName: r.workerId ? (workerNames.get(r.workerId as string) ?? "") : "",
      taskId: r.taskId ?? "",
      contactId: r.contactId ?? "",
      contactName: r.contactId
        ? (contactNames.get(r.contactId as string) ?? "")
        : "",
      customerId: r.customerId ?? "",
      customerName: r.customerId
        ? (customerNames.get(r.customerId as string) ?? "")
        : "",
      createdAt: r.createdAt,
    }));
  },
});
