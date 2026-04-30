import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/** @internal Row when an outbound dial is accepted by Retell (`call_status` typically `registered`). */
export const createOutboundInitiated = internalMutation({
  args: {
    workerId: v.id("workers"),
    taskId: v.id("tasks"),
    fromNumber: v.string(),
    toNumber: v.string(),
    retellCallId: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("callLogs", {
      workerId: args.workerId,
      taskId: args.taskId,
      direction: "outbound",
      fromNumber: args.fromNumber,
      toNumber: args.toNumber,
      disposition: "registered",
      retellCallId: args.retellCallId,
      createdAt: Date.now(),
    });
  },
});
