import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { query } from "./functions";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";

const suggestionActionValidator = v.union(
  v.literal("send_sms"),
  v.literal("schedule_call"),
  v.literal("send_email"),
  v.literal("wait"),
  v.literal("escalate"),
);

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Build CRM context for Claude (internal — invoked from the Node action). */
export const buildContextBundle = internalQuery({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact || contact.archived) {
      return null;
    }

    const workspaceId = contact.workspaceId;
    if (!workspaceId) {
      return null;
    }

    const workspace = await ctx.db.get(workspaceId);
    const guidance =
      workspace?.aiNextActionGuidance?.trim() ||
      "Use a professional, helpful tone. Prioritize revenue and customer experience.";

    const calls = await ctx.db
      .query("callLogs")
      .withIndex("by_contactId_startedAt", (q) => q.eq("contactId", contactId))
      .collect();
    const lastCall = calls.reduce(
      (best, log) => {
        const at = log.endedAt ?? log.startedAt ?? log.createdAt;
        if (!best || at > best.at) {
          return {
            at,
            disposition: log.disposition,
            summary: log.summary ?? null,
          };
        }
        return best;
      },
      null as {
        at: number;
        disposition: string;
        summary: string | null;
      } | null,
    );

    const messages = await ctx.db
      .query("inboxMessages")
      .withIndex("by_contactId_createdAt", (q) => q.eq("contactId", contactId))
      .order("desc")
      .take(5);

    const followUps = await ctx.db
      .query("followUps")
      .withIndex("by_contactId_dueAt", (q) => q.eq("contactId", contactId))
      .collect();
    const openFollowUps = followUps.filter((f) => f.completedAt === undefined);

    const dealMap = new Map<Id<"deals">, Doc<"deals">>();

    if (contact.customerId) {
      const forCustomer = await ctx.db
        .query("deals")
        .withIndex("by_customerId", (q) =>
          q.eq("customerId", contact.customerId!),
        )
        .collect();
      for (const d of forCustomer) {
        dealMap.set(d._id, d);
      }
    }
    const forPrimary = await ctx.db
      .query("deals")
      .filter((q) => q.eq(q.field("primaryContactId"), contactId))
      .collect();
    for (const d of forPrimary) {
      dealMap.set(d._id, d);
    }
    const deals = [...dealMap.values()].sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );

    const appts = await ctx.db
      .query("appointments")
      .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
      .collect();
    const now = Date.now();
    const upcomingAppointments = appts.filter(
      (a) =>
        (a.status === "booked" || a.status === "rescheduled") &&
        a.startAt > now,
    );

    const messageLines = messages
      .slice()
      .reverse()
      .map((m) => {
        const body =
          m.textBody?.trim() ||
          (m.htmlBody ? stripHtml(m.htmlBody) : "") ||
          "(no body)";
        const sub = m.subject?.trim() ? ` subj="${m.subject.trim()}"` : "";
        return `- [${m.createdAt}] ${m.channel} ${m.direction}${sub}: ${body.slice(0, 500)}`;
      });

    const dealLines = deals.slice(0, 5).map((d) => {
      const val =
        d.value != null ? ` value=${d.value} ${d.currency ?? "USD"}` : "";
      return `- ${d.title} | stage=${d.stage}${val} | updated=${d.updatedAt}`;
    });

    const fuLines = openFollowUps
      .slice()
      .sort((a, b) => a.dueAt - b.dueAt)
      .slice(0, 8)
      .map(
        (f) =>
          `- "${f.title}" due=${f.dueAt} priority=${f.priority ?? "—"} overdue=${f.dueAt < now}`,
      );

    const apptLines = upcomingAppointments
      .slice()
      .sort((a, b) => a.startAt - b.startAt)
      .map(
        (a) =>
          `- ${a.status} start=${a.startAt} end=${a.endAt} notes=${a.notes ?? "—"}`,
      );

    const lastInteractionAt = Math.max(
      contact.updatedAt,
      contact.lastCallAt ?? 0,
      messages[0]?.createdAt ?? 0,
      lastCall?.at ?? 0,
    );
    const msSinceInteraction = now - lastInteractionAt;

    const contextText = [
      `Contact: ${contact.displayName}`,
      `Email: ${contact.email ?? "—"} | Phone: ${contact.phone ?? contact.phoneE164 ?? "—"}`,
      `Lead stage: ${contact.leadStage ?? "—"}`,
      `Tags: ${(contact.tags ?? []).join(", ") || "—"}`,
      `Notes: ${contact.notes?.trim() || "—"}`,
      `First seen: ${contact.firstSeenSource ?? "—"}`,
      `Opt-outs: SMS=${contact.optedOutSms === true ? "yes" : "no"} Email=${contact.optedOutEmail === true ? "yes" : "no"}`,
      `lastCallAt: ${contact.lastCallAt ?? "—"} disposition: ${contact.lastCallDisposition ?? "—"} summary: ${contact.lastCallSummary ?? "—"}`,
      lastCall
        ? `Latest call log: at=${lastCall.at} disposition=${lastCall.disposition} summary=${lastCall.summary ?? "—"}`
        : "Latest call log: (none)",
      `Ms since last interaction (approx): ${msSinceInteraction}`,
      `Open follow-ups:\n${fuLines.length ? fuLines.join("\n") : "(none)"}`,
      `Deals:\n${dealLines.length ? dealLines.join("\n") : "(none)"}`,
      `Upcoming appointments:\n${apptLines.length ? apptLines.join("\n") : "(none)"}`,
      `Last ${messages.length} messages (oldest first in list):\n${messageLines.length ? messageLines.join("\n") : "(none)"}`,
      `customFields: ${JSON.stringify(contact.customFields ?? {})}`,
    ].join("\n");

    const preferSonnet =
      (contact.lastCallDisposition ?? "").toLowerCase() === "objection" ||
      (lastCall?.disposition ?? "").toLowerCase() === "objection";

    return {
      workspaceId,
      contextText,
      guidance,
      preferSonnet,
    };
  },
});

