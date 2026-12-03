"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { internalAction, type ActionCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { LOW_EFFORT, pickModel } from "../lib/ai-models";
import { browserUseCloudKey, createCloudRun, getCloudRun } from "../lib/browser-use-cloud";
import {
  type CatalogItem,
  type FollowUpPlan,
  deliveryDecision,
  followUpSmsText,
  isValidEmail,
  normalizePhone,
  parseAllowlist,
  parseCatalogItems,
  parseFollowUpDraft,
  parseFollowUpPlan,
  renderFollowUpEmail,
  resolveFollowUpMode,
} from "../lib/follow-up";
import {
  formatInZone,
  nextBusinessMorning,
  utcMsToZonedLocal,
  zonedLocalToUtcMs,
} from "../lib/schedule-time";

/**
 * Post-call follow-up: when a voice worker tells the caller "I'll email you X",
 * this sends X.
 *
 *   call ends → structured extraction → runForTask
 *     1. Claude reads the transcript: was an email promised, to whom, about what?
 *     2. If a product list was promised and BROWSER_USE_API_KEY is set, a cloud
 *        browser agent looks up current public listings (pollResearch waits for it).
 *     3. Claude writes the email; it is sent through Resend and filed in the inbox.
 *     4. If Twilio is configured, a short text and/or WhatsApp message says the email is on its way.
 *
 * POST_CALL_FOLLOW_UP_MODE (demo | live | off) defaults to demo: only recipients in
 * POST_CALL_FOLLOW_UP_DEMO_ALLOWLIST are contacted, everything else is drafted and
 * held on the task for review, and messages carry a demo notice.
 *
 * Progress is one `capturedData` row per task (kind `post_call_follow_up`), which
 * also makes the step idempotent.
 */

const RESEARCH_POLL_MS = 20_000;
const RESEARCH_MAX_POLLS = 24; // about 8 minutes
const DEMO_FROM = "Actualizer demo <onboarding@resend.dev>";

type RowId = Id<"capturedData">;

function mode() {
  return resolveFollowUpMode(process.env.POST_CALL_FOLLOW_UP_MODE);
}

function allowlist() {
  return parseAllowlist(process.env.POST_CALL_FOLLOW_UP_DEMO_ALLOWLIST);
}

async function askClaude(system: string, user: string, maxTokens: number): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set in the Convex environment.");
  const anthropic = new Anthropic({ apiKey });
  const msg = await anthropic.messages.create({
    model: pickModel("standard", process.env.ANTHROPIC_MODEL),
    max_tokens: maxTokens,
    output_config: LOW_EFFORT,
    system,
    messages: [{ role: "user", content: user }],
  });
  const block = msg.content.find((b) => b.type === "text");
  return block?.type === "text" ? block.text : "";
}

const PLAN_SYSTEM = `You read the transcript of a finished phone call made by an AI voice agent and decide whether the agent promised the other person a follow-up EMAIL.
Return ONLY valid JSON, no fences, with exactly these keys:
{"promised":true|false,"what":"","recipientEmail":"","recipientName":"","senderCompany":"","senderName":"","researchQuery":"","appointmentLocal":"","appointmentPurpose":"","callbackRequested":true|false,"callbackLocal":"","callbackNote":""}

Rules:
- promised is true only if the agent (or the agent on behalf of a colleague) said something would be emailed or sent to the person, and the person did not decline.
- what: a few words describing what was promised, e.g. "a catalog and quote for vacuum cleaners".
- recipientEmail: the address the person gave, as confirmed in the call. Reconstruct spelled-out addresses ("j o h n at g mail" → john@gmail.com). If the agent read the address back and the person confirmed it, use the read-back. Empty string if none was given or it is unclear.
- recipientName: the person's name if stated, else "".
- senderCompany / senderName: the business and the agent's name as said on the call, else "".
- researchQuery: if a product list, catalog or quote was promised, the products to list, with any quantity or use the person mentioned (e.g. "vacuum cleaners for resale, about 5 units a month"). Otherwise "".
- appointmentLocal: only if both sides agreed a specific day AND time for a meeting, visit, demo or call, give it as YYYY-MM-DDTHH:mm in the local time zone, worked out from the "Now" line. If the day or the time is vague or was not agreed, use "". appointmentPurpose: a few words on what it is for.
- callbackRequested: true if the agent said someone would call or get back to the person, or the person asked to be called back. callbackLocal: the time for that as YYYY-MM-DDTHH:mm if a specific one was given, else "". callbackNote: what to cover, in a few words.
- Use only what was said. Never copy bracketed placeholders.
- Work out dates silently. Your whole reply must be the JSON object and nothing else.`;

