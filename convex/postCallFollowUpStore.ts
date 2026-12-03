import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { demoWorkspaceId } from "./tenancy";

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
      workspaceId: await getOrCreateDefaultWorkspaceId(ctx, task),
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
    const merged = { ...(row.payload as Record<string, unknown>), ...payload };
    // What was put on the calendar stays visible through every later status change.
    const schedule = (merged.scheduleFields ?? {}) as Record<string, string>;
    await ctx.db.patch(rowId, {
      structuredFields: { ...structuredFields, ...schedule },
      extractionSummary,
      payload: merged,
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
      workspaceId = await getOrCreateDefaultWorkspaceId(ctx, await ctx.db.get(taskId));
      await ctx.db.patch(contact._id, { workspaceId, updatedAt: Date.now() });
    }
    return { contactId: contact._id, workspaceId };
  },
});

/** The calendar bookings from calls land on, and its time zone (used to read "Tuesday at 2"). */
export const scheduleContext = internalQuery({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const task = await ctx.db.get(taskId);
    const demoId = await demoWorkspaceId(ctx.db);
    const workspaceId = task?.workspaceId ?? demoId;
    const calendars = (await ctx.db.query("calendars").collect()).filter((c) => c.workspaceId === workspaceId);
    calendars.sort((a, b) => b.updatedAt - a.updatedAt);
    const cal = calendars[0];
    return { timeZone: cal?.timezone ?? "America/New_York", calendarName: cal?.name ?? null };
  },
});

/**
 * Puts what was agreed on a call where a person will see it:
 * - an agreed meeting time becomes an appointment on the calendar;
 * - a promised callback becomes a follow-up with a due date;
 * - anything that could not be booked becomes a follow-up explaining why.
 * Safe to run twice for the same task.
 */
export const applySchedule = internalMutation({
  args: {
    taskId: v.id("tasks"),
    personName: v.string(),
    appointmentStartAt: v.optional(v.number()),
    appointmentLabel: v.optional(v.string()),
    appointmentPurpose: v.optional(v.string()),
    callbackDueAt: v.optional(v.number()),
    callbackNote: v.optional(v.string()),
    reviewNote: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<Record<string, string>> => {
    const out: Record<string, string> = {};
    const task = await ctx.db.get(args.taskId);
    if (!task) return out;
    const callLog = await ctx.db
      .query("callLogs")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .first();
    const contact = callLog?.contactId ? await ctx.db.get(callLog.contactId) : null;
    const worker = await ctx.db.get(task.workerId);
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, task);
    const now = Date.now();
    const who = args.personName.trim() || contact?.displayName || "the caller";

    const addFollowUp = async (title: string, dueAt: number, priority: string) => {
      const clean = title.trim().slice(0, 200);
      if (contact) {
        const open = await ctx.db
          .query("followUps")
          .withIndex("by_contactId_dueAt", (q) => q.eq("contactId", contact._id))
          .collect();
        if (open.some((f) => !f.completedAt && f.title === clean)) return;
      }
      await ctx.db.insert("followUps", {
        title: clean,
        dueAt,
        priority,
        createdAt: now,
        workspaceId,
        ...(contact ? { contactId: contact._id } : {}),
        ...(contact?.customerId ? { customerId: contact.customerId } : {}),
      });
    };

    if (args.appointmentStartAt !== undefined) {
      const marker = `task:${args.taskId}`;
      const calendars = await ctx.db
        .query("calendars")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      calendars.sort((a, b) => b.updatedAt - a.updatedAt);
      const cal = calendars[0];
      const label = args.appointmentLabel ?? "the agreed time";
      if (!cal) {
        await addFollowUp(`Book ${who} for ${label}: no calendar exists yet`, now, "high");
        out.Calendar = "Not booked: create a calendar first. A follow-up was added.";
      } else if (args.appointmentStartAt < now) {
        await addFollowUp(`Confirm a meeting time with ${who} (the call gave a time in the past)`, now, "high");
        out.Calendar = "Not booked: the time was unclear. A follow-up was added.";
      } else {
        const endAt = args.appointmentStartAt + cal.slotDurationMinutes * 60_000;
        const existing = await ctx.db
          .query("appointments")
          .withIndex("by_calendarId_startAt", (q) => q.eq("calendarId", cal._id))
          .collect();
        const already = existing.find((a) => a.externalEventId === marker);
        const clash = existing.find(
          (a) =>
            a.externalEventId !== marker &&
            a.status.toLowerCase() !== "canceled" &&
            a.startAt < endAt &&
            a.endAt > args.appointmentStartAt!,
        );
        if (already) {
          out.Calendar = `Booked ${label} on ${cal.name}`;
        } else if (clash) {
          await addFollowUp(`${who} asked for ${label}, but ${cal.name} is taken then. Offer another time`, now, "high");
          out.Calendar = `Not booked: ${cal.name} is taken at ${label}. A follow-up was added.`;
        } else {
          const appointmentId = await ctx.db.insert("appointments", {
            workspaceId,
            calendarId: cal._id,
            contactId: contact?._id,
            ownerEmail: cal.ownerEmail.trim().toLowerCase(),
            startAt: args.appointmentStartAt,
            endAt,
            status: "booked",
            notes: `Booked by ${worker?.name ?? "a voice worker"} on a call${args.appointmentPurpose ? `: ${args.appointmentPurpose}` : ""}`,
            externalEventId: marker,
            createdAt: now,
          });
          await ctx.runMutation(internal.appointments.notifyAppointmentBooked, {
            workspaceId,
            contactId: contact?._id,
            appointmentId: appointmentId as string,
            title: cal.name,
            startsAt: args.appointmentStartAt,
            meta: { source: "voice_call", taskId: args.taskId },
          });
          out.Calendar = `Booked ${label} on ${cal.name}`;
        }
      }
    }

    if (args.callbackDueAt !== undefined) {
      await addFollowUp(
        `Follow up with ${who}${args.callbackNote ? `: ${args.callbackNote}` : ""}`,
        args.callbackDueAt,
        "normal",
      );
      out["Follow-up"] = `Added for ${who}`;
    }

    if (args.reviewNote) {
      await addFollowUp(args.reviewNote, now, "high");
    }
    return out;
  },
});
