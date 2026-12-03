"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { LOW_EFFORT, pickModel } from "../lib/ai-models";

const CACHE_TTL_MS = 60 * 60 * 1000;

type SuggestionPayload = {
  action:
    | "send_sms"
    | "schedule_call"
    | "send_email"
    | "wait"
    | "escalate";
  reason: string;
  draftBody?: string;
  draftSubject?: string;
  model?: string;
  validUntil: number;
  generatedAt: number;
};

type ContextBundle = {
  workspaceId: Id<"workspaces">;
  contextText: string;
  guidance: string;
  preferSonnet: boolean;
};

type GenerateNextBestActionResult =
  | { ok: false; error: string }
  | { ok: true; source: "cache"; suggestion: SuggestionPayload }
  | { ok: true; source: "fresh"; suggestion: SuggestionPayload };

type SuggestionAction =
  | "send_sms"
  | "schedule_call"
  | "send_email"
  | "wait"
  | "escalate";

function parseSuggestionJson(text: string): {
  action: SuggestionAction;
  reason: string;
  draftBody?: string;
  draftSubject?: string;
} {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "");
  }
  const parsed = JSON.parse(t) as unknown;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid JSON root");
  }
  const o = parsed as Record<string, unknown>;
  const actionRaw = o.action;
  const allowed: SuggestionAction[] = [
    "send_sms",
    "schedule_call",
    "send_email",
    "wait",
    "escalate",
  ];
  if (
    typeof actionRaw !== "string" ||
    !allowed.includes(actionRaw as SuggestionAction)
  ) {
    throw new Error(`Invalid action: ${String(actionRaw)}`);
  }
  const reason =
    typeof o.reason === "string" ? o.reason.trim() : "Follow up with this lead.";
  if (!reason) {
    throw new Error("reason required");
  }
  const draftBody =
    typeof o.draftBody === "string" && o.draftBody.trim()
      ? o.draftBody.trim()
      : undefined;
  const draftSubject =
    typeof o.draftSubject === "string" && o.draftSubject.trim()
      ? o.draftSubject.trim()
      : undefined;
  return {
    action: actionRaw as SuggestionAction,
    reason,
    draftBody,
    draftSubject,
  };
}

/** P15.1 — Calls Claude (Haiku by default; Sonnet for objection dispositions). */
export const generateNextBestAction = action({
  args: {
    contactId: v.id("contacts"),
    forceRefresh: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<GenerateNextBestActionResult> => {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      return {
        ok: false as const,
        error:
          "AI suggestions require ANTHROPIC_API_KEY on this Convex deployment.",
      };
    }

    // Checked read: a contact outside the caller's workspace looks like it does not exist.
    if (!(await ctx.runQuery(api.contacts.detail, { contactId: args.contactId }))) {
      return { ok: false as const, error: "Contact not found or has no workspace." };
    }

    if (args.forceRefresh !== true) {
      const hit: SuggestionPayload | null = await ctx.runQuery(
        internal.aiSuggestions.getCachedInternal,
        { contactId: args.contactId },
      );
      if (hit) {
        return { ok: true as const, source: "cache" as const, suggestion: hit };
      }
    }

    const bundle: ContextBundle | null = await ctx.runQuery(
      internal.aiSuggestions.buildContextBundle,
      { contactId: args.contactId },
    );

    if (!bundle) {
      return {
        ok: false as const,
        error: "Contact not found or has no workspace.",
      };
    }

    const model: string =
      bundle.preferSonnet ||
      process.env.ANTHROPIC_NEXT_ACTION_MODEL === "sonnet"
        ? pickModel("standard", process.env.ANTHROPIC_MODEL)
        : pickModel("fast", process.env.ANTHROPIC_NEXT_ACTION_MODEL);

    const system = `You are a CRM assistant suggesting the single best next action for a sales/ops rep.

Respond with ONLY one JSON object (no markdown, no prose outside JSON) with exactly these keys:
- "action": one of send_sms | schedule_call | send_email | wait | escalate
- "reason": one or two sentences for the human rep
- "draftBody": optional string (plain text). For send_sms, SMS body. For send_email, main message (plain; UI may wrap as HTML). For schedule_call, a short note or goal for the call-back.
- "draftSubject": optional string; only meaningful when action is send_email

Rules:
- If there is an upcoming appointment (status booked or rescheduled with start time in the future), choose action "wait" unless there is a critical open issue — explain briefly (e.g. appointment scheduled, no action needed).
- If the last call disposition is "objection", prefer send_sms or send_email with draftBody that empathetically addresses the objection and offers a clear next step.
- If optedOutSms is true, never choose send_sms.
- If optedOutEmail is true, never choose send_email.
- choose "escalate" when a human manager should review (compliance risk, angry customer, data conflict).
- Be concise. Do not invent phone numbers or facts not in context.`;

    const user = `Workspace-specific guidance (how this business thinks about next actions):
---
${bundle.guidance}
---

CRM context:
---
${bundle.contextText}
---`;

    const anthropic = new Anthropic({ apiKey });
    const msg = await anthropic.messages.create({
      model,
      max_tokens: 3000,
      output_config: LOW_EFFORT,
      system,
      messages: [{ role: "user", content: user }],
    });

    const block = msg.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") {
      return { ok: false as const, error: "Claude returned no text." };
    }

    let parsed: ReturnType<typeof parseSuggestionJson>;
    try {
      parsed = parseSuggestionJson(block.text);
    } catch (e) {
      return {
        ok: false as const,
        error:
          e instanceof Error
            ? e.message
            : "Could not parse AI response as JSON.",
      };
    }

    const now = Date.now();
    const suggestion: SuggestionPayload = {
      action: parsed.action,
      reason: parsed.reason,
      draftBody: parsed.draftBody,
      draftSubject: parsed.draftSubject,
      model,
      validUntil: now + CACHE_TTL_MS,
      generatedAt: now,
    };

    await ctx.runMutation(internal.aiSuggestions.upsertSuggestion, {
      contactId: args.contactId,
      workspaceId: bundle.workspaceId,
      validUntil: suggestion.validUntil,
      generatedAt: suggestion.generatedAt,
      action: suggestion.action,
      reason: suggestion.reason,
      draftBody: suggestion.draftBody,
      draftSubject: suggestion.draftSubject,
      model: suggestion.model,
    });

    return {
      ok: true as const,
      source: "fresh" as const,
      suggestion: {
        action: suggestion.action,
        reason: suggestion.reason,
        draftBody: suggestion.draftBody,
        draftSubject: suggestion.draftSubject,
        model: suggestion.model,
        validUntil: suggestion.validUntil,
        generatedAt: suggestion.generatedAt,
      },
    };
  },
});
