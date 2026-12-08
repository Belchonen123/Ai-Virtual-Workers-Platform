import { internalMutation, internalQuery } from "./_generated/server";
import { mutation, query } from "./functions";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { callerWorkspaceId } from "./tenancy";
import { isValidTimeZone } from "../lib/schedule-time";
import { parseHm } from "../lib/calling-window";
import { clampMaxAttempts, DEFAULT_MAX_ATTEMPTS, DEFAULT_RETRY_MINUTES } from "../lib/follow-up-call";
import { record as recordAudit } from "./audit";
import { internal } from "./_generated/api";

export const DEFAULT_PERSONA =
  "Confirm who you are calling and why. Offer a time only if they want to meet. If they ask not to be called again, stop and record the opt-out.";

export const DEFAULT_SETTINGS = {
  outboundCallsEnabled: false,
  outreachSendEnabled: false,
  receivesCalendlyWebhooks: false,
  timeZone: "America/New_York",
  businessStart: "09:00",
  businessEnd: "17:00",
  callingDays: [1, 2, 3, 4, 5],
  maxAttempts: DEFAULT_MAX_ATTEMPTS,
  retryMinutes: [...DEFAULT_RETRY_MINUTES],
  personaName: "Avery",
  playbook: DEFAULT_PERSONA,
};

export function policyFromSettings(row: Doc<"virtualWorkerSettings"> | null) {
  return {
    timeZone: row?.timeZone || DEFAULT_SETTINGS.timeZone,
    businessStart: row?.businessStart || DEFAULT_SETTINGS.businessStart,
    businessEnd: row?.businessEnd || DEFAULT_SETTINGS.businessEnd,
    days: row?.callingDays?.length ? row.callingDays : DEFAULT_SETTINGS.callingDays,
    maxAttempts: clampMaxAttempts(row?.maxAttempts ?? DEFAULT_SETTINGS.maxAttempts),
    retryMinutes: row?.retryMinutes?.length ? row.retryMinutes : DEFAULT_SETTINGS.retryMinutes,
    outboundCallsEnabled: row?.outboundCallsEnabled === true,
    outreachSendEnabled: row?.outreachSendEnabled === true,
    defaultEventTypeUri: row?.defaultEventTypeUri ?? null,
    defaultWorkerId: row?.defaultWorkerId ?? null,
    personaName: row?.personaName || DEFAULT_SETTINGS.personaName,
    playbook: row?.playbook || DEFAULT_SETTINGS.playbook,
    receivesCalendlyWebhooks: row?.receivesCalendlyWebhooks === true,
    calendlyPollAt: row?.calendlyPollAt ?? null,
    calendlyPollStatus: row?.calendlyPollStatus ?? null,
    calendlyPollDetail: row?.calendlyPollDetail ?? null,
    calendlyPollWatermarkMs: row?.calendlyPollWatermarkMs ?? null,
  };
}

export const getForCurrent = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await callerWorkspaceId(ctx);
    if (!workspaceId) {
      return { workspaceId: null, ...policyFromSettings(null), configured: false };
    }
    const row = await ctx.db
      .query("virtualWorkerSettings")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .unique();
    return { workspaceId, ...policyFromSettings(row), configured: Boolean(row) };
  },
});

export const getForWorkspace = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const row = await ctx.db
      .query("virtualWorkerSettings")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .unique();
    return policyFromSettings(row);
  },
});

export const webhookWorkspaceId = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("virtualWorkerSettings").collect();
    const claimed = rows
      .filter((row) => row.receivesCalendlyWebhooks)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return claimed[0]?.workspaceId ?? null;
  },
});

function cleanDays(days: number[]): number[] {
  const unique = [...new Set(days.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))];
  return unique.length > 0 ? unique.sort((a, b) => a - b) : [...DEFAULT_SETTINGS.callingDays];
}

function cleanRetries(minutes: number[]): number[] {
  const cleaned = minutes
    .filter((minute) => Number.isFinite(minute) && minute >= 5 && minute <= 7 * 24 * 60)
    .slice(0, 6)
    .map((minute) => Math.floor(minute));
  return cleaned.length > 0 ? cleaned : [...DEFAULT_SETTINGS.retryMinutes];
}

