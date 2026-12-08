import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { query } from "./functions";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { callerWorkspaceId, workspaceForRow } from "./tenancy";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { toE164 } from "../lib/phone";
import type { CalendlyInvitee } from "../lib/calendly";
import { record as recordAudit } from "./audit";
import { ensureBookingFollowUps, refreshLeadScore } from "./followUpCalls";

const inviteeValidator = v.object({
  inviteeUri: v.string(),
  eventUri: v.string(),
  eventTypeUri: v.string(),
  name: v.string(),
  email: v.string(),
  phone: v.union(v.string(), v.null()),
  timezone: v.string(),
  status: v.union(v.literal("active"), v.literal("canceled")),
  startAt: v.number(),
  endAt: v.number(),
  eventName: v.string(),
  cancelReason: v.union(v.string(), v.null()),
});

async function findOrCreateContact(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  invitee: CalendlyInvitee,
): Promise<Id<"contacts">> {
  const email = invitee.email.toLowerCase();
  const matches = await ctx.db
    .query("contacts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const existing = matches.find((row) => row.workspaceId === workspaceId);
  const phone = invitee.phone ? toE164(invitee.phone) : null;
  const now = Date.now();
  if (existing) {
    await ctx.db.patch(existing._id, {
      updatedAt: now,
      ...(phone && !existing.phoneE164 ? { phone, phoneE164: phone } : {}),
      leadStage: existing.leadStage || "meeting_set",
    });
    return existing._id;
  }
  return await ctx.db.insert("contacts", {
    displayName: invitee.name.slice(0, 120),
    email,
    ...(phone ? { phone, phoneE164: phone } : {}),
    firstSeenSource: "calendly",
    leadStage: "meeting_set",
    createdAt: now,
    updatedAt: now,
    workspaceId,
  });
}

async function mirrorAppointment(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  contactId: Id<"contacts">,
  invitee: CalendlyInvitee,
): Promise<Id<"appointments"> | undefined> {
  const calendars = await ctx.db
    .query("calendars")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
    .collect();
  const calendar = calendars.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (!calendar) return undefined;
  const externalEventId = invitee.inviteeUri;
  const existing = await ctx.db
    .query("appointments")
    .withIndex("by_externalEventId", (q) => q.eq("externalEventId", externalEventId))
    .first();
  const status = invitee.status === "canceled" ? "canceled" : "booked";
  if (existing) {
    await ctx.db.patch(existing._id, {
      status,
      startAt: invitee.startAt,
      endAt: invitee.endAt,
      contactId,
      notes: invitee.cancelReason ?? existing.notes,
    });
    return existing._id;
  }
  return await ctx.db.insert("appointments", {
    workspaceId,
    calendarId: calendar._id,
    contactId,
    ownerEmail: calendar.ownerEmail,
    startAt: invitee.startAt,
    endAt: invitee.endAt,
    status,
    notes: invitee.eventName,
    externalEventId,
    createdAt: Date.now(),
  });
}

export async function storeInvitee(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  invitee: CalendlyInvitee,
): Promise<Id<"calendlyBookings">> {
  const contactId = await findOrCreateContact(ctx, workspaceId, invitee);
  const appointmentId = await mirrorAppointment(ctx, workspaceId, contactId, invitee);
  const existing = await ctx.db
    .query("calendlyBookings")
    .withIndex("by_inviteeUri", (q) => q.eq("inviteeUri", invitee.inviteeUri))
    .unique();
  const now = Date.now();
  const phone = invitee.phone ? toE164(invitee.phone) ?? undefined : undefined;
  const fields = {
    eventUri: invitee.eventUri,
    eventTypeUri: invitee.eventTypeUri,
    eventName: invitee.eventName.slice(0, 200),
    inviteeName: invitee.name.slice(0, 120),
    inviteeEmail: invitee.email,
    inviteePhone: phone,
    timezone: invitee.timezone || "America/New_York",
    startAt: invitee.startAt,
    endAt: invitee.endAt,
    status: invitee.status,
    cancelReason: invitee.cancelReason ?? undefined,
    contactId,
    appointmentId,
    updatedAt: now,
  };
  const bookingId = existing
    ? existing._id
    : await ctx.db.insert("calendlyBookings", {
        workspaceId,
        inviteeUri: invitee.inviteeUri,
        createdAt: now,
        ...fields,
      });
  if (existing) await ctx.db.patch(existing._id, fields);
  await ensureBookingFollowUps(ctx, {
    workspaceId,
    bookingId,
    contactId,
    startAt: invitee.startAt,
    endAt: invitee.endAt,
    timeZone: invitee.timezone || "America/New_York",
    phoneE164: phone,
    status: invitee.status,
  });
  await refreshLeadScore(ctx, contactId);
  await recordAudit(ctx, {
    entity: "calendlyBooking",
    entityId: bookingId,
    action: invitee.status === "canceled" ? "canceled" : "booked",
    workspaceId,
  });
  return bookingId;
}

export const listEventTypes = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await callerWorkspaceId(ctx);
    if (!workspaceId) return [];
    return await ctx.db
      .query("calendlyEventTypes")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
  },
});

