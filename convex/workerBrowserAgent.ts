"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";

const DEFAULT_MODEL = "claude-sonnet-4-20250514";

const SYSTEM = `You convert plain-English browser automation requests into instructions for the open-source **Browser Use** library (TypeScript/Playwright): a single Agent \`task\` string plus optional metadata.

Return ONLY valid JSON (no markdown fences, no commentary) with this shape:
{
  "agentTask": "string (required): One detailed imperative task for the Browser Use Agent. Include start URL(s), navigation/click/type/submit steps, what data to extract, and require a **final answer as valid JSON** with explicit keys when extraction is needed.",
  "maxStepsHint": 25,
  "outputFormat": "string, optional: short reminder of the JSON shape or fields the agent must return",
  "allowedDomainsNotes": "string, optional: domain allowlist/safety notes",
  "steps": [
    {
      "url": "https://...",
      "title": "Human-readable screen label",
      "action": "What happens on this step in one sentence",
      "screenshotSeed": "short-unique-slug-for-demo-placeholders"
    }
  ]
}

Rules:
- \`agentTask\` is the primary artifact: it must standalone as the \`task\` passed to Browser Use (no references to "see above").
- Include 3–6 entries in \`steps\` as a **human-readable outline** for dashboards and simulated previews; align them with \`agentTask\`. Use real URLs when the user names sites; otherwise safe examples like https://example.com are ok.
- Keep actions concrete (navigate, click, type, extract, submit).`;

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`${name} is not set in Convex environment.`);
  }
  return val;
}

function parseBrowserUseConfigJson(text: string): Record<string, unknown> {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "");
  }
  const parsed = JSON.parse(t) as unknown;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Claude must return a JSON object.");
  }
  const o = parsed as Record<string, unknown>;
  if (typeof o.agentTask !== "string" || !o.agentTask.trim()) {
    throw new Error('Claude output must include a non-empty string "agentTask".');
  }
  o.agentTask = o.agentTask.trim();
  if (o.maxStepsHint !== undefined && typeof o.maxStepsHint !== "number") {
    throw new Error('"maxStepsHint" must be a number when provided.');
  }
  if (o.steps !== undefined && !Array.isArray(o.steps)) {
    throw new Error('"steps" must be an array when provided.');
  }
  return o;
}

/**
 * Uses Claude (ANTHROPIC_API_KEY) to turn a plain-English browser brief into **Browser Use**
 * instructions stored in `browserUseConfig.compiledSteps` (`agentTask`, `maxStepsHint`, `steps`, …).
 */
export const compileInstructionsFromDescription = action({
  args: {
    workerId: v.id("workers"),
    plainEnglish: v.optional(v.string()),
  },
  handler: async (ctx, { workerId, plainEnglish }) => {
    const worker = await ctx.runQuery(api.workers.get, { id: workerId });
    if (!worker) {
      throw new Error("Worker not found");
    }
    if (worker.type.toLowerCase() !== "browser") {
      throw new Error("Worker must be a browser worker.");
    }

    const text =
      plainEnglish?.trim() ||
      (typeof worker.browserUseConfig?.naturalLanguageTask === "string"
        ? worker.browserUseConfig.naturalLanguageTask
        : "") ||
      worker.description;

    if (!text?.trim()) {
      throw new Error("Add a plain-English task description first.");
    }

    const anthropic = new Anthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY") });
    const model = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;

    const msg = await anthropic.messages.create({
      model,
      max_tokens: 2048,
      messages: [{ role: "user", content: text }],
      system: SYSTEM,
    });

    const block = msg.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") {
      throw new Error("Claude returned no text.");
    }

    const compiled = parseBrowserUseConfigJson(block.text);
    await ctx.runMutation(internal.workers.setBrowserCompiledSteps, {
      workerId,
      compiledSteps: compiled,
    });

    return {
      ok: true as const,
      agentTaskPreview: String(compiled.agentTask).slice(0, 280),
    };
  },
});
