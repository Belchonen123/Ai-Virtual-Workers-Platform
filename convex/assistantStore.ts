import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery } from "./_generated/server";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { demoWorkspaceId } from "./tenancy";

/** Data access for the command center (see assistantActions.ts and aiQueryAction.ts). */

export const listWorkers = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const demoId = await demoWorkspaceId(ctx.db);
    const workers = (await ctx.db.query("workers").order("desc").take(400))
      .filter((w) => (w.workspaceId ?? demoId) === workspaceId)
      .slice(0, 60);
    return workers.map((w) => ({
      worker_id: w._id,
      name: w.name,
      type: w.type.toLowerCase(),
      status: w.status,
      description: w.description.slice(0, 220),
    }));
  },
});

export const scheduleSettings = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const calendars = await ctx.db
      .query("calendars")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    calendars.sort((a, b) => b.updatedAt - a.updatedAt);
    return { timeZone: calendars[0]?.timezone ?? "America/New_York", calendarName: calendars[0]?.name ?? null };
  },
});

/** The contact for an email address, created if this is the first time we see it. */
export const ensureContactByEmail = internalMutation({
  args: { email: v.string(), name: v.optional(v.string()) },
  handler: async (ctx, { email, name }) => {
    const norm = email.trim().toLowerCase();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const demoId = await demoWorkspaceId(ctx.db);
    const existing = (
      await ctx.db
        .query("contacts")
        .withIndex("by_email", (q) => q.eq("email", norm))
        .collect()
    ).find((c) => (c.workspaceId ?? demoId) === workspaceId);
    if (existing) {
      if (!existing.workspaceId) {
        await ctx.db.patch(existing._id, { workspaceId });
      }
      return { contactId: existing._id, workspaceId: existing.workspaceId ?? workspaceId };
    }
    const now = Date.now();
    const contactId = await ctx.db.insert("contacts", {
      displayName: name?.trim() || norm,
      email: norm,
      interactionCount: 0,
      firstSeenSource: "manual",
      createdAt: now,
      updatedAt: now,
      workspaceId,
    });
    return { contactId, workspaceId };
  },
});

export const bookAppointment = internalMutation({
  args: {
    contactId: v.optional(v.id("contacts")),
    startAt: v.number(),
    purpose: v.optional(v.string()),
  },
  handler: async (ctx, { contactId, startAt, purpose }): Promise<{ ok: boolean; message: string }> => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const calendars = await ctx.db
      .query("calendars")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    calendars.sort((a, b) => b.updatedAt - a.updatedAt);
    const cal = calendars[0];
    const now = Date.now();
    if (!cal) return { ok: false, message: "There is no calendar yet. Create one under Automation, Calendars." };
    if (startAt < now) return { ok: false, message: "That time is in the past." };
    const endAt = startAt + cal.slotDurationMinutes * 60_000;
    const existing = await ctx.db
      .query("appointments")
      .withIndex("by_calendarId_startAt", (q) => q.eq("calendarId", cal._id))
      .collect();
    if (existing.some((a) => a.status.toLowerCase() !== "canceled" && a.startAt < endAt && a.endAt > startAt)) {
      return { ok: false, message: `${cal.name} already has something at that time.` };
    }
    const appointmentId = await ctx.db.insert("appointments", {
      workspaceId,
      calendarId: cal._id,
      contactId,
      ownerEmail: cal.ownerEmail.trim().toLowerCase(),
      startAt,
      endAt,
      status: "booked",
      notes: purpose?.trim() ? `Booked from the command center: ${purpose.trim()}` : "Booked from the command center",
      createdAt: now,
    });
    await ctx.runMutation(internal.appointments.notifyAppointmentBooked, {
      workspaceId,
      contactId,
      appointmentId: appointmentId as string,
      title: cal.name,
      startsAt: startAt,
      meta: { source: "command_center" },
    });
    return { ok: true, message: `Booked on ${cal.name}.` };
  },
});

export const addFollowUp = internalMutation({
  args: { contactId: v.optional(v.id("contacts")), title: v.string(), dueAt: v.number() },
  handler: async (ctx, { contactId, title, dueAt }) => {
    const contact = contactId ? await ctx.db.get(contactId) : null;
    await ctx.db.insert("followUps", {
      title: title.trim().slice(0, 200),
      dueAt,
      priority: "normal",
      createdAt: Date.now(),
      workspaceId: await getOrCreateDefaultWorkspaceId(ctx),
      ...(contact ? { contactId: contact._id } : {}),
      ...(contact?.customerId ? { customerId: contact.customerId } : {}),
    });
  },
});
