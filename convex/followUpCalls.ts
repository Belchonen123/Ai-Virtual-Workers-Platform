import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { mutation, query } from "./functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { record as recordAudit } from "./audit";
import { internal } from "./_generated/api";
import { toE164 } from "../lib/phone";
import { envFlagOn } from "../lib/calling-window";
import {
  bookingFollowUpTimes,
  clampMaxAttempts,
  gateFollowUpCall,
  isConnectedDisposition,
  mapDispositionToOutcome,
  parseActionItems,
  planAfterOutcome,
  queuePlanForDisposition,
  scoreLead,
  type FollowUpReason,
} from "../lib/follow-up-call";
import { policyFromSettings } from "./virtualWorker";

const OUTCOMES = [
  "no_answer",
  "voicemail",
  "failed",
  "connected",
  "not_interested",
  "wants_meeting",
  "opted_out",
  "booked",
] as const;

function contactOptedOut(contact: Doc<"contacts"> | null): boolean {
  if (!contact) return false;
  if (contact.optedOutCalls) return true;
  const tags = (contact.tags ?? []).map((tag) => tag.toLowerCase());
  return tags.includes("dnc") || tags.includes("do-not-call");
}

function phoneOf(contact: Doc<"contacts"> | null): string | null {
  if (!contact) return null;
  return toE164(contact.phoneE164) ?? toE164(contact.phone);
}

export async function refreshLeadScore(ctx: MutationCtx, contactId: Id<"contacts">): Promise<void> {
  const contact = await ctx.db.get(contactId);
  if (!contact) return;
  const bookings = await ctx.db
    .query("calendlyBookings")
    .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
    .collect();
  const queue = await ctx.db
    .query("followUpCalls")
    .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
    .collect();
  const calls = await ctx.db
    .query("callLogs")
    .withIndex("by_contactId_startedAt", (q) => q.eq("contactId", contactId))
    .collect();
  const scored = scoreLead({
    optedOut: contactOptedOut(contact),
    notInterested: queue.some((row) => row.lastOutcome === "not_interested"),
    bookingsActive: bookings.filter((row) => row.status === "active").length,
    bookingsCanceled: bookings.filter((row) => row.status === "canceled").length,
    connectedCalls: calls.filter((row) => isConnectedDisposition(row.disposition)).length,
    missedCalls: calls.filter((row) => row.disposition === "no_answer" || row.disposition === "voicemail" || row.disposition === "failed").length,
    wantsMeeting: queue.some((row) => row.wantsToMeet === true) || bookings.some((row) => row.status === "active"),
  });
  await ctx.db.patch(contactId, {
    leadScore: scored.score,
    leadScoreLabel: scored.label,
    updatedAt: Date.now(),
  });
}

async function settingsFor(ctx: MutationCtx, workspaceId: Id<"workspaces">) {
  const row = await ctx.db
    .query("virtualWorkerSettings")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
    .unique();
  return { row, policy: policyFromSettings(row) };
}

export async function ensureBookingFollowUps(
  ctx: MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    bookingId: Id<"calendlyBookings">;
    contactId?: Id<"contacts">;
    startAt: number;
    endAt: number;
    timeZone: string;
    phoneE164?: string;
    status: string;
  },
): Promise<void> {
  if (args.status === "canceled") {
    const rows = await ctx.db
      .query("followUpCalls")
      .withIndex("by_booking_reason", (q) => q.eq("bookingId", args.bookingId))
      .collect();
    const now = Date.now();
    for (const row of rows) {
      if (row.status === "needs_approval" || row.status === "queued" || row.status === "paused_disabled") {
        await ctx.db.patch(row._id, { status: "canceled", holdReason: "Booking canceled", updatedAt: now });
      }
    }
    return;
  }
  const { policy } = await settingsFor(ctx, args.workspaceId);
  const plans = bookingFollowUpTimes(args.startAt, args.endAt, args.timeZone || policy.timeZone, Date.now());
  const now = Date.now();
  for (const plan of plans) {
    const existing = await ctx.db
      .query("followUpCalls")
      .withIndex("by_booking_reason", (q) => q.eq("bookingId", args.bookingId).eq("reason", plan.reason))
      .first();
    if (existing) continue;
    await ctx.db.insert("followUpCalls", {
      workspaceId: args.workspaceId,
      bookingId: args.bookingId,
      contactId: args.contactId,
      workerId: policy.defaultWorkerId ?? undefined,
      reason: plan.reason,
      status: "needs_approval",
      scheduledFor: plan.scheduledFor,
      timeZone: args.timeZone || policy.timeZone,
      attemptCount: 0,
      maxAttempts: policy.maxAttempts,
      phoneE164: args.phoneE164,
      approved: false,
      createdAt: now,
      updatedAt: now,
    });
  }
}