const DRAFT_SYSTEM = `You write the follow-up email an AI voice agent promised during a phone call.
Return ONLY valid JSON, no fences:
{"subject":"","greeting":"","paragraphs":["",""],"signoff":""}

Rules:
- Plain, warm and short: 2 to 4 paragraphs of 1 to 3 sentences. No markdown, no HTML, no emoji.
- First paragraph: thank them and restate what they asked for, using the details from the call (products, quantity, timing).
- If a product list is provided, it is inserted right after the first paragraph. It holds current public retail listings gathered for reference. Refer to it ("the list below") without repeating its items or prices, and do not say these items are in stock or available from us.
- Never invent prices, discounts, stock, delivery dates, addresses, phone numbers or links. Business pricing is confirmed by a specialist; say so if a quote was promised.
- Close with the next step that was agreed on the call (for example, when a specialist will follow up).
- If an appointment was booked, state its day and time exactly as given in "Appointment booked", say what it is for, and invite them to reply if the time needs to change.
- signoff: the agent's name and company on separate lines, if known.
- Your whole reply must be the JSON object and nothing else.`;

async function setStatus(
  ctx: ActionCtx,
  rowId: RowId,
  fields: Record<string, string>,
  summary: string,
  payload: Record<string, unknown>,
) {
  await ctx.runMutation(internal.postCallFollowUpStore.update, {
    rowId,
    structuredFields: fields,
    extractionSummary: summary,
    payload,
  });
}

