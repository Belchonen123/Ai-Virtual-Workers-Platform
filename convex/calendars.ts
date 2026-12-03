import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { toE164 } from "../lib/phone";

import {
  generateSlots,
  normalizePoolEmails,
  type SlotWithOwner,
} from "../lib/availability";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const jsonObject = v.record(v.string(), v.any());

const SEVEN_D_MS = 7 * 86_400_000;

function appointmentBlocksCalendar(status: string): boolean {
  const s = status.toLowerCase();
  return s !== "canceled";
}

function normalizeEmail(e: string): string {
  return e.trim().toLowerCase();
}

/** Non-empty normalized pool → round-robin; otherwise single-host mode. */
function roundRobinPoolOrNull(cal: {
  roundRobinPool?: string[] | undefined;
}): string[] | null {
  const pool = normalizePoolEmails(cal.roundRobinPool ?? []);
  return pool.length > 0 ? pool : null;
}

function buildAppointmentCounts7d(
  appointments: {
    ownerEmail: string;
    status: string;
    createdAt: number;
  }[],
  nowMs: number,
  pool: string[],
): Record<string, number> {
  const cutoff = nowMs - SEVEN_D_MS;
  const counts: Record<string, number> = {};
  for (const e of pool) {
    counts[e] = 0;
  }
  for (const a of appointments) {
    if (!appointmentBlocksCalendar(a.status)) {
      continue;
    }
    if (a.createdAt < cutoff) {
      continue;
    }
    const key = normalizeEmail(a.ownerEmail);
    if (counts[key] === undefined) {
      continue;
    }
    counts[key] += 1;
  }
  return counts;
}

function buildBusyRangesByOwner(
  appointments: {
    ownerEmail: string;
    status: string;
    startAt: number;
    endAt: number;
  }[],
  from: number,
  to: number,
  pool: string[],
): Record<string, { start: number; end: number }[]> {
  const out: Record<string, { start: number; end: number }[]> = {};
  for (const e of pool) {
    out[e] = [];
  }
  for (const a of appointments) {
    if (!appointmentBlocksCalendar(a.status)) {
      continue;
    }
    if (a.startAt >= to || a.endAt <= from) {
      continue;
    }
    const key = normalizeEmail(a.ownerEmail);
    if (!out[key]) {
      continue;
    }
    out[key].push({ start: a.startAt, end: a.endAt });
  }
  return out;
}

function generateSlotsForCalendar(
  cal: {
    timezone: string;
    slotDurationMinutes: number;
    bufferMinutes: number;
    minNoticeMinutes: number;
    availability: unknown;
    ownerEmail: string;
    roundRobinPool?: string[] | undefined;
  },
  appointments: {
    ownerEmail: string;
    status: string;
    startAt: number;
    endAt: number;
    createdAt: number;
  }[],
  from: number,
  to: number,
  nowMs: number,
): SlotWithOwner[] {
  const availability = cal.availability as Record<
    string,
    { start: string; end: string }[]
  >;
  const pool = roundRobinPoolOrNull(cal);

  if (pool) {
    const counts = buildAppointmentCounts7d(appointments, nowMs, pool);
    const busyByOwner = buildBusyRangesByOwner(
      appointments,
      from,
      to,
      pool,
    );
    return generateSlots({
      from,
      to,
      timezone: cal.timezone,
      slotDurationMinutes: cal.slotDurationMinutes,
      bufferMinutes: cal.bufferMinutes,
      availability,
      minNoticeMinutes: cal.minNoticeMinutes,
      nowMs,
      roundRobin: {
        pool,
        busyRangesByOwner: busyByOwner,
        appointmentCounts7d: counts,
      },
    });
  }

  const busyRanges = appointments
    .filter((a) => appointmentBlocksCalendar(a.status))
    .filter((a) => a.startAt < to && a.endAt > from)
    .map((a) => ({ start: a.startAt, end: a.endAt }));

  return generateSlots({
    from,
    to,
    timezone: cal.timezone,
    slotDurationMinutes: cal.slotDurationMinutes,
    bufferMinutes: cal.bufferMinutes,
    availability,
    minNoticeMinutes: cal.minNoticeMinutes,
    nowMs,
    ownerEmail: normalizeEmail(cal.ownerEmail),
    busyRanges,
  });
}