export const listQueue = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("followUpCalls").withIndex("by_status_scheduledFor").order("desc").take(200);
    const ordered = [...rows].sort((a, b) => a.scheduledFor - b.scheduledFor);
    return await Promise.all(
      ordered.slice(0, 100).map(async (row) => {
        const contact = row.contactId ? await ctx.db.get(row.contactId) : null;
        return {
          ...row,
          contactName: contact?.displayName ?? null,
          optedOutCalls: contactOptedOut(contact),
        };
      }),
    );
  },
});

export const listDrafts = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("outreachDrafts").order("desc").take(100);
    return rows;
  },
});

export const scheduleManual = mutation({
  args: {
    contactId: v.id("contacts"),
    scheduledFor: v.number(),
    reason: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    if (!contact) throw new Error("Contact not found");
    const workspaceId = contact.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx, contact));
    const { policy } = await settingsFor(ctx, workspaceId);
    const reason: FollowUpReason = args.reason === "callback" ? "callback" : "manual";
    const now = Date.now();
    const id = await ctx.db.insert("followUpCalls", {
      workspaceId,
      contactId: contact._id,
      workerId: policy.defaultWorkerId ?? undefined,
      reason,
      status: "needs_approval",
      scheduledFor: args.scheduledFor,
      timeZone: policy.timeZone,
      attemptCount: 0,
      maxAttempts: policy.maxAttempts,
      phoneE164: phoneOf(contact) ?? undefined,
      approved: false,
      outcomeNote: args.note?.trim().slice(0, 500) || undefined,
      createdAt: now,
      updatedAt: now,
    });
    await recordAudit(ctx, {
      entity: "followUpCall",
      entityId: id,
      action: "scheduled",
      workspaceId,
    });
    return id;
  },
});

export const approve = mutation({
  args: { followUpCallId: v.id("followUpCalls") },
  handler: async (ctx, { followUpCallId }) => {
    const row = await ctx.db.get(followUpCallId);
    if (!row) throw new Error("Follow-up call not found");
    if (row.status === "completed" || row.status === "canceled" || row.status === "capped") {
      throw new Error("This follow-up is already finished.");
    }
    const now = Date.now();
    await ctx.db.patch(followUpCallId, {
      approved: true,
      status: "queued",
      scheduledFor: Math.max(row.scheduledFor, now),
      holdReason: undefined,
      updatedAt: now,
    });
    await recordAudit(ctx, {
      entity: "followUpCall",
      entityId: followUpCallId,
      action: "approved",
      workspaceId: row.workspaceId,
    });
    return followUpCallId;
  },
});

export const cancel = mutation({
  args: { followUpCallId: v.id("followUpCalls") },
  handler: async (ctx, { followUpCallId }) => {
    const row = await ctx.db.get(followUpCallId);
    if (!row) throw new Error("Follow-up call not found");
    await ctx.db.patch(followUpCallId, { status: "canceled", updatedAt: Date.now() });
    return followUpCallId;
  },
});

export const setCallOptOut = mutation({
  args: { contactId: v.id("contacts"), optedOut: v.boolean() },
  handler: async (ctx, { contactId, optedOut }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) throw new Error("Contact not found");
    const now = Date.now();
    await ctx.db.patch(contactId, {
      optedOutCalls: optedOut,
      optedOutAt: now,
      optOutReason: optedOut ? "manual" : "manual_opt_in",
      updatedAt: now,
    });
    if (optedOut) {
      const rows = await ctx.db
        .query("followUpCalls")
        .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
        .collect();
      for (const row of rows) {
        if (row.status === "queued" || row.status === "needs_approval" || row.status === "paused_disabled") {
          await ctx.db.patch(row._id, {
            status: "skipped",
            lastOutcome: "opted_out",
            holdReason: "Do not call",
            updatedAt: now,
          });
        }
      }
    }
    await refreshLeadScore(ctx, contactId);
    await recordAudit(ctx, {
      entity: "contact",
      entityId: contactId,
      action: optedOut ? "call_opt_out" : "call_opt_in",
      workspaceId: contact.workspaceId,
    });
    return { optedOut };
  },
});