/** Entry point, scheduled after structured extraction. `force` re-runs a follow-up that did not send. */
export const runForTask = internalAction({
  args: { taskId: v.id("tasks"), force: v.optional(v.boolean()) },
  handler: async (ctx, { taskId, force }) => {
    if (mode() === "off") return;
    const info = await ctx.runQuery(internal.postCallFollowUpStore.context, { taskId });
    if (!info || info.taskType !== "voice" || info.status !== "completed" || !info.transcript) {
      return;
    }
    const rowId = await ctx.runMutation(internal.postCallFollowUpStore.claim, { taskId, force });
    if (!rowId) return;

    const schedule = await ctx.runQuery(internal.postCallFollowUpStore.scheduleContext, { taskId });
    let plan: FollowUpPlan;
    try {
      const text = await askClaude(
        PLAN_SYSTEM,
        `Now: ${utcMsToZonedLocal(Date.now(), schedule.timeZone)} (${schedule.timeZone})\nWorker: ${info.workerName}\nWorker description: ${info.workerDescription}\n\n--- Transcript ---\n${info.transcript.slice(0, 40_000)}`,
        1500,
      );
      plan = parseFollowUpPlan(text);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await setStatus(ctx, rowId, { Status: "Failed" }, `Could not read the call for a follow-up: ${msg.slice(0, 160)}`, {
        stage: "failed",
        error: msg.slice(0, 1000),
      });
      return;
    }

    // Calendar and follow-ups first: they do not depend on an email being promised.
    const appointmentStartAt = plan.appointmentLocal
      ? (zonedLocalToUtcMs(plan.appointmentLocal, schedule.timeZone) ?? undefined)
      : undefined;
    const callbackDueAt = plan.callbackRequested
      ? ((plan.callbackLocal ? zonedLocalToUtcMs(plan.callbackLocal, schedule.timeZone) : null) ??
        nextBusinessMorning(Date.now(), schedule.timeZone))
      : undefined;
    const scheduleFields = await ctx.runMutation(internal.postCallFollowUpStore.applySchedule, {
      taskId,
      personName: plan.recipientName,
      appointmentStartAt,
      appointmentLabel: appointmentStartAt ? formatInZone(appointmentStartAt, schedule.timeZone) : undefined,
      appointmentPurpose: plan.appointmentPurpose || undefined,
      callbackDueAt,
      callbackNote: plan.callbackNote || undefined,
    });
    if (callbackDueAt && scheduleFields["Follow-up"]) {
      scheduleFields["Follow-up"] += `, due ${formatInZone(callbackDueAt, schedule.timeZone)}`;
    }

    // A booked time deserves a written confirmation even if nobody said "I'll email you".
    const bookedNow = (scheduleFields.Calendar ?? "").startsWith("Booked");
    if (bookedNow && !plan.promised && (isValidEmail(plan.recipientEmail) || isValidEmail(info.contact?.email))) {
      plan = { ...plan, promised: true, what: "a confirmation of the appointment" };
    }

    if (!plan.promised) {
      const did = Object.values(scheduleFields);
      await setStatus(
        ctx,
        rowId,
        { Status: did.length ? "Scheduled" : "Nothing to send" },
        did.length ? `${did.join(". ")}. No email was promised.` : "Nothing was promised on this call.",
        { stage: "done", plan, scheduleFields },
      );
      return;
    }
    await setStatus(ctx, rowId, { Status: "Working on it" }, "Preparing the promised email.", { scheduleFields });

    const to = isValidEmail(plan.recipientEmail)
      ? plan.recipientEmail
      : isValidEmail(info.contact?.email)
        ? info.contact!.email.trim().toLowerCase()
        : "";
    if (!to) {
      await setStatus(
        ctx,
        rowId,
        { Status: "Held", Promised: plan.what },
        "An email was promised, but no usable address was captured on the call.",
        { stage: "held", plan },
      );
      await ctx.runMutation(internal.postCallFollowUpStore.applySchedule, {
        taskId,
        personName: plan.recipientName,
        reviewNote: `Get an email address for ${plan.recipientName || "the caller"}: ${plan.what || "an email"} was promised`,
      });
      return;
    }

    const browserKey = browserUseCloudKey();
    if (plan.researchQuery && browserKey) {
      try {
        const runId = await createCloudRun(browserKey, {
          task: `Find 5 ${plan.researchQuery} that are currently for sale on well-known US retailer or manufacturer websites. For each, give the product name, the listed price in US dollars, and the product page URL. Use public pages only: do not sign in, add anything to a cart, or fill in any form.`,
          outputSchema: {
            type: "object",
            properties: {
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: { name: { type: "string" }, price: { type: "string" }, url: { type: "string" } },
                  required: ["name", "price", "url"],
                },
              },
            },
            required: ["items"],
          },
        });
        await setStatus(
          ctx,
          rowId,
          { Status: "Building the product list", To: to, Promised: plan.what },
          "A browser worker is looking up current listings for the email.",
          { stage: "research", plan, to, researchRunId: runId },
        );
        await ctx.scheduler.runAfter(RESEARCH_POLL_MS, internal.postCallFollowUp.pollResearch, {
          taskId,
          rowId,
          attempt: 1,
        });
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await finish(ctx, { taskId, rowId, plan, to, items: [], researchNote: `List lookup did not start (${msg.slice(0, 120)}).` });
        return;
      }
    }

    await finish(ctx, {
      taskId,
      rowId,
      plan,
      to,
      items: [],
      researchNote: plan.researchQuery ? "No browser key set, so no product list was built." : "",
    });
  },
});

