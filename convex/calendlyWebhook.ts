import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { emailFromRoutingAnswers, parseCalendlyWebhook } from "../lib/calendly";
import { resolveWebhookWorkspace, storeInvitee } from "./calendly";
import { toE164 } from "../lib/phone";

export const ingest = internalMutation({
  args: { rawJson: v.string() },
  handler: async (ctx, { rawJson }) => {
    let body: unknown;
    try {
      body = JSON.parse(rawJson) as unknown;
    } catch {
      return { ok: false as const, reason: "bad_json" as const };
    }
    const parsed = parseCalendlyWebhook(body);
    if (!parsed) return { ok: false as const, reason: "unparsed" as const };
    if (parsed.kind === "ignored") return { ok: true as const, ignored: true as const };

    const duplicate = await ctx.db
      .query("calendlyWebhookReceipts")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", parsed.idempotencyKey))
      .unique();
    if (duplicate) return { ok: true as const, duplicate: true as const };

    const workspaceId = await resolveWebhookWorkspace(ctx);
    const now = Date.now();

    if (parsed.kind === "invitee.created" || parsed.kind === "invitee.canceled") {
      await storeInvitee(ctx, workspaceId, parsed.invitee);
      await ctx.db.insert("calendlyWebhookReceipts", {
        workspaceId,
        idempotencyKey: parsed.idempotencyKey,
        event: parsed.kind,
        summary: `${parsed.invitee.name} · ${parsed.invitee.eventName}`.slice(0, 240),
        processedAt: now,
      });
      return { ok: true as const };
    }

    if (parsed.kind === "routing_form_submission.created") {
      const submission = parsed.submission;
      const email = emailFromRoutingAnswers(submission.answers);
      const lines = submission.answers.map((row) => `${row.question}: ${row.answer}`).join("\n");
      let contactId: string | null = null;
      if (email) {
        const matches = await ctx.db
          .query("contacts")
          .withIndex("by_email", (q) => q.eq("email", email))
          .collect();
        const existing = matches.find((row) => row.workspaceId === workspaceId);
        const linked = existing
          ? existing._id
          : await ctx.db.insert("contacts", {
              displayName: submission.submitter.slice(0, 120) || email,
              email,
              firstSeenSource: "calendly_routing",
              createdAt: now,
              updatedAt: now,
              workspaceId,
            });
        contactId = linked;
        await ctx.db.insert("notes", {
          contactId: linked,
          body: `Calendly routing form\n${lines}`.slice(0, 4000),
          author: "Calendly",
          createdAt: now,
          updatedAt: now,
          workspaceId,
        });
        const phoneLine = submission.answers.find((row) => /phone|mobile/i.test(row.question));
        const phone = phoneLine ? toE164(phoneLine.answer) : null;
        await ctx.db.insert("followUpCalls", {
          workspaceId,
          contactId: linked,
          reason: "routing_form",
          status: "needs_approval",
          scheduledFor: now,
          timeZone: "America/New_York",
          attemptCount: 0,
          maxAttempts: 3,
          ...(phone ? { phoneE164: phone } : {}),
          approved: false,
          outcomeNote: lines.slice(0, 500),
          createdAt: now,
          updatedAt: now,
        });
      }
      await ctx.db.insert("calendlyWebhookReceipts", {
        workspaceId,
        idempotencyKey: parsed.idempotencyKey,
        event: parsed.kind,
        summary: `Routing form from ${submission.submitter}`.slice(0, 240),
        processedAt: now,
      });
      return { ok: true as const, contactId };
    }

    return { ok: true as const, ignored: true as const };
  },
});