export const recordOutcome = mutation({
  args: {
    followUpCallId: v.id("followUpCalls"),
    outcome: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { followUpCallId, outcome, note }) => {
    const row = await ctx.db.get(followUpCallId);
    if (!row) throw new Error("Follow-up call not found");
    const normalized = outcome.trim().toLowerCase();
    if (!(OUTCOMES as readonly string[]).includes(normalized)) {
      throw new Error("Unknown outcome.");
    }
    const { policy } = await settingsFor(ctx, row.workspaceId);
    const attemptCount = Math.max(row.attemptCount, normalized === "no_answer" || normalized === "voicemail" || normalized === "failed" ? 1 : row.attemptCount);
    const plan = planAfterOutcome({
      outcome: normalized,
      note: note ?? "",
      attemptCount,
      maxAttempts: row.maxAttempts,
      retryMinutes: policy.retryMinutes,
      nowMs: Date.now(),
      policy: {
        timeZone: row.timeZone || policy.timeZone,
        businessStart: policy.businessStart,
        businessEnd: policy.businessEnd,
        days: policy.days,
      },
    });
    const now = Date.now();
    const noteText = note?.trim().slice(0, 500);
    if (plan.status === "queued") {
      await ctx.db.patch(followUpCallId, {
        status: "queued",
        approved: true,
        scheduledFor: plan.scheduledFor,
        lastOutcome: normalized,
        outcomeNote: noteText,
        attemptCount,
        updatedAt: now,
      });
    } else if (plan.status === "capped") {
      await ctx.db.patch(followUpCallId, {
        status: "capped",
        lastOutcome: normalized,
        outcomeNote: noteText,
        attemptCount,
        holdReason: "Attempt cap reached",
        updatedAt: now,
      });
    } else if (plan.status === "skipped") {
      await ctx.db.patch(followUpCallId, {
        status: "skipped",
        lastOutcome: "opted_out",
        outcomeNote: noteText,
        holdReason: "Do not call",
        updatedAt: now,
      });
      if (row.contactId) {
        await ctx.db.patch(row.contactId, { optedOutCalls: true, optOutReason: "call_outcome", optedOutAt: now, updatedAt: now });
      }
    } else {
      await ctx.db.patch(followUpCallId, {
        status: "completed",
        lastOutcome: normalized,
        outcomeNote: noteText,
        wantsToMeet: plan.wantsToMeet,
        updatedAt: now,
      });
      if (plan.offerLink) {
        await ctx.scheduler.runAfter(0, internal.calendlyActions.createSchedulingOffer, { followUpCallId });
      }
    }
    if (row.contactId) await refreshLeadScore(ctx, row.contactId);
    await recordAudit(ctx, {
      entity: "followUpCall",
      entityId: followUpCallId,
      action: "outcome",
      workspaceId: row.workspaceId,
      changes: { outcome: { from: row.lastOutcome ?? null, to: normalized } },
    });
    return { status: plan.status };
  },
});

export const reviewDraft = mutation({
  args: {
    draftId: v.id("outreachDrafts"),
    decision: v.union(v.literal("approved"), v.literal("rejected")),
  },
  handler: async (ctx, { draftId, decision }) => {
    const row = await ctx.db.get(draftId);
    if (!row) throw new Error("Draft not found");
    await ctx.db.patch(draftId, { status: decision, updatedAt: Date.now() });
    await recordAudit(ctx, {
      entity: "outreachDraft",
      entityId: draftId,
      action: decision,
      workspaceId: row.workspaceId,
    });
    return { status: decision, sent: false as const };
  },
});

export const createTasksFromSummary = mutation({
  args: { contactId: v.id("contacts"), text: v.string() },
  handler: async (ctx, { contactId, text }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) throw new Error("Contact not found");
    const items = parseActionItems(text);
    if (items.length === 0) return { created: 0 };
    const workspaceId = contact.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx, contact));
    const now = Date.now();
    for (const [index, title] of items.entries()) {
      await ctx.db.insert("followUps", {
        contactId,
        title,
        dueAt: now + (index + 1) * 86_400_000,
        priority: "normal",
        createdAt: now,
        workspaceId,
      });
    }
    return { created: items.length };
  },
});