function findBookableSlot(
  slots: SlotWithOwner[],
  startAt: number,
  endAt: number,
  ownerEmailFromClient: string | undefined,
): SlotWithOwner | null {
  const match = slots.find((s) => s.start === startAt && s.end === endAt);
  if (!match) {
    return null;
  }
  if (
    ownerEmailFromClient !== undefined &&
    ownerEmailFromClient.trim() !== ""
  ) {
    if (normalizeEmail(ownerEmailFromClient) !== match.ownerEmail) {
      return null;
    }
  }
  return match;
}

function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase();
}

async function findOrCreateBookingContact(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  displayName: string,
  emailRaw: string,
  phoneRaw: string | undefined,
): Promise<Id<"contacts">> {
  const emailNorm = emailRaw.trim().toLowerCase();
  if (!emailNorm.includes("@")) {
    throw new Error("Invalid email address.");
  }

  const existingEmail = await ctx.db
    .query("contacts")
    .withIndex("by_email", (q) => q.eq("email", emailNorm))
    .first();
  if (existingEmail) {
    if (existingEmail.workspaceId !== workspaceId) {
      throw new Error(
        "This email is already associated with another workspace.",
      );
    }
    return existingEmail._id;
  }

  if (phoneRaw?.trim()) {
    const e164 = toE164(phoneRaw.trim());
    if (e164) {
      const byPhone = await ctx.db
        .query("contacts")
        .withIndex("by_phoneE164", (q) => q.eq("phoneE164", e164))
        .first();
      if (byPhone) {
        if (byPhone.workspaceId !== workspaceId) {
          throw new Error("This phone number is already in use elsewhere.");
        }
        const patch: Record<string, unknown> = { updatedAt: Date.now() };
        if (!byPhone.email) {
          patch.email = emailNorm;
        }
        await ctx.db.patch(byPhone._id, patch);
        return byPhone._id;
      }
    }
  }

  const now = Date.now();
  let phone: string | undefined;
  let phoneE164: string | undefined;
  if (phoneRaw?.trim()) {
    const e164 = toE164(phoneRaw.trim());
    if (e164) {
      phone = phoneRaw.trim();
      phoneE164 = e164;
    }
  }

  return await ctx.db.insert("contacts", {
    displayName: displayName.trim(),
    email: emailNorm,
    interactionCount: 0,
    updatedAt: now,
    createdAt: now,
    workspaceId,
    firstSeenSource: "public_calendar_booking",
    ...(phone && phoneE164 ? { phone, phoneE164 } : {}),
  });
}


/**
 * Public calendar card (booking widget). No secrets.
 */
export const getPublicBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const s = normalizeSlug(slug);
    if (!s) {
      return null;
    }
    const cal = await ctx.db
      .query("calendars")
      .withIndex("by_slug", (q) => q.eq("slug", s))
      .first();
    if (!cal) {
      return null;
    }
    return {
      _id: cal._id,
      name: cal.name,
      slug: cal.slug,
      ownerName: cal.ownerName,
      ownerEmail: cal.ownerEmail,
      timezone: cal.timezone,
      slotDurationMinutes: cal.slotDurationMinutes,
    };
  },
});

/**
 * Returns bookable slot intervals for a calendar in [from, to) (Unix ms),
 * merging existing appointments as busy ranges (with calendar buffer).
 */
export const getSlots = query({
  args: {
    calendarId: v.id("calendars"),
    from: v.number(),
    to: v.number(),
  },
  handler: async (ctx, { calendarId, from, to }) => {
    const cal = await ctx.db.get(calendarId);
    if (!cal) {
      return null;
    }

    if (from >= to) {
      return { calendarId, slots: [] as SlotWithOwner[] };
    }

    const appointments = await ctx.db
      .query("appointments")
      .withIndex("by_calendarId_startAt", (q) => q.eq("calendarId", calendarId))
      .collect();

    const slots = generateSlotsForCalendar(
      cal,
      appointments,
      from,
      to,
      Date.now(),
    );

    return { calendarId, slots };
  },
});

