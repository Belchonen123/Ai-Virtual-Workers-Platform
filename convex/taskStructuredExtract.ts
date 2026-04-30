"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { api, internal } from "./_generated/api";

const DEFAULT_MODEL = "claude-sonnet-4-20250514";
const MAX_SOURCE_CHARS = 52_000;

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`${name} is not set in Convex environment.`);
  }
  return val;
}

function parseExtractJson(text: string): {
  summary: string;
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
  return { summary: summary || "No summary.", fields };
}

/**
 * After a voice or browser task finishes, extracts key-value fields + summary via Claude
 * and stores one `task_structured_extract` row (upsert).
 */
export const runForTask = internalAction({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const task = await ctx.runQuery(api.tasks.get, { id: taskId });
    if (!task) {
      return;
    }

    const worker = await ctx.runQuery(api.workers.get, { id: task.workerId });
    const expansion = await ctx.runQuery(api.tasks.expansionData, { taskId });
    const captured = expansion.captured.filter(
      (c) => c.kind !== "task_structured_extract",
    );

    let source = `Task type: ${task.taskType}\nStatus: ${task.status}\n`;
    if (worker) {
      source += `Worker: ${worker.name}\nWorker description: ${worker.description.slice(0, 1500)}\n`;
    }
    if (task.errorMessage?.trim()) {
      source += `\nError: ${task.errorMessage.trim()}\n`;
    }
    if (task.transcript?.trim()) {
      source += `\n--- Transcript ---\n${task.transcript.trim()}\n`;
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
        extractionSummary:
          "Structured extraction skipped — set ANTHROPIC_API_KEY on the Convex deployment.",
        payload: { skipped: true, reason: "missing_api_key" },
      });
      return;
    }

    const system = `You analyze completed automation task outputs: voice call transcripts, browser automation JSON, and errors.
Return ONLY valid JSON (no markdown fences, no commentary) with this exact shape:
{"summary":"one concise sentence of outcomes","fields":{"Field Label":"value", ...}}

Rules:
- field keys: short human-readable labels (e.g. "Contact name", "Booking status", "URL visited").
- values: plain strings, single line when possible.
- Extract only what the source supports; omit uncertain keys or use "Not stated".
- For failed tasks, capture partial facts and reflect failure in summary.`;

    const model = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
    const anthropic = new Anthropic({ apiKey });

    let text = "";
    try {
      const msg = await anthropic.messages.create({
        model,
        max_tokens: 1200,
        system,
        messages: [{ role: "user", content: source }],
      });
      const block = msg.content[0];
      text = block?.type === "text" ? block.text : "";
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await ctx.runMutation(internal.capturedData.upsertStructuredTaskExtract, {
        taskId,
        workerId: task.workerId,
        structuredFields: {},
        extractionSummary: `Extraction request failed: ${msg.slice(0, 200)}`,
        payload: { error: msg.slice(0, 2000) },
      });
      return;
    }

    let parsed: { summary: string; fields: Record<string, string> };
    try {
      parsed = parseExtractJson(text);
    } catch {
      await ctx.runMutation(internal.capturedData.upsertStructuredTaskExtract, {
        taskId,
        workerId: task.workerId,
        structuredFields: {},
        extractionSummary: "Could not parse extraction model output.",
        payload: { rawModelText: text.slice(0, 4000) },
      });
      return;
    }

    await ctx.runMutation(internal.capturedData.upsertStructuredTaskExtract, {
      taskId,
      workerId: task.workerId,
      structuredFields: parsed.fields,
      extractionSummary: parsed.summary,
      payload: { model, sourceChars: source.length },
    });
  },
});