/** Waits for the browser run without holding an action open. */
export const pollResearch = internalAction({
  args: { taskId: v.id("tasks"), rowId: v.id("capturedData"), attempt: v.number() },
  handler: async (ctx, { taskId, rowId, attempt }) => {
    const row = await ctx.runQuery(internal.postCallFollowUpStore.getRow, { rowId });
    const payload = (row?.payload ?? {}) as {
      stage?: string;
      plan?: FollowUpPlan;
      to?: string;
      researchRunId?: string;
    };
    if (!row || payload.stage !== "research" || !payload.plan || !payload.to || !payload.researchRunId) {
      return;
    }
    const { plan, to } = payload;
    let status = "unreachable";
    let output: unknown = null;
    let error = "";
    try {
      const run = await getCloudRun(browserUseCloudKey() ?? "", payload.researchRunId);
      status = run.status;
      output = run.output;
      error = run.error ?? "";
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    if (status === "completed") {
      const items = parseCatalogItems(output);
      await finish(ctx, {
        taskId,
        rowId,
        plan,
        to,
        items,
        researchNote: items.length ? "" : "The browser worker finished but returned no usable list.",
      });
      return;
    }
    const stillRunning = status !== "failed" && status !== "cancelled";
    if (stillRunning && attempt < RESEARCH_MAX_POLLS) {
      await ctx.scheduler.runAfter(RESEARCH_POLL_MS, internal.postCallFollowUp.pollResearch, {
        taskId,
        rowId,
        attempt: attempt + 1,
      });
      return;
    }
    await finish(ctx, {
      taskId,
      rowId,
      plan,
      to,
      items: [],
      researchNote: `List lookup did not finish (${(error || status || "timed out").slice(0, 120)}).`,
    });
  },
});

/**
 * One Twilio message. `from` and `to` are plain E.164 numbers for a text, or
 * prefixed with `whatsapp:` for WhatsApp (same Messages endpoint).
 */
async function sendViaTwilio(from: string, to: string, body: string): Promise<{ ok: boolean; detail: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!sid || !token || !from) return { ok: false, detail: "Twilio is not configured." };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }).toString(),
  });
  if (res.ok) return { ok: true, detail: "Sent." };
  const json = (await res.json().catch(() => ({}))) as { message?: string };
  return { ok: false, detail: `Twilio ${res.status}: ${(json.message ?? "rejected").slice(0, 140)}` };
}

type TwilioChannel = { key: "sms" | "whatsapp"; label: string; from: string; prefix: string };

/** TWILIO_FROM_NUMBER enables texts; TWILIO_WHATSAPP_FROM enables WhatsApp. */
function twilioChannels(): TwilioChannel[] {
  const out: TwilioChannel[] = [];
  const sms = process.env.TWILIO_FROM_NUMBER?.trim();
  if (sms) out.push({ key: "sms", label: "Text message", from: sms, prefix: "" });
  const wa = process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (wa) {
    out.push({
      key: "whatsapp",
      label: "WhatsApp message",
      from: wa.startsWith("whatsapp:") ? wa : `whatsapp:${wa}`,
      prefix: "whatsapp:",
    });
  }
  return out;
}

