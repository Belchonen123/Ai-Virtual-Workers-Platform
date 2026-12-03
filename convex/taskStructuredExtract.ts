"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { LOW_EFFORT, pickModel } from "../lib/ai-models";

const MAX_SOURCE_CHARS = 52_000;

export const EXTRACT_DISPOSITION_WHITELIST = [
  "booked",
  "info_only",
  "objection",
  "voicemail",
  "callback_requested",
  "failed",
  "other",
] as const;

export type ExtractDisposition =
  (typeof EXTRACT_DISPOSITION_WHITELIST)[number];

function normalizeDisposition(raw: unknown): ExtractDisposition {
  if (typeof raw !== "string") {
    return "other";
  }
  const t = raw.trim().toLowerCase();
  if (
    (EXTRACT_DISPOSITION_WHITELIST as readonly string[]).includes(
      t,
    )
  ) {
    return t as ExtractDisposition;
  }
  return "other";
}

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`${name} is not set in Convex environment.`);
  }
  return val;
}

function parseExtractJson(text: string): {
  summary: string;
  disposition: ExtractDisposition;
  fields: Record<string, string>;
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
  const summary =
    typeof o.summary === "string" ? o.summary.trim() : "No summary.";
  const disposition = normalizeDisposition(o.disposition);
  const fields: Record<string, string> = {};
  const raw = o.fields;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [key, val] of Object.entries(raw)) {
      if (typeof val === "string") {
        fields[key] = val;
      } else if (val != null) {
        fields[key] = JSON.stringify(val);
      }
    }
  }
  return { summary: summary || "No summary.", disposition, fields };
}

/**
 * After a voice or browser task finishes, extracts key-value fields + summary via Claude
 * and stores one `task_structured_extract` row (upsert).
 *
 * Retriable failures (dashboard "Retry extraction" via `api.tasks.triggerStructuredExtraction`):
 * - `extractionSummary` starting with "Could not parse" (JSON parse error)
 * - starting with "Extraction request failed" (Anthropic API error)
 * - starting with "Structured extraction skipped" (missing ANTHROPIC_API_KEY)
 * - starting with "skipped" (legacy / short skip copy)
 */
export const runForTask = internalAction({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const task = await ctx.runQuery(internal.tasks.getInternal, { id: taskId });
    if (!task) {
      return;
    }

    const worker = await ctx.runQuery(internal.workers.getInternal, { id: task.workerId });
    const voiceLive = await ctx.runQuery(internal.liveVoiceCall.getByTaskIdInternal, {
      taskId,
    });
    const expansion = await ctx.runQuery(internal.tasks.expansionDataInternal, { taskId });
    const captured = expansion.captured.filter(
      (c: (typeof expansion.captured)[number]) =>
        c.kind !== "task_structured_extract",
    );

    let source = `Task type: ${task.taskType}\nStatus: ${task.status}\n`;
    if (worker) {
      const desc = worker.description?.trim() ?? "";
      source += `Worker: ${worker.name}\nWorker description: ${desc.slice(0, 1500)}\n`;
    }
    if (task.errorMessage?.trim()) {
      source += `\nError: ${task.errorMessage.trim()}\n`;
    }

    const taskT = task.transcript?.trim() ?? "";
    const liveT = voiceLive?.transcript?.trim() ?? "";
    const transcriptForModel =
      liveT.length > taskT.length ? liveT : taskT || liveT;
    if (transcriptForModel) {
      source += `\n--- Transcript ---\n${transcriptForModel}\n`;
    }
    if (captured.length > 0) {
      source += `\n--- Other captured rows ---\n`;
      for (const c of captured) {
        const head = `[${c.kind}${c.label ? `: ${c.label}` : ""}]`;
        source += `\n${head}\n${JSON.stringify(c.payload).slice(0, 12_000)}\n`;
      }
    }
    source = source.slice(0, MAX_SOURCE_CHARS);

    let apiKey: string;
    try {
      apiKey = requireEnv("ANTHROPIC_API_KEY");
    } catch {
      await ctx.runMutation(internal.capturedData.upsertStructuredTaskExtract, {
        taskId,
        workerId: task.workerId,
        structuredFields: {},
        disposition: "other",
        extractionSummary:
          "Structured extraction skipped — set ANTHROPIC_API_KEY on the Convex deployment.",
        payload: { skipped: true, reason: "missing_api_key" },
      });
      return;
    }

    const system = `You analyze completed automation task outputs: voice call transcripts, browser automation JSON, and errors.
Return ONLY valid JSON (no markdown fences, no commentary) with this exact shape:
{"summary":"one concise sentence of outcomes","disposition":"booked|info_only|objection|voicemail|callback_requested|failed|other","fields":{"Field Label":"value", ...}}

Rules:
- disposition: exactly one of booked | info_only | objection | voicemail | callback_requested | failed | other. Use "failed" when the task errored or the interaction was unsuccessful; "voicemail" if the caller left voicemail or reached VM; "callback_requested" if they asked to be called back; "booked" if an appointment or concrete commitment was made; "objection" if they declined or pushed back; "info_only" if they only sought information; "other" if none fit.
- field keys: short human-readable labels (e.g. "Contact name", "Booking status", "URL visited").
- values: plain strings, single line when possible.
- Extract only what the source supports; omit uncertain keys or use "Not stated".
- Do NOT copy bracketed placeholders from a worker prompt (e.g. [Patient's Full Name]); only use text the user or agent actually said in the transcript.
- For failed tasks, capture partial facts and reflect failure in summary and disposition.`;

    const model = pickModel("standard", process.env.ANTHROPIC_MODEL);
    const anthropic = new Anthropic({ apiKey });

    let text = "";
    try {
      const msg = await anthropic.messages.create({
        model,
        max_tokens: 4000,
        output_config: LOW_EFFORT,
        system,
        messages: [{ role: "user", content: source }],
      });
      // The reply can open with a thinking block, so look for the text block.
      const block = msg.content.find((b) => b.type === "text");
      text = block?.type === "text" ? block.text : "";
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await ctx.runMutation(internal.capturedData.upsertStructuredTaskExtract, {
        taskId,
        workerId: task.workerId,
        structuredFields: {},
        disposition: "failed",
        extractionSummary: `Extraction request failed: ${msg.slice(0, 200)}`,
        payload: { error: msg.slice(0, 2000) },
      });
      return;
    }

    let parsed: { summary: string; disposition: ExtractDisposition; fields: Record<string, string> };
    try {
      parsed = parseExtractJson(text);
    } catch {
      await ctx.runMutation(internal.capturedData.upsertStructuredTaskExtract, {
        taskId,
        workerId: task.workerId,
        structuredFields: {},
        disposition: "other",
        extractionSummary: "Could not parse extraction model output.",
        payload: { rawModelText: text.slice(0, 4000) },
      });
      return;
    }

    await ctx.runMutation(internal.capturedData.upsertStructuredTaskExtract, {
      taskId,
      workerId: task.workerId,
      structuredFields: parsed.fields,
      disposition: parsed.disposition,
      extractionSummary: parsed.summary,
      payload: { model, sourceChars: source.length },
    });

    // If the agent promised to email something, send it (see postCallFollowUp.ts).
    if (task.taskType === "voice" && task.status === "completed") {
      await ctx.scheduler.runAfter(0, internal.postCallFollowUp.runForTask, {
        taskId,
      });
    }
  },
});
