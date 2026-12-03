"use node";

import { v } from "convex/values";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action } from "./_generated/server";
import {
  DEMO_NOTICE,
  deliveryDecision,
  escapeHtml,
  isValidEmail,
  normalizePhone,
  parseAllowlist,
  resolveFollowUpMode,
} from "../lib/follow-up";
import { formatInZone, nextBusinessMorning, zonedLocalToUtcMs } from "../lib/schedule-time";

export type ConfirmResult = { ok: boolean; message: string; href?: string };

const DEMO_FROM = "Actualizer demo <onboarding@resend.dev>";

/**
 * Runs one action the user confirmed in the command center.
 *
 * Calls and emails obey the same demo rule as post-call follow-ups: in demo mode
 * only numbers and addresses on POST_CALL_FOLLOW_UP_DEMO_ALLOWLIST are contacted.
 */
export const confirmProposal = action({
  args: {
    kind: v.union(
      v.literal("call"),
      v.literal("browser_task"),
      v.literal("email"),
      v.literal("appointment"),
      v.literal("follow_up"),
      v.literal("create_worker"),
    ),
    args: v.record(v.string(), v.string()),
  },
  handler: async (ctx, { kind, args }): Promise<ConfirmResult> => {
    const mode = resolveFollowUpMode(process.env.POST_CALL_FOLLOW_UP_MODE);
    const allowlist = parseAllowlist(process.env.POST_CALL_FOLLOW_UP_DEMO_ALLOWLIST);
    const demo = mode !== "live";
    const ws = await ctx.runQuery(api.workspaces.current, {});
    if (!ws) return { ok: false, message: "Your workspace is still being set up. Try again in a moment." };
    // A contact id only counts if the caller can actually see that contact.
    const contactId =
      args.contactId && (await ctx.runQuery(api.contacts.detail, { contactId: args.contactId as Id<"contacts"> }))
        ? (args.contactId as Id<"contacts">)
        : undefined;

    try {
      switch (kind) {
        case "call": {
          const phone = normalizePhone(args.phone);
          if (!phone) return { ok: false, message: "That does not look like a phone number." };
          // Checked read: returns null for a worker outside the caller's workspace.
          const worker = await ctx.runQuery(api.workers.get, { id: args.workerId as Id<"workers"> });
          if (!worker || worker.type.toLowerCase() !== "voice") {
            return { ok: false, message: "Pick a voice worker for a call." };
          }
          const allowed = deliveryDecision({ mode, allowlist, recipient: phone });
          if (!allowed.send) {
            return { ok: false, message: "Demo mode: calls only go to numbers on the demo allowlist." };
          }
          const started = await ctx.runAction(api.outboundCalls.startOutboundRetellCall, {
            workerId: worker._id,
            toNumber: phone,
          });
          return { ok: true, message: `Calling ${phone} with ${worker.name}.`, href: `/dashboard/calls/live/${started.retellCallId}` };
        }

        case "browser_task": {
          let workerId = args.workerId ? (args.workerId as Id<"workers">) : undefined;
          if (!workerId) {
            const workers = await ctx.runQuery(internal.assistantStore.listWorkers, { workspaceId: ws._id });
            workerId = workers.find((w) => w.type === "browser")?.worker_id;
          }
          if (!workerId) return { ok: false, message: "Create a browser worker first." };
          const result = await ctx.runAction(api.browserUseAutomation.runPlainEnglishTask, {
            taskDescription: args.task,
            workerId,
          });
          return "taskId" in result && result.taskId
            ? { ok: true, message: "The browser worker has started.", href: `/dashboard/browser/live/${result.taskId}` }
            : { ok: true, message: "The browser task finished." };
        }

        case "email": {
          if (!isValidEmail(args.to)) return { ok: false, message: "That does not look like an email address." };
          const allowed = deliveryDecision({ mode, allowlist, recipient: args.to });
          if (!allowed.send) {
            return { ok: false, message: "Demo mode: email only goes to addresses on the demo allowlist." };
          }
          const contact = await ctx.runMutation(internal.assistantStore.ensureContactByEmail, {
            email: args.to,
            name: args.name || undefined,
          });
          const paragraphs = args.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
          const html =
            `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a">` +
            (demo
              ? `<p style="font-size:12px;color:#7a4b00;background:#fff4d6;border:1px solid #f0d58a;border-radius:6px;padding:8px 10px;margin:0 0 16px">${escapeHtml(DEMO_NOTICE)}</p>`
              : "") +
            paragraphs.map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("") +
            `</div>`;
          await ctx.runAction(api.resend.sendEmail, {
            workspaceId: contact.workspaceId,
            contactId: contact.contactId,
            to: args.to,
            subject: args.subject,
            html,
            text: (demo ? `[${DEMO_NOTICE}]\n\n` : "") + args.body,
            ...(process.env.RESEND_DEFAULT_FROM?.trim() ? {} : { fromAddress: DEMO_FROM }),
          });
          return { ok: true, message: `Email sent to ${args.to}.`, href: "/dashboard/inbox" };
        }

        case "appointment": {
          const { timeZone } = await ctx.runQuery(internal.assistantStore.scheduleSettings, { workspaceId: ws._id });
          const startAt = zonedLocalToUtcMs(args.startLocal, timeZone);
          if (startAt === null) return { ok: false, message: "I could not read that date and time." };
          const booked = await ctx.runMutation(internal.assistantStore.bookAppointment, {
            contactId,
            startAt,
            purpose: args.purpose || undefined,
          });
          return booked.ok
            ? { ok: true, message: `${booked.message} ${formatInZone(startAt, timeZone)}.`, href: "/dashboard/calendars" }
            : booked;
        }

        case "follow_up": {
          const { timeZone } = await ctx.runQuery(internal.assistantStore.scheduleSettings, { workspaceId: ws._id });
          const dueAt =
            (args.dueLocal ? zonedLocalToUtcMs(args.dueLocal, timeZone) : null) ??
            nextBusinessMorning(Date.now(), timeZone);
          await ctx.runMutation(internal.assistantStore.addFollowUp, { contactId, title: args.title, dueAt });
          return { ok: true, message: `Follow-up added, due ${formatInZone(dueAt, timeZone)}.`, href: "/dashboard/calendars" };
        }

        case "create_worker": {
          const id = await ctx.runMutation(api.workers.create, {
            name: args.name,
            type: args.type,
            status: "active",
            description: args.description,
            configuration: {},
          });
          return { ok: true, message: `${args.name} is ready.`, href: `/dashboard/workers/${id}` };
        }
      }
    } catch (e) {
      return { ok: false, message: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
    }
  },
});