/** Book a slot from the public page or API (unauthenticated). */
export const bookPublicAppointment = mutation({
  args: {
    calendarSlug: v.string(),
    startAt: v.number(),
    endAt: v.number(),
    /** Must match the slot’s `ownerEmail` from `getSlots` (round-robin). */
    ownerEmail: v.optional(v.string()),
    guestName: v.string(),
    guestEmail: v.string(),
    guestPhone: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const slug = normalizeSlug(args.calendarSlug);
    if (!slug || args.endAt <= args.startAt) {
      throw new Error("Invalid booking request.");
    }

    const cal = await ctx.db
      .query("calendars")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!cal) {
      throw new Error("Calendar not found.");
    }

    const pad = 2 * 86_400_000;
    const slotQueryFrom = args.startAt - pad;
    const slotQueryTo = args.endAt + pad;

    const appointments = await ctx.db
      .query("appointments")
      .withIndex("by_calendarId_startAt", (q) => q.eq("calendarId", cal._id))
      .collect();

    const now = Date.now();
    const slots = generateSlotsForCalendar(
      cal,
      appointments,
      slotQueryFrom,
      slotQueryTo,
      now,
    );

    const bookable = findBookableSlot(
      slots,
      args.startAt,
      args.endAt,
      args.ownerEmail,
    );
    if (!bookable) {
      if (
        slots.some((s) => s.start === args.startAt && s.end === args.endAt) &&
        args.ownerEmail?.trim()
      ) {
        throw new Error(
          "That time slot no longer matches the selected host. Refresh and try again.",
        );
      }
      throw new Error("That time slot is no longer available.");
    }

    const assigneeEmail = bookable.ownerEmail;

    for (const a of appointments) {
      if (!appointmentBlocksCalendar(a.status)) {
        continue;
      }
      if (normalizeEmail(a.ownerEmail) !== assigneeEmail) {
        continue;
      }
      if (a.startAt < args.endAt && a.endAt > args.startAt) {
        throw new Error("That time slot was just booked.");
      }
    }

    const contactId = await findOrCreateBookingContact(
      ctx,
      cal.workspaceId,
      args.guestName.trim(),
      args.guestEmail,
      args.guestPhone,
    );

    const appointmentId = await ctx.db.insert("appointments", {
      workspaceId: cal.workspaceId,
      calendarId: cal._id,
      contactId,
      ownerEmail: assigneeEmail,
      startAt: args.startAt,
      endAt: args.endAt,
      status: "booked",
      notes: args.notes?.trim() || undefined,
      createdAt: now,
    });

    await ctx.runMutation(internal.appointments.notifyAppointmentBooked, {
      workspaceId: cal.workspaceId,
      contactId,
      appointmentId: appointmentId as string,
      title: cal.name,
      startsAt: args.startAt,
      meta: { source: "public_booking", calendarSlug: cal.slug },
    });

    return {
      appointmentId,
      contactId,
      calendarId: cal._id,
      startAt: args.startAt,
      endAt: args.endAt,
      ownerEmail: assigneeEmail,
      calendarName: cal.name,
    };
  },
});

// —— Dashboard (default workspace) ——

const DEFAULT_WORKSPACE_SLUG = "default";

export const listForDefaultWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
      .unique();
    if (!ws) {
      return [];
    }
    const rows = await ctx.db
      .query("calendars")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", ws._id))
      .collect();
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    return rows;
  },
});

export const getDashboard = query({
  args: { calendarId: v.id("calendars") },
  handler: async (ctx, { calendarId }) => {
    const row = await ctx.db.get(calendarId);
    if (!row) {
      return null;
    }
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
      .unique();
    if (!ws || row.workspaceId !== ws._id) {
      return null;
    }
    return row;
  },
});

const defaultWeekdayAvailability = {
  mon: [{ start: "09:00", end: "17:00" }],
  tue: [{ start: "09:00", end: "17:00" }],
  wed: [{ start: "09:00", end: "17:00" }],
  thu: [{ start: "09:00", end: "17:00" }],
  fri: [{ start: "09:00", end: "17:00" }],
};

export const create = mutation({
  args: {
    name: v.string(),
    slug: v.string(),
    ownerName: v.string(),
    ownerEmail: v.string(),
    timezone: v.string(),
    slotDurationMinutes: v.number(),
    bufferMinutes: v.number(),
    minNoticeMinutes: v.number(),
    maxAdvanceDays: v.number(),
    availability: v.optional(jsonObject),
    roundRobinPool: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const now = Date.now();
    const slug = normalizeSlug(args.slug);
    if (!slug) {
      throw new Error("Slug is required.");
    }
    const exists = await ctx.db
      .query("calendars")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (exists) {
      throw new Error("That slug is already in use. Choose another.");
    }
    const availability =
      (args.availability as Record<string, { start: string; end: string }[]>) ??
      defaultWeekdayAvailability;

    const rr = args.roundRobinPool?.length
      ? normalizePoolEmails(args.roundRobinPool)
      : [];
    const id = await ctx.db.insert("calendars", {
      workspaceId,
      name: args.name.trim() || "Untitled calendar",
      slug,
      ownerName: args.ownerName.trim(),
      ownerEmail: args.ownerEmail.trim().toLowerCase(),
      timezone: args.timezone.trim() || "America/New_York",
      slotDurationMinutes: Math.max(5, Math.floor(args.slotDurationMinutes)),
      bufferMinutes: Math.max(0, Math.floor(args.bufferMinutes)),
      minNoticeMinutes: Math.max(0, Math.floor(args.minNoticeMinutes)),
      maxAdvanceDays: Math.max(1, Math.floor(args.maxAdvanceDays)),
      availability,
      ...(rr.length > 0 ? { roundRobinPool: rr } : {}),
      createdAt: now,
      updatedAt: now,
    });
    return id;
  },
});