export const releasePaused = mutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("followUpCalls")
      .withIndex("by_status_scheduledFor", (q) => q.eq("status", "paused_disabled"))
      .take(50);
    const now = Date.now();
    for (const row of rows) {
      await ctx.db.patch(row._id, {
        status: row.approved ? "queued" : "needs_approval",
        scheduledFor: Math.max(row.scheduledFor, now),
        holdReason: undefined,
        updatedAt: now,
      });
    }
    return { released: rows.length };
  },
});

export const listDue = internalQuery({
  args: { now: v.number(), limit: v.number() },
  handler: async (ctx, { now, limit }) => {
    const rows = await ctx.db
      .query("followUpCalls")
      .withIndex("by_status_scheduledFor", (q) => q.eq("status", "queued").lte("scheduledFor", now))
      .take(Math.min(limit, 20));
    const callsEnabledEnv = envFlagOn(process.env.FOLLOW_UP_CALLS_ENABLED);
    const out = [];
    for (const row of rows) {
      const contact = row.contactId ? await ctx.db.get(row.contactId) : null;
      const settings = await ctx.db
        .query("virtualWorkerSettings")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", row.workspaceId))
        .unique();
      const policy = policyFromSettings(settings);
      const workerId = row.workerId ?? policy.defaultWorkerId;
      const worker = workerId ? await ctx.db.get(workerId) : null;
      out.push({
        id: row._id,
        workspaceId: row.workspaceId,
        contactId: row.contactId ?? null,
        reason: row.reason,
        status: row.status,
        approved: row.approved,
        attemptCount: row.attemptCount,
        maxAttempts: row.maxAttempts,
        scheduledFor: row.scheduledFor,
        phone: row.phoneE164 ?? phoneOf(contact),
        optedOut: contactOptedOut(contact),
        workerId: worker?._id ?? null,
        retellAgentId: worker?.retellAgentId ?? null,
        callsEnabled: callsEnabledEnv && policy.outboundCallsEnabled,
        policy: {
          timeZone: row.timeZone || policy.timeZone,
          businessStart: policy.businessStart,
          businessEnd: policy.businessEnd,
          days: policy.days,
        },
        personaName: policy.personaName,
        playbook: policy.playbook.slice(0, 300),
      });
    }
    return out;
  },
});

export const pauseDueBecauseDisabled = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const rows = await ctx.db
      .query("followUpCalls")
      .withIndex("by_status_scheduledFor", (q) => q.eq("status", "queued").lte("scheduledFor", now))
      .take(40);
    for (const row of rows) {
      await ctx.db.patch(row._id, {
        status: "paused_disabled",
        holdReason: "Outbound calls are off. Set the workspace switch and FOLLOW_UP_CALLS_ENABLED=1 before anything dials.",
        updatedAt: now,
      });
    }
    return rows.length;
  },
});

export const applyProcessorDecision = internalMutation({
  args: {
    followUpCallId: v.id("followUpCalls"),
    decision: v.string(),
    until: v.optional(v.number()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.followUpCallId);
    if (!row || row.status !== "queued") return;
    const now = Date.now();
    if (args.decision === "needs_approval") {
      await ctx.db.patch(row._id, { status: "needs_approval", approved: false, updatedAt: now });
      return;
    }
    if (args.decision === "defer" && args.until) {
      await ctx.db.patch(row._id, { scheduledFor: args.until, holdReason: args.reason, updatedAt: now });
      return;
    }
    if (args.decision === "cap") {
      await ctx.db.patch(row._id, { status: "capped", holdReason: "Attempt cap reached", updatedAt: now });
      return;
    }
    if (args.decision === "pause_disabled") {
      await ctx.db.patch(row._id, {
        status: "paused_disabled",
        holdReason: "The workspace outbound-call switch is off.",
        updatedAt: now,
      });
      return;
    }
    if (args.decision === "skip") {
      await ctx.db.patch(row._id, { status: "skipped", holdReason: args.reason, lastOutcome: args.reason, updatedAt: now });
    }
  },
});

