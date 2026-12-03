"use node";

import Anthropic from "@anthropic-ai/sdk";
import Retell from "retell-sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { LOW_EFFORT, pickModel } from "../lib/ai-models";

const DEFAULT_RETELL_VOICE = "retell-Cimo";

import { VOICE_REFERENCE_CHARS } from "../lib/worker-knowledge";
const CLAUDE_SYSTEM = `You are assisting an ops platform that builds Retell AI phone agents.
Given a worker's plain-English job description, produce configuration for Retell's "Retell LLM" response engine.

Return ONLY a single JSON object (no markdown fences, no commentary) with:
- "general_prompt" (string, required): the full system prompt Retell will use for the voice agent. Include role, goals, tone, what to collect or explain, compliance-safe behavior, and when to end or escalate. Be specific and actionable.
- "begin_message" (string, optional): one short opening line the agent should speak first (under ~200 characters). Omit if the description says the agent should wait for the caller.

If "referenceMaterial" is present, it is what the business has given this worker to work from (prices, hours, policies, product details). End general_prompt with a "Reference" section that carries over every fact the agent may need, worded for speaking aloud. Tell the agent to answer factual questions only from that section, and to say it will have someone confirm when the answer is not there. Never invent prices, availability or policies.

If the agent agrees a meeting time or promises to send something, it must say the day, the time and what will be sent out loud and get a clear yes, because follow-up steps run from the call transcript.`;

function parseRetellConfigJson(text: string): {
  general_prompt: string;
  begin_message?: string;
} {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "");
  }
  const parsed = JSON.parse(t) as {
    general_prompt?: unknown;
    begin_message?: unknown;
  };
  if (typeof parsed.general_prompt !== "string" || !parsed.general_prompt.trim()) {
    throw new Error('Claude output must include a non-empty string "general_prompt".');
  }
  if (
    parsed.begin_message !== undefined &&
    typeof parsed.begin_message !== "string"
  ) {
    throw new Error('"begin_message" must be a string when provided.');
  }
  return {
    general_prompt: parsed.general_prompt.trim(),
    begin_message:
      typeof parsed.begin_message === "string"
        ? parsed.begin_message.trim() || undefined
        : undefined,
  };
}

function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) {
    throw new Error(`${name} is not set in the Convex deployment environment.`);
  }
  return v;
}

/**
 * Loads the worker, asks Claude to draft a Retell LLM prompt from `description`,
 * creates a Retell LLM + voice agent, then stores `agent_id` on the worker as `retellAgentId`.
 *
 * Requires: `ANTHROPIC_API_KEY`, `RETELL_API_KEY` (and optionally `ANTHROPIC_MODEL`, `RETELL_DEFAULT_VOICE_ID`) in Convex env.
 * Optional: `RETELL_WEBHOOK_URL` — public `https://…convex.site/retell-webhook` so agents receive transcript webhooks for the live call UI.
 */
export const createAgentFromWorkerDescription = action({
  args: {
    workerId: v.id("workers"),
    /** Override worker.description (e.g. unsaved draft text). If omitted, uses DB `description`. */
    descriptionOverride: v.optional(v.string()),
  },
  handler: async (ctx, { workerId, descriptionOverride }) => {
    const worker = await ctx.runQuery(api.workers.get, { id: workerId });
    if (!worker) {
      throw new Error("Worker not found");
    }

    const description = (descriptionOverride ?? worker.description).trim();
    if (!description) {
      throw new Error("Worker description is empty.");
    }

    const anthropicKey = requireEnv("ANTHROPIC_API_KEY");
    const retellKey = requireEnv("RETELL_API_KEY");
    // A visitor is waiting on the public demo, so a demo worker's script is written by
    // the faster model at low effort. Workers you build yourself keep the best model.
    const isDemoWorker =
      (worker.configuration as { demo?: unknown } | undefined)?.demo === true;
    const model = isDemoWorker
      ? pickModel("standard", process.env.ANTHROPIC_MODEL)
      : pickModel("quality", process.env.ANTHROPIC_MODEL);
    const voiceId =
      process.env.RETELL_DEFAULT_VOICE_ID?.trim() || DEFAULT_RETELL_VOICE;

    const anthropic = new Anthropic({ apiKey: anthropicKey });
    const referenceMaterial = await ctx.runQuery(internal.workerKnowledge.referenceForWorker, {
      workerId,
      maxChars: VOICE_REFERENCE_CHARS,
    });
    const userPayload = {
      workerName: worker.name,
      workerType: worker.type,
      description,
      ...(referenceMaterial ? { referenceMaterial } : {}),
    };

    const msg = await anthropic.messages.create({
      model,
      max_tokens: 12_000,
      ...(isDemoWorker ? { output_config: LOW_EFFORT } : {}),
      messages: [
        {
          role: "user",
          content: JSON.stringify(userPayload),
        },
      ],
      system: CLAUDE_SYSTEM,
    });

    const block = msg.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") {
      throw new Error("Claude returned no text content.");
    }

    const { general_prompt, begin_message } = parseRetellConfigJson(
      block.text,
    );

    const retell = new Retell({ apiKey: retellKey });

    const llm = await retell.llm.create({
      general_prompt,
      begin_message: begin_message ?? null,
      start_speaker: begin_message ? "agent" : "user",
    });

    const webhookUrl = process.env.RETELL_WEBHOOK_URL?.trim();

    const agent = await retell.agent.create({
      agent_name: worker.name,
      response_engine: { type: "retell-llm", llm_id: llm.llm_id },
      voice_id: voiceId,
      ...(webhookUrl
        ? {
            webhook_url: webhookUrl,
            webhook_events: [
              "call_started",
              "call_ended",
              "call_analyzed",
              "transcript_updated",
            ],
          }
        : {}),
    });

    await ctx.runMutation(internal.workers.setRetellAgentId, {
      workerId,
      retellAgentId: agent.agent_id,
    });

    return {
      retellAgentId: agent.agent_id,
      retellLlmId: llm.llm_id,
    };
  },
});