export const listBookings = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await callerWorkspaceId(ctx);
    if (!workspaceId) return [];
    const rows = await ctx.db
      .query("calendlyBookings")
      .withIndex("by_workspace_start", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(50);
    return rows;
  },
});

export const listLinks = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await callerWorkspaceId(ctx);
    if (!workspaceId) return [];
    return await ctx.db
      .query("calendlySchedulingLinks")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(20);
  },
});

export const replaceEventTypes = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    eventTypes: v.array(
      v.object({
        uri: v.string(),
        name: v.string(),
        slug: v.string(),
        durationMinutes: v.number(),
        schedulingUrl: v.string(),
        active: v.boolean(),
        kind: v.string(),
      }),
    ),
  },
  handler: async (ctx, { workspaceId, eventTypes }) => {
    const existing = await ctx.db
      .query("calendlyEventTypes")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    const seen = new Set(eventTypes.map((type) => type.uri));
    const now = Date.now();
    for (const type of eventTypes) {
      const row = existing.find((item) => item.calendlyUri === type.uri);
      const fields = {
        name: type.name.slice(0, 200),
        slug: type.slug.slice(0, 120),
        durationMinutes: type.durationMinutes,
        schedulingUrl: type.schedulingUrl.slice(0, 500),
        active: type.active,
        kind: type.kind.slice(0, 40),
        syncedAt: now,
      };
      if (row) await ctx.db.patch(row._id, fields);
      else {
        await ctx.db.insert("calendlyEventTypes", { workspaceId, calendlyUri: type.uri, ...fields });
      }
    }
    for (const row of existing) {
      if (!seen.has(row.calendlyUri)) await ctx.db.patch(row._id, { active: false, syncedAt: now });
    }
    return eventTypes.length;
  },
});

export const recordSchedulingLink = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    eventTypeUri: v.string(),
    bookingUrl: v.string(),
    contactId: v.optional(v.id("contacts")),
    followUpCallId: v.optional(v.id("followUpCalls")),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const id = await ctx.db.insert("calendlySchedulingLinks", {
      workspaceId: args.workspaceId,
      eventTypeUri: args.eventTypeUri,
      bookingUrl: args.bookingUrl,
      contactId: args.contactId,
      status: "active",
      createdAt: now,
    });
    if (args.followUpCallId) {
      const row = await ctx.db.get(args.followUpCallId);
      if (row) await ctx.db.patch(row._id, { calendlyLinkUrl: args.bookingUrl, updatedAt: now });
    }
    return id;
  },
});

export const insertDrafts = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.optional(v.id("contacts")),
    followUpCallId: v.id("followUpCalls"),
    subject: v.string(),
    email: v.string(),
    sms: v.string(),
    link: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    await ctx.db.insert("outreachDrafts", {
      workspaceId: args.workspaceId,
      contactId: args.contactId,
      followUpCallId: args.followUpCallId,
      channel: "email",
      subject: args.subject,
      body: args.email,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("outreachDrafts", {
      workspaceId: args.workspaceId,
      contactId: args.contactId,
      followUpCallId: args.followUpCallId,
      channel: "sms",
      body: args.sms,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(args.followUpCallId, { calendlyLinkUrl: args.link, updatedAt: now });
  },
});

export const upsertInvitees = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    invitees: v.array(inviteeValidator),
  },
  handler: async (ctx, { workspaceId, invitees }) => {
    let stored = 0;
    for (const invitee of invitees) {
      await storeInvitee(ctx, workspaceId, invitee);
      stored += 1;
    }
    return stored;
  },
});

export const currentWorkspaceForAction = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await getOrCreateDefaultWorkspaceId(ctx);
  },
});

export async function resolveWebhookWorkspace(ctx: MutationCtx): Promise<Id<"workspaces">> {
  const rows = await ctx.db.query("virtualWorkerSettings").collect();
  const claimed = rows
    .filter((row) => row.receivesCalendlyWebhooks)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  if (claimed[0]) return claimed[0].workspaceId;
  return await workspaceForRow(ctx, null);
}

/** The workspace that claimed Calendly, or null when polling should do nothing. */
export const pollTarget = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("virtualWorkerSettings").collect();
    const claimed = rows
      .filter((row) => row.receivesCalendlyWebhooks)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const row = claimed[0];
    if (!row) return null;
    return {
      workspaceId: row.workspaceId,
      watermarkMs: row.calendlyPollWatermarkMs ?? 0,
    };
  },
});

export const pollTargetForWorkspace = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const row = await ctx.db
      .query("virtualWorkerSettings")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .unique();
    return { watermarkMs: row?.calendlyPollWatermarkMs ?? 0 };
  },
});

export const recordPollResult = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    watermarkMs: v.number(),
    status: v.union(v.literal("ok"), v.literal("error")),
    detail: v.string(),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("virtualWorkerSettings")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    if (!row) return;
    await ctx.db.patch(row._id, {
      calendlyPollWatermarkMs: args.watermarkMs,
      calendlyPollAt: Date.now(),
      calendlyPollStatus: args.status,
      calendlyPollDetail: args.detail.slice(0, 300),
    });
  },
});