export const save = mutation({
  args: {
    outboundCallsEnabled: v.boolean(),
    outreachSendEnabled: v.boolean(),
    timeZone: v.string(),
    businessStart: v.string(),
    businessEnd: v.string(),
    callingDays: v.array(v.number()),
    maxAttempts: v.number(),
    retryMinutes: v.array(v.number()),
    defaultEventTypeUri: v.optional(v.string()),
    defaultWorkerId: v.optional(v.id("workers")),
    personaName: v.string(),
    playbook: v.string(),
  },
  handler: async (ctx, args) => {
    if (!isValidTimeZone(args.timeZone)) throw new Error("Time zone is not recognized.");
    if (parseHm(args.businessStart) === null || parseHm(args.businessEnd) === null) {
      throw new Error("Business hours must look like 09:00.");
    }
    const personaName = args.personaName.trim().slice(0, 80);
    const playbook = args.playbook.trim().slice(0, 4000);
    if (!personaName) throw new Error("Persona name is required.");
    if (!playbook) throw new Error("Playbook is required.");
    if (args.defaultWorkerId) {
      const worker = await ctx.db.get(args.defaultWorkerId);
      if (!worker) throw new Error("That worker no longer exists.");
    }
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const existing = await ctx.db
      .query("virtualWorkerSettings")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .unique();
    const eventTypeUri = args.defaultEventTypeUri?.trim();
    const next = {
      workspaceId,
      outboundCallsEnabled: args.outboundCallsEnabled,
      outreachSendEnabled: args.outreachSendEnabled,
      receivesCalendlyWebhooks: existing?.receivesCalendlyWebhooks ?? false,
      timeZone: args.timeZone,
      businessStart: args.businessStart,
      businessEnd: args.businessEnd,
      callingDays: cleanDays(args.callingDays),
      maxAttempts: clampMaxAttempts(args.maxAttempts),
      retryMinutes: cleanRetries(args.retryMinutes),
      ...(eventTypeUri ? { defaultEventTypeUri: eventTypeUri } : {}),
      ...(args.defaultWorkerId ? { defaultWorkerId: args.defaultWorkerId } : {}),
      ...(existing?.calendlyPollWatermarkMs !== undefined
        ? { calendlyPollWatermarkMs: existing.calendlyPollWatermarkMs }
        : {}),
      ...(existing?.calendlyPollAt !== undefined ? { calendlyPollAt: existing.calendlyPollAt } : {}),
      ...(existing?.calendlyPollStatus ? { calendlyPollStatus: existing.calendlyPollStatus } : {}),
      ...(existing?.calendlyPollDetail ? { calendlyPollDetail: existing.calendlyPollDetail } : {}),
      personaName,
      playbook,
      updatedAt: Date.now(),
    };
    if (existing) {
      await ctx.db.replace(existing._id, next);
    } else {
      await ctx.db.insert("virtualWorkerSettings", next);
    }
    await recordAudit(ctx, {
      entity: "virtualWorker",
      entityId: workspaceId,
      action: "settings_saved",
      workspaceId,
      changes: {
        outboundCallsEnabled: { from: existing?.outboundCallsEnabled ?? false, to: args.outboundCallsEnabled },
        outreachSendEnabled: { from: existing?.outreachSendEnabled ?? false, to: args.outreachSendEnabled },
      },
    });
    return { workspaceId };
  },
});

export const claimCalendly = mutation({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const existing = await ctx.db
      .query("virtualWorkerSettings")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .unique();
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, { receivesCalendlyWebhooks: true, updatedAt: now });
    } else {
      await ctx.db.insert("virtualWorkerSettings", {
        workspaceId,
        ...DEFAULT_SETTINGS,
        receivesCalendlyWebhooks: true,
        updatedAt: now,
      });
    }
    await ctx.scheduler.runAfter(0, internal.virtualWorker.claimCalendlyInbox, { workspaceId });
    return { workspaceId };
  },
});

/** One Calendly token serves one workspace. The latest claim wins. */
export const claimCalendlyInbox = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const rows = await ctx.db.query("virtualWorkerSettings").collect();
    const now = Date.now();
    for (const row of rows) {
      const on = row.workspaceId === workspaceId;
      if (row.receivesCalendlyWebhooks !== on) {
        await ctx.db.patch(row._id, { receivesCalendlyWebhooks: on, updatedAt: now });
      }
    }
  },
});