export const markDialing = internalMutation({
  args: {
    followUpCallId: v.id("followUpCalls"),
    taskId: v.id("tasks"),
    retellCallId: v.string(),
    workerId: v.id("workers"),
    phoneE164: v.string(),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.followUpCallId);
    if (!row) return;
    await ctx.db.patch(row._id, {
      status: "dialing",
      taskId: args.taskId,
      retellCallId: args.retellCallId,
      workerId: args.workerId,
      phoneE164: args.phoneE164,
      attemptCount: row.attemptCount + 1,
      holdReason: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const markDialHeld = internalMutation({
  args: { followUpCallId: v.id("followUpCalls"), reason: v.string() },
  handler: async (ctx, { followUpCallId, reason }) => {
    const row = await ctx.db.get(followUpCallId);
    if (!row) return;
    await ctx.db.patch(followUpCallId, {
      status: "queued",
      scheduledFor: Date.now() + 15 * 60 * 1000,
      holdReason: reason.slice(0, 300),
      updatedAt: Date.now(),
    });
  },
});

export const enqueueFromCallDisposition = internalMutation({
  args: {
    taskId: v.id("tasks"),
    contactId: v.optional(v.id("contacts")),
    disposition: v.string(),
    summary: v.string(),
  },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task) return;
    if (task.triggerSource === "follow_up_call") {
      const queue = await ctx.db
        .query("followUpCalls")
        .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
        .first();
      if (!queue) return;
      const outcome = mapDispositionToOutcome(args.disposition, args.summary);
      const { policy } = await settingsFor(ctx, queue.workspaceId);
      const plan = planAfterOutcome({
        outcome,
        note: args.summary,
        attemptCount: Math.max(queue.attemptCount, 1),
        maxAttempts: queue.maxAttempts,
        retryMinutes: policy.retryMinutes,
        nowMs: Date.now(),
        policy: {
          timeZone: queue.timeZone || policy.timeZone,
          businessStart: policy.businessStart,
          businessEnd: policy.businessEnd,
          days: policy.days,
        },
      });
      const now = Date.now();
      if (plan.status === "queued") {
        await ctx.db.patch(queue._id, {
          status: "queued",
          approved: true,
          scheduledFor: plan.scheduledFor,
          lastOutcome: outcome,
          outcomeNote: args.summary.slice(0, 500),
          updatedAt: now,
        });
      } else if (plan.status === "capped") {
        await ctx.db.patch(queue._id, { status: "capped", lastOutcome: outcome, holdReason: "Attempt cap reached", updatedAt: now });
      } else if (plan.status === "skipped") {
        await ctx.db.patch(queue._id, { status: "skipped", lastOutcome: "opted_out", updatedAt: now });
      } else {
        await ctx.db.patch(queue._id, {
          status: "completed",
          lastOutcome: outcome,
          outcomeNote: args.summary.slice(0, 500),
          wantsToMeet: plan.wantsToMeet,
          updatedAt: now,
        });
        if (plan.offerLink) {
          await ctx.scheduler.runAfter(0, internal.calendlyActions.createSchedulingOffer, { followUpCallId: queue._id });
        }
      }
      if (queue.contactId) await refreshLeadScore(ctx, queue.contactId);
      return;
    }

    const contactId = args.contactId;
    if (!contactId) return;
    const plan = queuePlanForDisposition(args.disposition, args.summary);
    if (plan.kind === "none") return;
    const existing = await ctx.db
      .query("followUpCalls")
      .withIndex("by_sourceTaskId", (q) => q.eq("sourceTaskId", args.taskId))
      .first();
    if (existing) return;
    const contact = await ctx.db.get(contactId);
    if (!contact) return;
    const workspaceId = task.workspaceId ?? contact.workspaceId;
    if (!workspaceId) return;
    if (plan.kind === "offer_link") {
      const now = Date.now();
      const id = await ctx.db.insert("followUpCalls", {
        workspaceId,
        contactId,
        sourceTaskId: args.taskId,
        workerId: task.workerId,
        reason: "callback",
        status: "completed",
        scheduledFor: now,
        timeZone: "America/New_York",
        attemptCount: 0,
        maxAttempts: clampMaxAttempts(3),
        phoneE164: phoneOf(contact) ?? undefined,
        approved: false,
        wantsToMeet: true,
        lastOutcome: "wants_meeting",
        outcomeNote: args.summary.slice(0, 500),
        createdAt: now,
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(0, internal.calendlyActions.createSchedulingOffer, { followUpCallId: id });
      await refreshLeadScore(ctx, contactId);
      return;
    }
    const { policy } = await settingsFor(ctx, workspaceId);
    const now = Date.now();
    await ctx.db.insert("followUpCalls", {
      workspaceId,
      contactId,
      sourceTaskId: args.taskId,
      workerId: task.workerId,
      reason: plan.reason,
      status: "needs_approval",
      scheduledFor: now,
      timeZone: policy.timeZone,
      attemptCount: 0,
      maxAttempts: policy.maxAttempts,
      phoneE164: phoneOf(contact) ?? undefined,
      approved: false,
      outcomeNote: args.summary.slice(0, 500),
      createdAt: now,
      updatedAt: now,
    });
    await refreshLeadScore(ctx, contactId);
  },
});

export const sweepBookings = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const week = 7 * 86_400_000;
    const workspaces = await ctx.db.query("workspaces").collect();
    for (const workspace of workspaces) {
      const bookings = await ctx.db
        .query("calendlyBookings")
        .withIndex("by_workspace_start", (q) =>
          q.eq("workspaceId", workspace._id).gte("startAt", now - week).lte("startAt", now + week),
        )
        .take(80);
      for (const booking of bookings) {
        if (booking.status === "active" && booking.startAt + 15 * 60 * 1000 < now && booking.contactId) {
          const logs = await ctx.db
            .query("callLogs")
            .withIndex("by_contactId_startedAt", (q) => q.eq("contactId", booking.contactId))
            .collect();
          const showed = logs.some((log) => {
            const at = log.startedAt ?? log.createdAt;
            return at >= booking.startAt - 10 * 60 * 1000 && at <= booking.endAt + 30 * 60 * 1000 && isConnectedDisposition(log.disposition);
          });
          if (showed) continue;
        }
        await ensureBookingFollowUps(ctx, {
          workspaceId: booking.workspaceId,
          bookingId: booking._id,
          contactId: booking.contactId,
          startAt: booking.startAt,
          endAt: booking.endAt,
          timeZone: booking.timezone,
          phoneE164: booking.inviteePhone,
          status: booking.status,
        });
      }
    }
  },
});

export const loadForOffer = internalQuery({
  args: { followUpCallId: v.id("followUpCalls") },
  handler: async (ctx, { followUpCallId }) => {
    const row = await ctx.db.get(followUpCallId);
    if (!row) return null;
    const contact = row.contactId ? await ctx.db.get(row.contactId) : null;
    const settings = await ctx.db
      .query("virtualWorkerSettings")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", row.workspaceId))
      .unique();
    const policy = policyFromSettings(settings);
    const eventTypes = await ctx.db
      .query("calendlyEventTypes")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", row.workspaceId))
      .collect();
    const chosen =
      eventTypes.find((type) => type.calendlyUri === policy.defaultEventTypeUri && type.active) ??
      eventTypes.find((type) => type.active) ??
      null;
    const drafts = row.contactId
      ? await ctx.db
          .query("outreachDrafts")
          .withIndex("by_contactId", (q) => q.eq("contactId", row.contactId))
          .collect()
      : [];
    return {
      row,
      contactName: contact?.displayName ?? "there",
      personaName: policy.personaName,
      eventTypeUri: chosen?.calendlyUri ?? null,
      schedulingUrl: chosen?.schedulingUrl ?? null,
      alreadyDrafted: drafts.some((draft) => draft.followUpCallId === followUpCallId),
    };
  },
});

/** Used by the processor so the pure gate stays the only decision. */
export function decide(item: {
  status: string;
  approved: boolean;
  callsEnabled: boolean;
  optedOut: boolean;
  phone: string | null;
  workerId: Id<"workers"> | null;
  attemptCount: number;
  maxAttempts: number;
  nowMs: number;
  scheduledFor: number;
  policy: { timeZone: string; businessStart: string; businessEnd: string; days: number[] };
}) {
  return gateFollowUpCall({
    status: item.status,
    approved: item.approved,
    callsEnabled: item.callsEnabled,
    optedOut: item.optedOut,
    phone: item.phone,
    hasWorker: Boolean(item.workerId),
    attemptCount: item.attemptCount,
    maxAttempts: item.maxAttempts,
    nowMs: item.nowMs,
    scheduledFor: item.scheduledFor,
    policy: item.policy,
  });
}