export const upsertSuggestion = internalMutation({
  args: {
    contactId: v.id("contacts"),
    workspaceId: v.id("workspaces"),
    validUntil: v.number(),
    generatedAt: v.number(),
    action: suggestionActionValidator,
    reason: v.string(),
    draftBody: v.optional(v.string()),
    draftSubject: v.optional(v.string()),
    model: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("contactAiSuggestions")
      .withIndex("by_contactId", (q) => q.eq("contactId", args.contactId))
      .first();

    const row = {
      contactId: args.contactId,
      workspaceId: args.workspaceId,
      validUntil: args.validUntil,
      generatedAt: args.generatedAt,
      action: args.action,
      reason: args.reason,
      draftBody: args.draftBody,
      draftSubject: args.draftSubject,
      model: args.model,
    };

    if (existing) {
      await ctx.db.patch(existing._id, row);
      return existing._id;
    }
    return await ctx.db.insert("contactAiSuggestions", row);
  },
});

export async function loadCachedSuggestion(
  ctx: QueryCtx,
  contactId: Id<"contacts">,
) {
  const row = await ctx.db
    .query("contactAiSuggestions")
    .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
    .first();
  if (!row || row.validUntil <= Date.now()) {
    return null;
  }
  return {
    action: row.action,
    reason: row.reason,
    draftBody: row.draftBody,
    draftSubject: row.draftSubject,
    model: row.model,
    validUntil: row.validUntil,
    generatedAt: row.generatedAt,
  };
}

export const getCachedInternal = internalQuery({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    return await loadCachedSuggestion(ctx, contactId);
  },
});

export const getCached = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    return await loadCachedSuggestion(ctx, contactId);
  },
});
