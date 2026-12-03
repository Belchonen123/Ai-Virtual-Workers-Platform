"use node";

/**
 * P15.3 — Draft a workflow from natural language via Claude (validated JSON only).
 */
import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { LINEAR_WORKFLOW_STEP_KINDS } from "../lib/workflowStepDescriptors";
import { WORKFLOW_TRIGGER_OPTIONS } from "../lib/workflowTriggerCatalog";
import { validateWorkflowDraft } from "../lib/validateWorkflowDraft";
import { pickModel } from "../lib/ai-models";

const MODEL = pickModel(
  "quality",
  process.env.ANTHROPIC_WORKFLOW_DRAFT_MODEL,
  process.env.ANTHROPIC_MODEL,
);

const MAX_DESC = 12_000;

function parseJsonFromAssistant(text: string): unknown {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "");
  }
  return JSON.parse(t) as unknown;
}

function buildSystemPrompt(): string {
  const triggers = WORKFLOW_TRIGGER_OPTIONS.map((o) => o.value).join(", ");
  const kinds = LINEAR_WORKFLOW_STEP_KINDS.join(", ");
  return `You are a workflow automation expert. Output ONLY valid JSON (no markdown fences, no commentary before or after) for a single object:

{
  "name": "short workflow title",
  "description": "optional string — note assumptions (e.g. no-show detection)",
  "enabled": false,
  "trigger": { "kind": "<trigger_kind>", "...filters": "optional string values" },
  "steps": [ ... ]
}

Rules:
- "enabled" should almost always be false so the user can review before turning on.

TRIGGER:
- Required: "kind" must EXACTLY be one of: ${triggers}
- Optional filters (strings only, omit if unused):
  - tagsContains — contact must include this tag
  - tagAdded — for contact.tagged: tag that was added
  - dispositionEquals — for call.ended
  - sourceEquals — for form.submitted
- There is NO dedicated trigger for "appointment no-show". Prefer appointment.booked for appointment booking flows (or call.booked if the user describes booking a call only). Model no-shows with if_condition on a plausible field (e.g. trigger payload / custom field) and state the assumption in "description", OR call.ended with dispositionEquals if that fits.

STEPS:
- "steps" is a non-empty array. Each step: "id" (unique non-empty string), "kind", "config" (object), optional "next", optional "branches" for if_condition only.
- Step "kind" must EXACTLY be one of: ${kinds}

Graph (tree — single parent per node):
- Exactly ONE step has zero incoming references (the entry).
- Every other step has exactly ONE incoming reference (from another step's "next" OR from an if_condition branch's "nextId").
- Linear chain: use "next": "<id>" on all steps EXCEPT the last in that chain and EXCEPT if_condition rows.
- if_condition: do NOT use "next". Use "branches": an array of 1 or 2 objects ONLY. Each MUST have "key": "true" OR "false" and "nextId": "<existing step id>" (non-empty string).
- CRITICAL: If there is NO false / else path, include ONLY the true branch — do NOT add { "key": "false" } with an empty, null, or placeholder nextId. Omit the false branch entirely in that case.
- Everything after an if must live in the branches (no main-line continuation after if without going through branch targets first).

Config hints:
- send_sms: to (e.g. "{{contact.phoneE164}}"), body
- send_email: to "{{contact.email}}", subject, body, fromAddress optional
- add_tag / remove_tag: tag
- wait: durationMs (ms), until (ISO), or businessHoursAfter — e.g. 86400000 = 24h; for "day before appointment" pick a sensible wait and mention tuning in description
- create_follow_up: title, dueOffsetMs (ms from run; e.g. 259200000 = 3 days)
- if_condition: field (dot path), op one of eq, neq, contains, gt, lt, exists, starts_with; value unless op is exists

Merge fields: {{contact.firstName}}, {{trigger.payload.startsAt}}, etc.

For "book → SMS confirm → (later) reminder email + SMS → if no-show then tag + follow-up in 3 days", produce roughly six meaningful step rows (confirm SMS; wait; reminders; if; tag; follow-up) with valid ids and next/branches wiring.

Return ONLY the JSON object.`;
}

export const draftWorkflowFromDescription = action({
  args: {
    description: v.string(),
  },
  handler: async (_ctx, { description }) => {
    const trimmed = description.trim();
    if (!trimmed) {
      return { ok: false as const, error: "Description is required." };
    }
    if (trimmed.length > MAX_DESC) {
      return {
        ok: false as const,
        error: `Description must be at most ${MAX_DESC} characters.`,
      };
    }
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      return {
        ok: false as const,
        error:
          "Draft from description requires ANTHROPIC_API_KEY on this Convex deployment.",
      };
    }
    const anthropic = new Anthropic({ apiKey });
    let text: string;
    try {
      const msg = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 16_000,
        system: buildSystemPrompt(),
        messages: [
          {
            role: "user",
            content: trimmed,
          },
        ],
      });
      const block = msg.content.find((b) => b.type === "text");
      text = block && block.type === "text" ? block.text : "";
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false as const, error: `Claude request failed: ${msg}` };
    }
    if (!text.trim()) {
      return { ok: false as const, error: "Empty model response." };
    }
    let parsed: unknown;
    try {
      parsed = parseJsonFromAssistant(text);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false as const, error: `Invalid JSON from model: ${msg}` };
    }
    const checked = validateWorkflowDraft(parsed);
    if (!checked.ok) {
      return {
        ok: false as const,
        error: checked.errors.join(" "),
      };
    }
    return {
      ok: true as const,
      name: checked.value.name,
      description: checked.value.description,
      enabled: checked.value.enabled,
      trigger: checked.value.trigger,
      steps: checked.value.steps,
    };
  },
});
