import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

/**
 * T7 calendar: call when an appointment is successfully booked so workflows
 * with trigger.kind === "appointment.booked" can run.
 */
export const notifyAppointmentBooked = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.optional(v.id("contacts")),
    appointmentId: v.optional(v.string()),
    title: v.optional(v.string()),
    startsAt: v.optional(v.number()),
    meta: v.optional(v.record(v.string(), v.any())),
  },
  handler: async (ctx, args) => {
    await ctx.runMutation(internal.workflowDispatch.emit, {
      workspaceId: args.workspaceId,
      kind: "appointment.booked",
      payload: { ...args },
    });
  },
});
