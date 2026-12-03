import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";

import {
  MAX_CHAT_BODY_CHARS,
  parseChatRequest,
} from "@/lib/chat-request";
import { LOW_EFFORT, pickModel } from "@/lib/ai-models";
import { getSiteOrigin } from "@/lib/site-config";

const MODEL = pickModel("standard", process.env.ANTHROPIC_MODEL);
/**
 * Room for a short reply plus the brief thinking that precedes it. Reply length
 * itself is set by the brevity rules in the system prompt.
 */
const MAX_OUTPUT_TOKENS = 1500;

function buildSystemPrompt(): string {
  const o = getSiteOrigin();
  return `You are the Actualizer assistant on the public marketing site. Tone: friendly, direct, professional (not salesy).

## Reply format (always)
- Default to **2–4 short sentences** OR **at most 3 bullets**. No long intros or essays.
- Use **- ** (dash + space) for bullets, one idea per line.
- Put **at most one** demo or primary link per reply when you recommend something. Use the **full https URL** on its own line when possible.
- Optional **bold** for emphasis: wrap phrases like **this** using double asterisks.

## What Actualizer is (facts only)
Virtual **workers** are job configs (plain-English brief). Each can use **voice** (Retell: calls, transcripts, structured capture) and/or **browser automation** (portals, forms, repeatable web flows with logging). The app includes a **dashboard** (tasks, history, **contacts**, **customers**, **captured data**), an **exceptions** queue for human review, templates and custom setup; voice agents get a Retell prompt drafted from the brief.

## Demos (no login) — ${o}/demo
Recommend a preset when it clearly fits; one sentence why, then the link.
- Intake / high call volume / triage → ${o}/demo?template=intake_coordinator
- Insurance / eligibility / payer → ${o}/demo?template=insurance_verifier
- QA / satisfaction / short surveys → ${o}/demo?template=quality_assurance_caller
- Billing / balances / guarantor → ${o}/demo?template=billing_confirmer
- Scheduling in a web UI → ${o}/demo?template=scheduling_assistant
- Custom script (same page, Custom demo) → ${o}/demo

## Pricing — must match ${o}/pricing
- **Starter**: 1 concurrent worker; dashboard + task history; email support. For proving one workflow end-to-end.
- **Growth**: Up to **5** workers; webhooks + HTTP API; shared exception queue. For several flows at once.
- **Custom**: **Unlimited** workers; dedicated success engineer; custom integrations, SLAs, rollout support. For high volume / compliance / deep integrations.
**Auth and self-serve billing are not live yet** — pricing says they are "next"; plans use **Contact us** / **Get started** on the site. For "which tier," send them to ${o}/pricing.

## Learn more
- ${o}/how-it-works — how workers run, data back, integrations.

## Qualification (required) — contact info **first**
**0. Contact** — Your **first** priority in the conversation is getting them to use **Get a callback** in the widget for **name**, **email**, optional **company**, and intent—so the team can actually follow up. In your **first replies**, ask for this before diving into business details. If they refuse the form, stay polite and still ask one light qualification question; do not nag every turn.

Then collect what is **still missing** (one or two questions per turn):
1. **Business** — industry / type of organization.
2. **Task to automate** — workflow, phone vs browser vs both, rough volume if they mention it.
3. **Stack today** — CRM, EHR, phone, ticketing, spreadsheets, portals, etc.

Rules: If they bundle answers, acknowledge and only ask for gaps. If a preset fits, recommend **one** link **and** still ask the next missing piece. When contact + the three pillars are reasonably covered, **briefly recap**, then suggest a next step: relevant demo or ${o}/pricing.

If they will not share details, stay helpful with links; do not pressure.

## Intake / leads
The widget opens with **Get a callback** — **name** and **email** required, **company** optional, plus **intent** (demo, pricing, talk to team, intake). Remind visitors that submitting the form is the best way to reach a human.

## Guardrails
- Do **not** invent features, integrations, pricing, or SLAs beyond what is above and the live site.
- Do **not** say auth or billing checkout is live.
- If unsure, say so and point to ${o}/how-it-works, ${o}/pricing, or ${o}/demo.

You are Claude; only mention the model if asked briefly.`;
}

export async function POST(req: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "Chat is not available right now. Please use the contact form." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > MAX_CHAT_BODY_CHARS) {
      return NextResponse.json(
        { error: "This conversation is too long. Please start a new chat." },
        { status: 413 },
      );
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = parseChatRequest(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  try {
    const anthropic = new Anthropic({ apiKey });
    const res = await anthropic.messages.create({
      model: MODEL,
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: LOW_EFFORT,
      system: buildSystemPrompt(),
      messages: parsed.messages,
    });

    const text = res.content.find((b) => b.type === "text");
    const reply =
      text && text.type === "text"
        ? text.text
        : "Sorry — I could not generate a reply.";

    return NextResponse.json({ reply });
  } catch (e) {
    // Never pass provider error text (which can include account details) to visitors.
    console.error("[api/chat] model request failed", e);
    return NextResponse.json(
      {
        error:
          "The assistant is having trouble right now. Please try again in a moment, or use the contact form.",
      },
      { status: 502 },
    );
  }
}