export const update = mutation({
  args: {
    calendarId: v.id("calendars"),
    name: v.optional(v.string()),
    ownerName: v.optional(v.string()),
    ownerEmail: v.optional(v.string()),
    timezone: v.optional(v.string()),
    slotDurationMinutes: v.optional(v.number()),
    bufferMinutes: v.optional(v.number()),
    minNoticeMinutes: v.optional(v.number()),
    maxAdvanceDays: v.optional(v.number()),
    availability: v.optional(jsonObject),
    roundRobinPool: v.optional(v.array(v.string())),
    externalCalendars: v.optional(v.array(jsonObject)),
  },
  handler: async (ctx, { calendarId, ...patch }) => {
    const row = await ctx.db.get(calendarId);
    if (!row) {
      throw new Error("Calendar not found.");
    }
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    if (row.workspaceId !== workspaceId) {
      throw new Error("Calendar not found.");
    }
    const next: Record<string, unknown> = { updatedAt: Date.now() };
    if (patch.name !== undefined) {
      next.name = patch.name.trim() || row.name;
    }
    if (patch.ownerName !== undefined) {
      next.ownerName = patch.ownerName.trim();
    }
    if (patch.ownerEmail !== undefined) {
      next.ownerEmail = patch.ownerEmail.trim().toLowerCase();
    }
    if (patch.timezone !== undefined) {
      next.timezone = patch.timezone.trim();
    }
    if (patch.slotDurationMinutes !== undefined) {
      next.slotDurationMinutes = Math.max(
        5,
        Math.floor(patch.slotDurationMinutes),
      );
    }
    if (patch.bufferMinutes !== undefined) {
      next.bufferMinutes = Math.max(0, Math.floor(patch.bufferMinutes));
    }
    if (patch.minNoticeMinutes !== undefined) {
      next.minNoticeMinutes = Math.max(0, Math.floor(patch.minNoticeMinutes));
    }
    if (patch.maxAdvanceDays !== undefined) {
      next.maxAdvanceDays = Math.max(1, Math.floor(patch.maxAdvanceDays));
    }
    if (patch.availability !== undefined) {
      next.availability = patch.availability;
    }
    if (patch.roundRobinPool !== undefined) {
      const rr = normalizePoolEmails(patch.roundRobinPool);
      next.roundRobinPool = rr.length > 0 ? rr : undefined;
    }
    if (patch.externalCalendars !== undefined) {
      next.externalCalendars =
        patch.externalCalendars.length > 0 ? patch.externalCalendars : undefined;
    }
    await ctx.db.patch(calendarId, next);
  },
});

/** Booked appointments from now on, soonest first, for the dashboard schedule. */
export const listUpcomingAppointments = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const rows = await ctx.db.query("appointments").collect();
    const upcoming = rows
      .filter((a) => a.endAt >= now && a.status.toLowerCase() !== "canceled")
      .sort((a, b) => a.startAt - b.startAt)
      .slice(0, 50);
    return await Promise.all(
      upcoming.map(async (a) => {
        const cal = await ctx.db.get(a.calendarId);
        const contact = a.contactId ? await ctx.db.get(a.contactId) : null;
        return {
          _id: a._id,
          startAt: a.startAt,
          endAt: a.endAt,
          status: a.status,
          notes: a.notes ?? null,
          calendarName: cal?.name ?? "Calendar",
          timeZone: cal?.timezone ?? "America/New_York",
          contactId: a.contactId ?? null,
          contactName: contact?.displayName ?? null,
          bookedByCall: a.externalEventId?.startsWith("task:") ?? false,
        };
      }),
    );
  },
});

export const cancelAppointment = mutation({
  args: { appointmentId: v.id("appointments") },
  handler: async (ctx, { appointmentId }) => {
    const row = await ctx.db.get(appointmentId);
    if (!row) throw new Error("Appointment not found.");
    await ctx.db.patch(appointmentId, { status: "canceled" });
  },
});