/** Writes the email, then sends it or holds it, and records the outcome on the task. */
async function finish(
  ctx: ActionCtx,
  args: {
    taskId: Id<"tasks">;
    rowId: RowId;
    plan: FollowUpPlan;
    to: string;
    items: CatalogItem[];
    researchNote: string;
  },
) {
  const { taskId, rowId, plan, to, items, researchNote } = args;
  const currentMode = mode();
  const demo = currentMode !== "live";
  const info = await ctx.runQuery(internal.postCallFollowUpStore.context, { taskId });
  const fields: Record<string, string> = { To: to, Promised: plan.what, Mode: currentMode };
  const row = await ctx.runQuery(internal.postCallFollowUpStore.getRow, { rowId });
  const calendarLine =
    ((row?.payload as { scheduleFields?: Record<string, string> } | undefined)?.scheduleFields ?? {}).Calendar ?? "";
  const booked = calendarLine.startsWith("Booked") ? calendarLine.slice("Booked".length).trim() : "";
  if (items.length) fields["Product list"] = `${items.length} items from a browser worker`;
  else if (researchNote) fields["Product list"] = researchNote;

  let subject = "";
  let html = "";
  let text = "";
  try {
    const draftText = await askClaude(
      DRAFT_SYSTEM,
      `What was promised: ${plan.what}\nAppointment booked: ${booked || "none"}\nRecipient name: ${plan.recipientName || "unknown"}\nAgent name: ${plan.senderName || "unknown"}\nCompany: ${plan.senderCompany || "unknown"}\nProduct list provided: ${items.length ? `yes, ${items.length} items` : "no"}\n\n--- Transcript ---\n${(info?.transcript ?? "").slice(0, 40_000)}`,
      2000,
    );
    const draft = parseFollowUpDraft(draftText);
    subject = draft.subject;
    ({ html, text } = renderFollowUpEmail({ draft, items, demo }));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await setStatus(ctx, rowId, { ...fields, Status: "Failed" }, `Could not write the follow-up email: ${msg.slice(0, 160)}`, {
      stage: "failed",
      error: msg.slice(0, 1000),
    });
    return;
  }
  fields.Subject = subject;
  const draftPayload = { subject, text, items };

  const decision = deliveryDecision({ mode: currentMode, allowlist: allowlist(), recipient: to });
  const contact = decision.send
    ? await ctx.runMutation(internal.postCallFollowUpStore.resolveContact, { taskId })
    : null;
  if (!decision.send || !contact) {
    const why = decision.send ? "The call is not linked to a contact, so the email was held." : decision.reason;
    await setStatus(ctx, rowId, { ...fields, Status: "Held for review" }, why, {
      stage: "held",
      emailSent: false,
      draft: draftPayload,
    });
    await ctx.runMutation(internal.postCallFollowUpStore.applySchedule, {
      taskId,
      personName: plan.recipientName,
      reviewNote: `Review and send the held email to ${to}: ${subject}`,
    });
    return;
  }

  try {
    const sent = await ctx.runAction(internal.resend.sendEmailInternal, {
      workspaceId: contact.workspaceId,
      contactId: contact.contactId,
      to,
      subject,
      html,
      text,
      ...(process.env.RESEND_DEFAULT_FROM?.trim() ? {} : { fromAddress: DEMO_FROM }),
    });
    fields.Status = "Email sent";
    let summary = `Emailed ${to}: ${subject}`;

    // Optional heads-up on the number that was actually called: a text and/or a
    // WhatsApp message, whichever Twilio senders are configured.
    const phone = normalizePhone(info?.calledNumber);
    const channels = twilioChannels();
    const messages: Record<string, { ok: boolean; detail: string }> = {};
    if (phone && channels.length > 0) {
      const allowed = deliveryDecision({ mode: currentMode, allowlist: allowlist(), recipient: phone }).send;
      const body = followUpSmsText({
        recipientName: plan.recipientName,
        senderName: plan.senderName,
        senderCompany: plan.senderCompany,
        demo,
      });
      const sentOn: string[] = [];
      for (const channel of channels) {
        const result = allowed
          ? await sendViaTwilio(channel.from, `${channel.prefix}${phone}`, body).catch((e) => ({
              ok: false,
              detail: e instanceof Error ? e.message : String(e),
            }))
          : { ok: false, detail: "Held: number is not on the demo allowlist." };
        messages[channel.key] = result;
        fields[channel.label] = result.ok ? `Sent to ${phone}` : result.detail;
        if (result.ok) sentOn.push(channel.label.toLowerCase());
      }
      if (sentOn.length) summary += ` Also sent a ${sentOn.join(" and a ")}.`;
    }

    await setStatus(ctx, rowId, fields, summary, {
      stage: "done",
      emailSent: true,
      inboxMessageId: sent.messageId,
      externalId: sent.externalId,
      draft: draftPayload,
      ...(Object.keys(messages).length ? { messages } : {}),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await setStatus(ctx, rowId, { ...fields, Status: "Send failed" }, `The email could not be sent: ${msg.slice(0, 200)}`, {
      stage: "failed",
      emailSent: false,
      error: msg.slice(0, 1000),
      draft: draftPayload,
    });
  }
}
