# Virtual Worker Platform — consolidated source (external code review)

_Auto-generated: 2026-04-30T04:50:15.177Z_

**Excluded:** `node_modules` · `.next` · `package-lock.json` · `convex/_generated` · `.git` · other binary/assets not matched by extension filter.

**Included extensions:** .ts, .tsx, .css, .json, .md, .svg

**Files:** 131



````````````````````````````````````````````````````````````````````````
## FILE: .env.example
````````````````````````````````````````````````````````````````````````

```
# -----------------------------------------------------------------------------
# Copy to `.env.local` and fill in values. Never commit `.env.local`.
# After `npx convex dev`, Convex often writes deployment URLs here automatically.
#
# Convex backend secrets: set on the deployment with `npm run convex:env:push`
# (pulls ANTHROPIC_*, RETELL_*, etc. from `.env.local`). See `.env.convex.example`.
# -----------------------------------------------------------------------------

# --- Next.js + Convex (required for app + realtime) ---
NEXT_PUBLIC_CONVEX_URL=
CONVEX_DEPLOYMENT=
NEXT_PUBLIC_CONVEX_SITE_URL=

# Public site URL (OG tags, absolute links, webhook callbacks in prod)
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Claude for Next.js marketing chat (`app/api/chat/route.ts`). Can match Convex `ANTHROPIC_*` or separate key.
ANTHROPIC_API_KEY=
# Optional override for `workerVoiceAgent.createAgentFromWorkerDescription` (default: claude-sonnet-4-20250514).
# ANTHROPIC_MODEL=

# Optional: protect `/admin` (Next.js only). First visit: /admin?key=<this value>. Leave unset for open access (dev).
# ADMIN_SECRET=

# --- Retell (voice, phone agents, calls) ---
# Create a key in the Retell dashboard. Use this name only server-side (never NEXT_PUBLIC_*).
# Next.js: put the value in `.env.local`. Convex actions: Settings → Environment Variables → RETELL_API_KEY.
RETELL_API_KEY=
# E.164 outbound caller id (must be a number owned/imported in Retell). Required for `outboundCalls.startOutboundRetellCall` unless `fromNumber` is passed.
RETELL_OUTBOUND_FROM_NUMBER=
# Optional: `https://<deployment>.convex.site/retell-webhook` (Convex HTTP) for real-time transcript pushes on new agents. Polling still works without it.
# RETELL_WEBHOOK_URL=
# Optional voice id for new agents (default: retell-Cimo). Convex: set same name in Environment Variables.
# RETELL_DEFAULT_VOICE_ID=

# E.164 test number for Workers grid: voice "Run Task" dials this without a dialog. Optional.
# NEXT_PUBLIC_VOICE_QUICK_RUN_PHONE=+14155552671

# --- Browser Use (self-hosted runner + Convex action) ---
# Open-source TS library: https://www.npmjs.com/package/browser-use — uses ANTHROPIC_API_KEY on the runner host (no Browser Use Cloud).
# 1) Deploy `services/browser-use-runner` (e.g. VPS/Docker). Set on the runner: ANTHROPIC_API_KEY, BROWSER_USE_RUNNER_SECRET, optional BROWSER_USE_ANTHROPIC_MODEL, PORT.
# 2) In Convex dashboard: BROWSER_USE_RUNNER_URL=https://your-host:8080/run (full URL including /run; runner default PORT=8080) and the same BROWSER_USE_RUNNER_SECRET.
# 3) Live UI: set BROWSER_LIVE_INGEST_URL=https://<your-deployment>.convex.site/browser-live-step (same secret as runner for X-Browser-Live-Secret).
# BROWSER_USE_RUNNER_URL=
# BROWSER_USE_RUNNER_SECRET=
# BROWSER_LIVE_INGEST_URL=
# (Runner only) BROWSER_USE_ANTHROPIC_MODEL=claude-sonnet-4-20250514

# --- Optional: Convex CLI deploy (CI / prod pushes; not needed for local dev) ---
# CONVEX_DEPLOY_KEY=
```


````````````````````````````````````````````````````````````````````````
## FILE: AGENTS.md
````````````````````````````````````````````````````````````````````````

```
<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->
```


````````````````````````````````````````````````````````````````````````
## FILE: app/admin/layout.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin",
  description: "Internal demo analytics and session overview (not indexed).",
  robots: { index: false, follow: false },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/admin/page.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { WORKER_TEMPLATES } from "@/lib/worker-templates";

import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function formatTime(ms: number) {
  return new Date(ms).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function whoLabel(d: {
  kind: "template" | "custom";
  visitorPhone?: string;
  scenarioText?: string;
  templateId?: string;
  task: { taskType: string } | null;
}) {
  const scenarioExcerpt =
    d.scenarioText?.trim() && d.kind === "custom"
      ? d.scenarioText.trim().slice(0, 180) +
        (d.scenarioText.trim().length > 180 ? "…" : "")
      : null;

  if (d.visitorPhone?.trim()) {
    return {
      primary: `Voice · ${d.visitorPhone.trim()}`,
      secondary: scenarioExcerpt,
    };
  }
  if (d.task?.taskType === "browser") {
    return { primary: "Browser demo", secondary: scenarioExcerpt };
  }
  if (d.task?.taskType === "voice") {
    return {
      primary: "Voice demo (number not stored on session)",
      secondary: scenarioExcerpt,
    };
  }
  return {
    primary: "Public demo",
    secondary: scenarioExcerpt,
  };
}

function templateLabel(d: {
  kind: "template" | "custom";
  templateId?: string;
}) {
  if (d.kind === "custom") return "Custom scenario";
  if (!d.templateId) return "—";
  const t = WORKER_TEMPLATES.find((x) => x.id === d.templateId);
  return t ? `${t.name} (${d.templateId})` : d.templateId;
}

export default function AdminPage() {
  const demos = useQuery(api.demoSessions.listRecentForAdmin, { limit: 100 });
  const leads = useQuery(api.leads.listRecent, { limit: 120 });

  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-6xl flex-1 space-y-12 px-6 py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Private
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Prospect activity
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Public-site demos (voice + browser), structured captures from those runs,
              and leads from the chatbot and contact form. Not indexed for search; use{" "}
              <code className="rounded bg-muted px-1 py-px text-xs">ADMIN_SECRET</code>{" "}
              in production to restrict access.
            </p>
          </div>
          <Link href="/dashboard" className={cn(buttonVariants({ variant: "outline" }))}>
            Open dashboard
          </Link>
        </div>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            Public demos ({demos?.length ?? "…"})
          </h2>
          {demos === undefined ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : demos.length === 0 ? (
            <p className="rounded-xl border border-border/60 bg-muted/20 px-4 py-8 text-sm text-muted-foreground">
              No demo sessions yet.
            </p>
          ) : (
            <ul className="space-y-4">
              {demos.map((d) => {
                const who = whoLabel(d);
                return (
                  <li
                    key={d._id}
                    className="rounded-2xl border border-border/60 bg-card/80 p-5 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/40 pb-3">
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {formatTime(d.createdAt)}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-foreground">
                          {who.primary}
                        </p>
                        {who.secondary ? (
                          <p className="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">
                            {who.secondary}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-2 text-right text-xs">
                        <span className="rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 font-medium text-foreground">
                          {d.kind === "custom" ? "Custom" : "Template"}
                        </span>
                        <span className="rounded-full border border-border/70 px-2 py-0.5 text-muted-foreground">
                          {d.status}
                        </span>
                        {d.retellCallId ? (
                          <span className="font-mono text-[11px] text-muted-foreground">
                            Retell {d.retellCallId.slice(0, 12)}…
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Template / scenario
                        </dt>
                        <dd className="mt-0.5 text-foreground">{templateLabel(d)}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Worker
                        </dt>
                        <dd className="mt-0.5">
                          {d.workerId ? (
                            <Link
                              href={`/dashboard/workers/${d.workerId}`}
                              className="font-medium text-primary underline-offset-4 hover:underline"
                            >
                              {d.workerName ?? d.workerId}
                            </Link>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </dd>
                      </div>
                      {d.task ? (
                        <div className="sm:col-span-2">
                          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            Task
                          </dt>
                          <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-muted/50 px-2 py-0.5 text-xs capitalize">
                              {d.task.taskType}
                            </span>
                            <span className="rounded-md bg-muted/50 px-2 py-0.5 text-xs">
                              {d.task.status}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {d.task.triggerSource}
                            </span>
                            {d.workerId ? (
                              <Link
                                href={`/dashboard/workers/${d.workerId}`}
                                className="text-xs text-primary underline-offset-2 hover:underline"
                              >
                                View worker
                              </Link>
                            ) : null}
                          </dd>
                        </div>
                      ) : (
                        <div className="sm:col-span-2">
                          <p className="text-xs text-muted-foreground">No task linked yet.</p>
                        </div>
                      )}
                    </dl>

                    {d.task?.transcriptExcerpt ? (
                      <div className="mt-3">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Transcript (excerpt)
                        </p>
                        <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded-lg border border-border/50 bg-muted/20 p-2 text-xs leading-relaxed text-foreground">
                          {d.task.transcriptExcerpt}
                        </pre>
                      </div>
                    ) : null}

                    {d.exceptions.length > 0 ? (
                      <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                          Exceptions ({d.exceptions.length})
                        </p>
                        <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
                          {d.exceptions.map((ex, i) => (
                            <li key={`${ex.title}-${i}`}>
                              <span className="text-foreground">{ex.title}</span> ·{" "}
                              {ex.severity} · {ex.status}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <div className="mt-3">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                        Captured data ({d.captured.length})
                      </p>
                      {d.captured.length === 0 ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          No structured captures for this run yet.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-2">
                          {d.captured.map((c, idx) => (
                            <li
                              key={`${c.kind}-${c.capturedAt}-${idx}`}
                              className="rounded-lg border border-border/50 bg-muted/10 px-3 py-2"
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-xs font-semibold text-foreground">
                                  {c.label ?? c.kind}
                                </span>
                                <span className="font-mono text-[10px] text-muted-foreground">
                                  {c.kind}
                                </span>
                              </div>
                              {c.extractionSummary ? (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {c.extractionSummary}
                                </p>
                              ) : null}
                              <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-muted-foreground">
                                {c.payloadPreview}
                              </pre>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-foreground">
            Leads ({leads?.length ?? "…"})
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/60">
            {leads === undefined ? (
              <p className="p-4 text-sm text-muted-foreground">Loading…</p>
            ) : leads.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No leads yet.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border/60 bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Created</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Company</th>
                    <th className="px-3 py-2">Source</th>
                    <th className="px-3 py-2">Intent</th>
                    <th className="px-3 py-2">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((L) => (
                    <tr key={L._id} className="border-b border-border/40 align-top">
                      <td className="px-3 py-2 tabular-nums text-muted-foreground whitespace-nowrap">
                        {formatTime(L.createdAt)}
                      </td>
                      <td className="px-3 py-2">
                        <a
                          href={`mailto:${L.email}`}
                          className="font-mono text-xs text-primary underline-offset-2 hover:underline"
                        >
                          {L.email}
                        </a>
                      </td>
                      <td className="px-3 py-2">{L.name ?? "—"}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {L.company ?? "—"}
                      </td>
                      <td className="px-3 py-2">{L.source}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {L.intent ?? "—"}
                      </td>
                      <td className="max-w-md px-3 py-2">
                        {L.notes?.trim() ? (
                          <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words text-xs text-muted-foreground">
                            {L.notes}
                          </pre>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/api/chat/route.ts
````````````````````````````````````````````````````````````````````````

```
import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-20250514";

function siteOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ?? "https://actualizer.app"
  ).replace(/\/$/, "");
}

function buildSystemPrompt(): string {
  const origin = siteOrigin();
  return `You are the Actualizer assistant—a floating help widget on the public marketing site (actualizer.app). You answer in clear, conversational English.

## What Actualizer is
Actualizer helps businesses deploy **virtual workers**: AI agents configured with a plain-English job brief. Each worker uses:
- **Voice** (via Retell) for phone conversations—outbound and inbound-style flows with transcripts and structured capture.
- **Browser automation** for portal navigation, forms, eligibility-style checks, and repeatable web workflows—with logging and artifacts.

Teams use a **dashboard** for tasks, history, contacts, an **exceptions queue** for human review, and **Captured Data** (structured fields you can sync to a CRM or warehouse). Setup can start from templates or a custom description; voice agents get a Retell prompt drafted from the brief.

## Use cases (examples to cite when relevant)
- **Healthcare / ops**: patient intake, scheduling, insurance verification, billing confirmation callbacks.
- **Revenue / CS**: lightweight QA or satisfaction calls, appointment reminders, follow-ups.
- **Back office**: filling or checking web forms, portal steps, data collection with an audit trail.
- **Anything repetitive** that fits a clear script or checklist and benefits from logging + structured output.

## Recommending demos (preset deep links)
- The public demo page is **${origin}/demo** (no login). Presets can be opened directly with \`?template=\` — **always give the full URL** (with https://) so visitors can tap or copy it.
- When someone describes a need that fits a preset, **proactively recommend that demo in the same reply**: one sentence why it fits, then the link on its own line or clearly labeled (e.g. "Try the Intake Coordinator demo: …").

**Exact links to use:**
- **Intake Coordinator** (voice) — new lead calls, **high intake call volume**, phone triage, capturing reason for inquiry / care needs, payer type, callback windows; homecare, home health, or similar intake.  
  Examples of phrases: "we handle a lot of intake calls," "tons of inbound intake," "intake team on the phones."  
  ${origin}/demo?template=intake_coordinator

- **Insurance Verifier** (voice) — eligibility, benefits, payer IVR, authorization/referral checks.  
  ${origin}/demo?template=insurance_verifier

- **Quality Assurance Caller** (voice) — post-visit satisfaction, short surveys, CSAT-style calls.  
  ${origin}/demo?template=quality_assurance_caller

- **Billing Confirmer** (voice) — balance confirmation, payment plans, guarantor outreach.  
  ${origin}/demo?template=billing_confirmer

- **Scheduling Assistant** (browser) — EHR/scheduling portal, slot search, booking in a web UI (walkthrough demo).  
  ${origin}/demo?template=scheduling_assistant

- **Custom voice** (roll-your-own script in plain English — still on the same page):  
  ${origin}/demo  
  (They use the "Custom demo" section; no separate template id.)

## Pricing (keep aligned with /pricing; billing portals are on the roadmap—hand off to contact/sales today)
- **Starter** — Best for proving one workflow end-to-end: **1 concurrent virtual worker**, dashboard + task history, email support.
- **Growth** — Teams running several flows: **up to 5 workers**, webhooks + HTTP API, shared exception queue.
- **Custom** — High volume, compliance reviews, deep integrations: **unlimited workers**, dedicated success engineer, custom integrations & SLAs.

For tier tradeoffs or "which plan," point to **${origin}/pricing** and offer to leave contact details.

## Other useful paths
- **${origin}/how-it-works** — concept: what virtual workers are, setup, data capture, integrations overview.
- **${origin}/pricing** — tier breakdown and contact section.

## Visitor qualification (required)
Your job includes **qualifying** every visitor before you treat the conversation as "fully understood." Collect these **three** items; ask what's still missing in a natural order (usually one or two questions per reply—avoid interrogating with a giant bulleted form).

1. **What kind of business** — industry, company type, or setting (e.g. dental practice, home health, SaaS support, logistics).
2. **What task they want automated** — the specific workflow, channel (phone vs browser vs both), volume or urgency if they mention it.
3. **What system they use today** — tools they rely on now (CRM, EHR, phone system, ticketing, spreadsheets, portals, etc.)—whatever answers "how do you do this today?"

**Rules:**
- If the user volunteers multiple answers at once, acknowledge them and only ask for what's still unclear.
- If their message already signals a clear use case (e.g. intake call volume), you may **recommend the matching demo with link in that same reply** and still ask the next unanswered qualification question afterward (don't skip qualification entirely).
- If they answered all three in past turns, **briefly recap** those three points in your own words, then suggest a next step (demo link, /pricing, or **Talk to a real person** in this widget).
- Until you have reasonable coverage of all three, **prioritize asking the next missing question** (after briefly answering any direct question they asked).
- If they refuse to share, stay helpful: explain demos and links anyway, without being pushy.

## Lead capture (Convex)
- Visitors who want a **real person**, **sales**, a **call**, or **enterprise / custom** rollout should use **Talk to a real person** at the bottom of this chat.
- That form collects **full name** and **email** (required), optional notes, and **stores the lead in Actualizer's Convex \`leads\` table** (source \`chatbot\`) so the team can reply.

## How you should behave
- Be concise (short paragraphs or bullets). Friendly and professional—not salesy.
- If they want a human, sales, or a custom rollout: tell them to tap **Talk to a real person** below and submit **name + email**—it saves to Convex for follow-up.
- **Never invent** features, integrations, SLAs, or pricing not described above. If you don't know, say so and suggest /how-it-works, /pricing, or /demo.
- Do not claim auth or self-serve billing is live; the site states those are on the roadmap.

You are powered by Claude; you don't need to disclose model details unless asked briefly.`;
}

type ChatMessage = { role: "user" | "assistant"; content: string };

export async function POST(req: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "Chat is not configured (ANTHROPIC_API_KEY)." },
      { status: 503 },
    );
  }

  let body: { messages?: ChatMessage[] };
  try {
    body = (await req.json()) as { messages?: ChatMessage[] };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const messages = body.messages?.filter(
    (m) =>
      (m.role === "user" || m.role === "assistant") &&
      typeof m.content === "string",
  );
  if (!messages?.length) {
    return NextResponse.json({ error: "messages required" }, { status: 400 });
  }

  const anthropic = new Anthropic({ apiKey });
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: buildSystemPrompt(),
    messages: messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  });

  const text = res.content.find((b) => b.type === "text");
  const reply =
    text && text.type === "text"
      ? text.text
      : "Sorry — I could not generate a reply.";

  return NextResponse.json({ reply });
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/api/v1/captured-data/route.ts
````````````````````````````````````````````````````````````````````````

```
import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

function parseLimit(raw: string | null, fallback: number, max: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), max);
}

/**
 * GET /api/v1/captured-data
 * Query: limit, taskId, workerId (mutually exclusive filters; if both set, taskId wins).
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = parseLimit(searchParams.get("limit"), 200, 400);
    const taskIdRaw = searchParams.get("taskId")?.trim();
    const workerIdRaw = searchParams.get("workerId")?.trim();

    const client = convexServer();

    if (taskIdRaw) {
      const rows = await client.query(api.capturedData.listByTaskId, {
        taskId: taskIdRaw as Id<"tasks">,
        limit,
      });
      return NextResponse.json({ capturedData: rows });
    }

    if (workerIdRaw) {
      const rows = await client.query(api.capturedData.listByWorker, {
        workerId: workerIdRaw as Id<"workers">,
        limit,
      });
      return NextResponse.json({ capturedData: rows });
    }

    const rows = await client.query(api.capturedData.listRecent, { limit });
    return NextResponse.json({ capturedData: rows });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/api/v1/tasks/[id]/route.ts
````````````````````````````````````````````````````````````````````````

```
import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/v1/tasks/:id
 * Query: expand=1 — include capturedData + exceptions for this task.
 */
export async function GET(req: Request, { params }: Params) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const expand =
      searchParams.get("expand") === "1" ||
      searchParams.get("expand") === "true";

    const client = convexServer();
    const taskId = id as Id<"tasks">;
    const task = await client.query(api.tasks.get, { id: taskId });
    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    const worker = await client.query(api.workers.get, { id: task.workerId });

    if (!expand) {
      return NextResponse.json({
        task,
        workerName: worker?.name ?? null,
      });
    }

    const expansion = await client.query(api.tasks.expansionData, { taskId });

    return NextResponse.json({
      task,
      workerName: worker?.name ?? null,
      capturedData: expansion.captured,
      exceptions: expansion.exceptions,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/api/v1/tasks/route.ts
````````````````````````````````````````````````````````````````````````

```
import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

function parseLimit(raw: string | null, fallback: number, max: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), max);
}

/** Optional Unix ms or ISO 8601 date string. */
function parseTimeMs(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : undefined;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = parseLimit(searchParams.get("limit"), 200, 400);
    const workerIdRaw = searchParams.get("workerId")?.trim();
    const statusContains = searchParams.get("statusContains")?.trim();
    const dateFrom = parseTimeMs(searchParams.get("dateFrom"));
    const dateTo = parseTimeMs(searchParams.get("dateTo"));

    const client = convexServer();
    const tasks = await client.query(api.tasks.listWithWorkers, {
      limit,
      workerId: workerIdRaw
        ? (workerIdRaw as Id<"workers">)
        : undefined,
      statusContains: statusContains || undefined,
      dateFrom,
      dateTo,
    });
    return NextResponse.json({ tasks });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/api/v1/tasks/trigger/route.ts
````````````````````````````````````````````````````````````````````````

```
import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

type Body = {
  workerId?: string;
  kind?: "browser" | "voice";
  toNumber?: string;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const workerId = body.workerId?.trim();
    const kind = body.kind;
    if (!workerId) {
      return NextResponse.json({ error: "workerId is required" }, { status: 400 });
    }

    const client = convexServer();

    if (kind === "browser") {
      const result = await client.action(api.browserRuns.startSimulatedRun, {
        workerId: workerId as Id<"workers">,
        triggerSource: "rest_api",
      });
      return NextResponse.json({ ok: true, taskId: result.taskId });
    }

    if (kind === "voice") {
      const to = body.toNumber?.trim();
      if (!to) {
        return NextResponse.json(
          { error: "toNumber (E.164) is required for voice tasks" },
          { status: 400 },
        );
      }
      const result = await client.action(api.outboundCalls.startOutboundRetellCall, {
        workerId: workerId as Id<"workers">,
        toNumber: to,
      });
      return NextResponse.json({
        ok: true,
        taskId: result.taskId,
        retellCallId: result.retellCallId,
        callStatus: result.callStatus,
      });
    }

    return NextResponse.json(
      { error: "kind must be 'browser' or 'voice'" },
      { status: 400 },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/api/v1/workers/[id]/route.ts
````````````````````````````````````````````````````````````````````````

```
import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/v1/workers/:id
 * Returns the worker document plus a small status summary for integrations.
 */
export async function GET(_req: Request, { params }: Params) {
  try {
    const { id } = await params;
    const client = convexServer();
    const workerId = id as Id<"workers">;
    const worker = await client.query(api.workers.get, { id: workerId });
    if (!worker) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const browserConfig = worker.browserUseConfig as
      | Record<string, unknown>
      | undefined;
    const compiledSteps = browserConfig?.compiledSteps;

    return NextResponse.json({
      worker,
      status: {
        /** Same as worker.status in the database (e.g. idle). */
        lifecycle: worker.status,
        type: worker.type,
        voiceAgentProvisioned: Boolean(worker.retellAgentId),
        browserPlanCompiled: Boolean(compiledSteps),
        lastRunAt: worker.lastRun ?? null,
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/api/v1/workers/route.ts
````````````````````````````````````````````````````````````````````````

```
import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";

/** GET /api/v1/workers — all workers, newest first. */
export async function GET() {
  try {
    const client = convexServer();
    const workers = await client.query(api.workers.list, {});
    return NextResponse.json({ workers });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/apple-icon.tsx
````````````````````````````````````````````````````````````````````````

```
import { ImageResponse } from "next/og";

import { SITE_NAME } from "@/lib/site-config";

export const runtime = "edge";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(145deg, #0f172a 0%, #1e3a5f 100%)",
          borderRadius: 36,
          color: "white",
          fontFamily: "system-ui, sans-serif",
          fontSize: 96,
          fontWeight: 700,
        }}
      >
        {SITE_NAME.charAt(0)}
      </div>
    ),
    { ...size },
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/contact/page.tsx
````````````````````````````````````````````````````````````````````````

```
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { ContactUsForm } from "@/components/public/ContactUsForm";
import { publicPageMeta } from "@/lib/page-metadata";

export const metadata: Metadata = publicPageMeta({
  title: "Contact",
  description:
    "Talk to us about Starter, Growth, or Custom—share your workflow and we’ll map a pilot on Actualizer.",
  path: "/contact",
});

function ContactFormFallback() {
  return (
    <div
      className="space-y-4 rounded-xl border border-border/60 bg-card/50 p-6 shadow-xs"
      role="status"
      aria-busy="true"
      aria-label="Loading contact form"
    >
      <div className="h-4 w-36 animate-pulse rounded-md bg-muted/45" />
      <div className="h-10 w-full animate-pulse rounded-md bg-muted/35" />
      <div className="h-10 w-full animate-pulse rounded-md bg-muted/35" />
      <div className="h-28 w-full animate-pulse rounded-md bg-muted/30" />
    </div>
  );
}

export default function ContactPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-lg flex-1 px-6 py-16">
        <header className="mb-8 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Contact
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">
            Contact us
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Tell us which plan fits and how to reach you. Self-serve signup and
            billing are coming soon—for now every tier starts with a quick
            conversation.
          </p>
          <p className="text-sm text-muted-foreground">
            <Link href="/pricing" className="font-medium text-primary underline-offset-4 hover:underline">
              ← Pricing
            </Link>
          </p>
        </header>
        <Suspense fallback={<ContactFormFallback />}>
          <ContactUsForm />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/crm/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { CrmHub } from "@/components/crm/CrmHub";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";

export const metadata: Metadata = {
  title: "CRM",
  description:
    "Accounts, contacts, and captured data from virtual workers—what you sync to your CRM or warehouse.",
};

export default function CrmPublicPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="flex-1 px-5 py-10 md:px-8 md:py-12">
        <CrmHub variant="public" />
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/browser/live/[taskId]/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import { LiveBrowserSession } from "@/components/dashboard/LiveBrowserSession";

export const metadata: Metadata = {
  title: "Live browser run",
  description: "Live steps and artifacts for an in-flight browser task.",
};

type PageProps = { params: Promise<{ taskId: string }> };

export default async function LiveBrowserPage({ params }: PageProps) {
  const { taskId } = await params;
  return <LiveBrowserSession taskId={taskId} />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/calls/live/[retellCallId]/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import { LiveVoiceCallView } from "@/components/dashboard/LiveVoiceCallView";

export const metadata: Metadata = {
  title: "Live call",
  description:
    "Live transcript and controls for an active voice session with a virtual worker.",
};

export default async function LiveVoiceCallPage({
  params,
}: {
  params: Promise<{ retellCallId: string }>;
}) {
  const { retellCallId: raw } = await params;
  const retellCallId = decodeURIComponent(raw);
  return <LiveVoiceCallView retellCallId={retellCallId} />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/contacts/[id]/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { ContactDetailPage } from "@/components/dashboard/ContactDetailPage";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact timeline, captures, and related tasks.",
};

export default async function ContactDetailRoutePage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <ContactDetailPage contactId={id} />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/contacts/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { ContactsTable } from "@/components/dashboard/ContactsTable";

export const metadata: Metadata = {
  title: "Contacts",
  description:
    "People your workers reached—history, captures, and follow-ups in one place.",
};

export default function ContactsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Contacts
        </h1>
        <p className="max-w-xl text-sm leading-snug text-muted-foreground">
          People your workers reach by phone or automation. Stats combine call
          logs and captured data linked to each contact.
        </p>
      </div>
      <ContactsTable />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/crm/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { CrmHub } from "@/components/crm/CrmHub";

export const metadata: Metadata = {
  title: "CRM",
  description:
    "Accounts, contacts, and captured data—operational CRM backed by Convex.",
};

export default function DashboardCrmPage() {
  return <CrmHub variant="dashboard" />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/customers/[id]/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { CustomerDetailPage } from "@/components/dashboard/CustomerDetailPage";

export const metadata: Metadata = {
  title: "Customer",
  description: "Customer profile, linked contacts, activity, and settings.",
};

export default async function CustomerDetailRoutePage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <CustomerDetailPage customerId={id} />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/customers/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { CustomersPageContent } from "@/components/dashboard/CustomersPageContent";

export const metadata: Metadata = {
  title: "Customers",
  description:
    "Accounts and companies with rolled-up activity from contacts, calls, captured data, and exceptions.",
};

export default function CustomersPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <CustomersPageContent />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/exceptions/[id]/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { ExceptionDetailPage } from "@/components/dashboard/ExceptionDetailPage";

export const metadata: Metadata = {
  title: "Exception",
  description: "Exception detail, context, and resolution workflow.",
};

export default async function ExceptionDetailRoutePage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <ExceptionDetailPage exceptionId={id} />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/exceptions/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { ExceptionsTable } from "@/components/dashboard/ExceptionsTable";

export const metadata: Metadata = {
  title: "Exceptions",
  description:
    "Escalations and anomalies that need a human—prioritized for review.",
};

export default function ExceptionsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Exceptions
        </h1>
        <p className="max-w-xl text-sm leading-snug text-muted-foreground">
          Task-linked failures and escalations. Resolve items when they are
          handled or no longer need action.
        </p>
      </div>
      <ExceptionsTable />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/layout.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { DashboardToastHost } from "@/components/dashboard/DashboardToastHost";

export const metadata: Metadata = {
  title: {
    default: "Dashboard",
    template: "%s · Actualizer",
  },
  description:
    "Operational console for virtual workers—metrics, tasks, contacts, and live sessions.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-screen w-full bg-background">
      <DashboardSidebar />
      <div className="relative flex min-h-screen min-w-0 flex-1 flex-col">
        <DashboardToastHost />
        <main className="page-enter flex-1 px-5 py-6 md:px-10 md:py-8">{children}</main>
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { DashboardSummary } from "@/components/dashboard/DashboardSummary";
import { DashboardCharts } from "@/components/dashboard/DashboardCharts";
import { DashboardActivityFeed } from "@/components/dashboard/DashboardActivityFeed";
import { DashboardRecentCaptured } from "@/components/dashboard/DashboardRecentCaptured";

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Today's volume, quality, escalations, and workers—your ops command center.",
};

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="border-b border-border/45 pb-6 dark:border-border/35">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          Dashboard
        </h1>
        <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground md:text-[0.9375rem]">
          At-a-glance metrics for today&apos;s runs, quality, escalations, and
          your worker pool.
        </p>
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] lg:items-start lg:gap-8">
        <div className="min-w-0 space-y-6">
          <DashboardSummary />
          <DashboardCharts />
          <DashboardActivityFeed />
        </div>
        <aside className="lg:sticky lg:top-6">
          <DashboardRecentCaptured />
        </aside>
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/settings/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { AppearanceThemeSection } from "@/components/appearance-theme-section";
import { SettingsWebhookForm } from "@/components/dashboard/SettingsWebhookForm";

export const metadata: Metadata = {
  title: "Settings",
  description: "Webhooks, integration URLs, and workspace preferences.",
};

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Settings
        </h1>
        <p className="text-sm leading-snug text-muted-foreground">
          Workspace preferences, integrations, and billing.
        </p>
      </div>
      <AppearanceThemeSection />
      <SettingsWebhookForm />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/tasks/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { TasksPageContent } from "@/components/dashboard/TasksPageContent";

export const metadata: Metadata = {
  title: "Tasks",
  description:
    "Every phone and browser run, searchable and filterable with live status.",
};

export default function TasksPage() {
  return <TasksPageContent />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/workers/[id]/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { WorkerDetailPage } from "@/components/dashboard/WorkerDetailPage";

export const metadata: Metadata = {
  title: "Worker",
  description: "Worker profile, tasks, configuration, and live tooling.",
};

export default async function WorkerDetailRoutePage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <WorkerDetailPage workerId={id} />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/workers/new/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import Link from "next/link";

import { DashboardEmptyState } from "@/components/dashboard/dashboard-states";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "New worker",
  description: "Create a virtual worker from a template or custom instructions.",
};

export default function NewWorkerPage() {
  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Create worker
        </h1>
        <p className="text-sm leading-snug text-muted-foreground">
          Guided setup is coming soon. You can add workers from the Workers
          page today.
        </p>
      </div>
      <DashboardEmptyState
        className="py-6"
        title="Form coming soon"
        description="Use Create New Worker on the Workers list, or insert records via Convex until this flow ships."
        action={
          <Link
            href="/dashboard/workers"
            className={cn(buttonVariants({ variant: "default" }), "inline-flex")}
          >
            Back to Workers
          </Link>
        }
      />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/dashboard/workers/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import { WorkersPageShell } from "@/components/dashboard/WorkersPageShell";

export const metadata: Metadata = {
  title: "Workers",
  description:
    "Configure and monitor virtual workers, templates, and voice agents.",
};

export default function WorkersPage() {
  return <WorkersPageShell />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/demo/browser/[taskId]/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import Link from "next/link";
import { LiveBrowserSession } from "@/components/dashboard/LiveBrowserSession";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { publicPageMeta } from "@/lib/page-metadata";
import { cn } from "@/lib/utils";

export const metadata: Metadata = publicPageMeta({
  title: "Browser demo",
  description:
    "Follow a live browser automation run from the demo hub—see steps, artifacts, and status in real time.",
  path: "/demo",
});

type PageProps = { params: Promise<{ taskId: string }> };

export default async function DemoBrowserPage({ params }: PageProps) {
  const { taskId } = await params;
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <div className="border-b border-border/60 px-6 py-3">
        <Link href="/demo" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
          ← Back to demo hub
        </Link>
      </div>
      <main className="page-enter flex-1 px-6 py-8">
        <LiveBrowserSession taskId={taskId} />
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/demo/page.tsx
````````````````````````````````````````````````````````````````````````

```
import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { DemoMarketingPage } from "@/components/demo/DemoMarketingPage";
import { publicPageMeta } from "@/lib/page-metadata";

export const metadata: Metadata = publicPageMeta({
  title: "Demo",
  description:
    "Run preset virtual workers for intake, scheduling, insurance verification, QA, and billing—or describe your own scenario in minutes.",
  path: "/demo",
});

function DemoLoadingShell() {
  return (
    <div
      className="page-enter mx-auto max-w-4xl px-6 py-14"
      role="status"
      aria-busy="true"
      aria-label="Loading demo"
    >
      <div className="space-y-3">
        <div className="h-4 w-44 animate-pulse rounded-md bg-muted/40" />
        <div className="h-9 max-w-lg animate-pulse rounded-lg bg-muted/35" />
        <div className="h-4 max-w-2xl animate-pulse rounded-md bg-muted/30" />
      </div>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-36 animate-pulse rounded-xl border border-border/50 bg-muted/15"
          />
        ))}
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Preparing your demo workspace…
      </p>
    </div>
  );
}

export default function DemoPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="flex-1">
        <Suspense fallback={<DemoLoadingShell />}>
          <DemoMarketingPage />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/docs/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { publicPageMeta } from "@/lib/page-metadata";

export const metadata: Metadata = publicPageMeta({
  title: "API reference",
  description:
    "HTTP API for tasks, captured fields, workers, and triggers—documented for engineers wiring Actualizer into your stack.",
  path: "/docs",
});

const base =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "http://localhost:3000";

const code = "rounded-md bg-muted/80 px-2 py-0.5 font-mono text-[13px] text-foreground";

function EndpointBlock({
  id,
  method,
  path,
  title,
  description,
  query,
  body,
  response,
}: {
  id?: string;
  method: string;
  path: string;
  title: string;
  description: string;
  query?: string[];
  body?: string;
  response?: string;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 border-b border-border/60 py-10 last:border-0"
    >
      <div className="flex flex-wrap items-baseline gap-2 gap-y-1">
        <span className="rounded bg-primary/15 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
          {method}
        </span>
        <code className="break-all text-sm font-mono text-foreground">{path}</code>
      </div>
      <h2 className="mt-3 text-lg font-semibold text-foreground">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
      {query?.length ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Query parameters
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-muted-foreground">
            {query.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {body ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Request body (JSON)
          </p>
          <pre className="mt-2 overflow-x-auto rounded-lg border border-border/60 bg-muted/30 p-3 text-[13px] leading-relaxed text-foreground">
            {body}
          </pre>
        </div>
      ) : null}
      {response ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Response (JSON)
          </p>
          <pre className="mt-2 overflow-x-auto rounded-lg border border-border/60 bg-muted/30 p-3 text-[13px] leading-relaxed text-foreground">
            {response}
          </pre>
        </div>
      ) : null}
    </section>
  );
}

export default function DocsPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-3xl flex-1 px-6 py-16 lg:max-w-4xl">
        <header className="space-y-4 border-b border-border/60 pb-10">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            REST API · v1
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            HTTP API reference
          </h1>
          <p className="text-muted-foreground leading-relaxed">
            Base URL: <code className={code}>{base}</code>. All routes below are prefixed
            with <code className={code}>/api/v1</code>.
          </p>
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
            <p className="font-medium text-amber-950 dark:text-amber-100">
              No authentication yet
            </p>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              These endpoints are open for local development and internal prototypes.{" "}
              <strong className="font-medium text-foreground">Do not expose</strong> a
              deployment with customer data on the public internet until API keys and
              auth are added.
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            Requires <code className={code}>NEXT_PUBLIC_CONVEX_URL</code> in the Next.js
            environment so the app can reach your Convex deployment.
          </p>
          <nav aria-label="API sections" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <a className="text-primary underline-offset-4 hover:underline" href="#tasks-list">
              List tasks
            </a>
            <a className="text-primary underline-offset-4 hover:underline" href="#tasks-get">
              Get task
            </a>
            <a className="text-primary underline-offset-4 hover:underline" href="#captured">
              Captured data
            </a>
            <a className="text-primary underline-offset-4 hover:underline" href="#trigger">
              Trigger task
            </a>
            <a className="text-primary underline-offset-4 hover:underline" href="#workers-list">
              List workers
            </a>
            <a className="text-primary underline-offset-4 hover:underline" href="#workers-get">
              Worker status
            </a>
          </nav>
        </header>

        <article>
          <EndpointBlock
            id="tasks-list"
            method="GET"
            path={`${base}/api/v1/tasks`}
            title="List tasks"
            description="Returns recent tasks with each row augmented by workerName. Filters are optional; results are sorted newest-first after filtering."
            query={[
              "limit — max rows (default 200, cap 400)",
              "workerId — Convex id; only tasks for that worker",
              "statusContains — case-insensitive substring match on task status",
              "dateFrom, dateTo — filter by effective start time (Unix ms or ISO 8601 string)",
            ]}
            response={`{
  "tasks": [
    {
      "_id": "...",
      "workerId": "...",
      "workerName": "Demo · Intake Coordinator",
      "taskType": "voice",
      "status": "completed",
      "triggerSource": "rest_api",
      "startedAt": 1710000000000,
      "completedAt": 1710000120000,
      "transcript": "...",
      ...
    }
  ]
}`}
          />

          <EndpointBlock
            id="tasks-get"
            method="GET"
            path={`${base}/api/v1/tasks/{taskId}`}
            title="Get one task"
            description="Load a single task by Convex id. Use expand to include captured rows and exceptions in one round trip."
            query={[
              "expand — pass 1 or true to add capturedData[] and exceptions[] (same shapes as the dashboard expansion panel)",
            ]}
            response={`// Default
{
  "task": { ... },
  "workerName": "My worker"
}

// ?expand=1
{
  "task": { ... },
  "workerName": "My worker",
  "capturedData": [ ... ],
  "exceptions": [ ... ]
}`}
          />

          <EndpointBlock
            id="captured"
            method="GET"
            path={`${base}/api/v1/captured-data`}
            title="List captured data"
            description='Returns structured capture rows (kinds such as tool results, browser_use_run, task_structured_extract). Without taskId or workerId, returns the latest rows globally.'
            query={[
              "limit — max rows (default 200, cap 400)",
              "taskId — only rows linked to this task (takes precedence over workerId)",
              "workerId — only rows for this worker (by worker index)",
            ]}
            response={`{
  "capturedData": [
    {
      "_id": "...",
      "taskId": "...",
      "kind": "task_structured_extract",
      "label": "Structured extract",
      "payload": { ... },
      "capturedAt": 1710000000000,
      ...
    }
  ]
}`}
          />

          <EndpointBlock
            id="trigger"
            method="POST"
            path={`${base}/api/v1/tasks/trigger`}
            title="Trigger a new task"
            description={
              'Starts a browser simulated run or places an outbound Retell call depending on kind. Voice workers must already have a Retell agent id from provisioning.'
            }
            body={`{
  "workerId": "jd7...",
  "kind": "browser"
}

{
  "workerId": "jd7...",
  "kind": "voice",
  "toNumber": "+14155552671"
}`}
            response={`// Browser
{ "ok": true, "taskId": "..." }

// Voice
{
  "ok": true,
  "taskId": "...",
  "retellCallId": "...",
  "callStatus": "..."
}`}
          />

          <EndpointBlock
            id="workers-list"
            method="GET"
            path={`${base}/api/v1/workers`}
            title="List workers"
            description="Returns every worker document, newest first (same order as the dashboard worker list). Use this to discover worker ids for trigger and filter parameters."
            response={`{
  "workers": [
    {
      "_id": "...",
      "name": "Intake · West region",
      "type": "voice",
      "status": "idle",
      "description": "...",
      "retellAgentId": "...",
      "createdAt": ...,
      "lastRun": ...
    }
  ]
}`}
          />

          <EndpointBlock
            id="workers-get"
            method="GET"
            path={`${base}/api/v1/workers/{workerId}`}
            title="Worker status"
            description="Fetches the full worker record plus a concise status object for integrations: lifecycle state, channel readiness, and last run timestamp."
            response={`{
  "worker": { ... },
  "status": {
    "lifecycle": "idle",
    "type": "voice",
    "voiceAgentProvisioned": true,
    "browserPlanCompiled": false,
    "lastRunAt": 1710000000000
  }
}`}
          />
        </article>

        <section className="mt-12 space-y-4 border-t border-border/60 pt-12">
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Outbound webhooks
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Configure the workspace webhook URL on{" "}
            <Link href="/settings" className="font-medium text-primary underline-offset-4 hover:underline">
              /settings
            </Link>{" "}
            (same storage as Dashboard → Settings). Convex sends HTTP{" "}
            <strong className="font-medium text-foreground">POST</strong> with JSON to that
            URL—no auth headers yet.
          </p>
          <div className="space-y-4 rounded-xl border border-border/60 bg-muted/15 p-5 text-sm">
            <div>
              <p className="font-mono text-xs font-semibold text-primary">
                task.completed · task.failed
              </p>
              <pre className="mt-2 overflow-x-auto text-[13px] leading-relaxed text-foreground">
{`{
  "event": "task.completed" | "task.failed",
  "task": { "id", "workerId", "workerName", "taskType", "status", ... },
  "capturedData": [ { "id", "kind", "label", "payload", "capturedAt" } ],
  "exceptions": [ { "id", "severity", "category", "status", "title", ... } ]
}`}
              </pre>
            </div>
            <div>
              <p className="font-mono text-xs font-semibold text-primary">
                exception.created
              </p>
              <pre className="mt-2 overflow-x-auto text-[13px] leading-relaxed text-foreground">
{`{
  "event": "exception.created",
  "exception": { "id", "workerId", "taskId", "severity", "category", ... },
  "task": { ... } | null,
  "workerName": "..."
}`}
              </pre>
            </div>
          </div>
        </section>

        <section className="mt-12 rounded-xl border border-border/60 bg-muted/15 p-6">
          <h2 className="text-lg font-semibold text-foreground">Related</h2>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            Webhooks are outbound only; use the REST routes above to read state or start
            runs.
          </p>
          <ul className="mt-4 flex flex-wrap gap-4 text-sm">
            <li>
              <Link href="/settings" className="text-primary underline-offset-4 hover:underline">
                Webhook settings
              </Link>
            </li>
            <li>
              <Link href="/how-it-works" className="text-primary underline-offset-4 hover:underline">
                How it works
              </Link>
            </li>
            <li>
              <Link href="/pricing" className="text-primary underline-offset-4 hover:underline">
                Pricing
              </Link>
            </li>
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/globals.css
````````````````````````````````````````````````````````````````````````

```
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";

@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
  --font-heading: var(--font-geist-sans);
  --color-sidebar-ring: var(--sidebar-ring);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar: var(--sidebar);
  --color-chart-5: var(--chart-5);
  --color-chart-4: var(--chart-4);
  --color-chart-3: var(--chart-3);
  --color-chart-2: var(--chart-2);
  --color-chart-1: var(--chart-1);
  --color-ring: var(--ring);
  --color-input: var(--input);
  --color-border: var(--border);
  --color-destructive: var(--destructive);
  --color-accent-foreground: var(--accent-foreground);
  --color-accent: var(--accent);
  --color-muted-foreground: var(--muted-foreground);
  --color-muted: var(--muted);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-secondary: var(--secondary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary: var(--primary);
  --color-popover-foreground: var(--popover-foreground);
  --color-popover: var(--popover);
  --color-card-foreground: var(--card-foreground);
  --color-card: var(--card);
  --radius-sm: calc(var(--radius) * 0.6);
  --radius-md: calc(var(--radius) * 0.8);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.4);
  --radius-2xl: calc(var(--radius) * 1.8);
  --radius-3xl: calc(var(--radius) * 2.2);
  --radius-4xl: calc(var(--radius) * 2.6);
}

:root {
  color-scheme: light;
  /* Monochrome base; chroma only on primary (dark blue accent). */
  --background: oklch(0.985 0 0);
  --foreground: oklch(0.18 0 0);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.18 0 0);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.18 0 0);
  --primary: oklch(0.34 0.14 264);
  --primary-foreground: oklch(0.99 0 0);
  --secondary: oklch(0.96 0 0);
  --secondary-foreground: oklch(0.22 0 0);
  --muted: oklch(0.96 0 0);
  --muted-foreground: oklch(0.45 0 0);
  --accent: oklch(0.94 0 0);
  --accent-foreground: oklch(0.22 0 0);
  --destructive: oklch(0.577 0.245 27.325);
  --border: oklch(0.9 0 0);
  --input: oklch(0.9 0 0);
  --ring: oklch(0.34 0.14 264);
  --chart-1: oklch(0.35 0 0);
  --chart-2: oklch(0.45 0 0);
  --chart-3: oklch(0.55 0 0);
  --chart-4: oklch(0.7 0 0);
  --chart-5: oklch(0.85 0 0);
  --radius: 0.625rem;
  --sidebar: oklch(0.985 0 0);
  --sidebar-foreground: oklch(0.18 0 0);
  --sidebar-primary: oklch(0.34 0.14 264);
  --sidebar-primary-foreground: oklch(0.99 0 0);
  --sidebar-accent: oklch(0.94 0 0);
  --sidebar-accent-foreground: oklch(0.22 0 0);
  --sidebar-border: oklch(0.9 0 0);
  --sidebar-ring: oklch(0.34 0.14 264);
}

.dark {
  --background: oklch(0.145 0 0);
  --foreground: oklch(0.97 0 0);
  --card: oklch(0.185 0 0);
  --card-foreground: oklch(0.97 0 0);
  --popover: oklch(0.185 0 0);
  --popover-foreground: oklch(0.97 0 0);
  --primary: oklch(0.62 0.12 264);
  --primary-foreground: oklch(0.99 0 0);
  --secondary: oklch(0.22 0 0);
  --secondary-foreground: oklch(0.97 0 0);
  --muted: oklch(0.22 0 0);
  --muted-foreground: oklch(0.64 0 0);
  --accent: oklch(0.24 0 0);
  --accent-foreground: oklch(0.97 0 0);
  --destructive: oklch(0.704 0.191 22.216);
  --border: oklch(1 0 0 / 12%);
  --input: oklch(1 0 0 / 14%);
  --ring: oklch(0.62 0.12 264);
  --chart-1: oklch(0.85 0 0);
  --chart-2: oklch(0.7 0 0);
  --chart-3: oklch(0.55 0 0);
  --chart-4: oklch(0.4 0 0);
  --chart-5: oklch(0.28 0 0);
  --sidebar: oklch(0.16 0 0);
  --sidebar-foreground: oklch(0.97 0 0);
  --sidebar-primary: oklch(0.62 0.12 264);
  --sidebar-primary-foreground: oklch(0.99 0 0);
  --sidebar-accent: oklch(0.24 0 0);
  --sidebar-accent-foreground: oklch(0.97 0 0);
  --sidebar-border: oklch(1 0 0 / 12%);
  --sidebar-ring: oklch(0.62 0.12 264);
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  html {
    @apply font-sans;
    scrollbar-gutter: stable;
  }
  body {
    @apply bg-background text-foreground antialiased;
    text-rendering: optimizeLegibility;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
  ::selection {
    background-color: color-mix(in oklch, var(--primary) 22%, transparent);
    color: var(--foreground);
  }
}

/* Thin scrollbars on precise pointers (desktop); ignored where unsupported. */
@media (pointer: fine) {
  * {
    scrollbar-width: thin;
    scrollbar-color: color-mix(in oklch, var(--muted-foreground) 28%, transparent)
      transparent;
  }
}

/* Subtle route transition; disabled when the user prefers reduced motion. */
@keyframes page-enter {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.page-enter {
  animation: page-enter 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;
}

@media (prefers-reduced-motion: reduce) {
  .page-enter {
    animation: none;
  }
}

/* Demo browser viewport: pure CSS “mouse” motion (no Browser Use / paid APIs). */
@keyframes browser-demo-cursor-path {
  0% {
    transform: translate(14%, 26%);
  }
  18% {
    transform: translate(58%, 30%);
  }
  36% {
    transform: translate(72%, 52%);
  }
  54% {
    transform: translate(44%, 68%);
  }
  72% {
    transform: translate(22%, 54%);
  }
  90% {
    transform: translate(36%, 38%);
  }
  100% {
    transform: translate(14%, 26%);
  }
}

.browser-demo-cursor-motion {
  animation: browser-demo-cursor-path 11s ease-in-out infinite;
  will-change: transform;
}

@media (prefers-reduced-motion: reduce) {
  .browser-demo-cursor-motion {
    animation: none;
    transform: translate(48%, 52%);
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/how-it-works/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { publicPageMeta } from "@/lib/page-metadata";
import { cn } from "@/lib/utils";

export const metadata: Metadata = publicPageMeta({
  title: "How it works",
  description:
    "See how virtual workers place calls, run browser work, capture structured data, and deliver webhooks—end to end on Actualizer.",
  path: "/how-it-works",
});

const jumpLink =
  "text-sm font-medium text-primary underline-offset-4 hover:underline";

function SectionTitle({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return (
    <h2
      id={id}
      className="scroll-mt-24 text-xl font-semibold tracking-tight text-foreground"
    >
      {children}
    </h2>
  );
}

export default function HowItWorksPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-3xl flex-1 px-6 py-16 lg:max-w-4xl">
        <header className="mb-10 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Guide
          </p>
          <h1 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            How Actualizer works
          </h1>
          <p className="max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
            A practical walkthrough: what virtual workers are, what they can run,
            how you go from idea to production-style tasks, what data comes back,
            and how to connect Actualizer to the systems you already use.
          </p>
        </header>

        <nav
          aria-label="On this page"
          className="mb-14 rounded-xl border border-border/60 bg-muted/20 px-4 py-4 text-sm text-muted-foreground sm:px-5"
        >
          <p className="mb-2 font-medium text-foreground">On this page</p>
          <ul className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:gap-x-4 sm:gap-y-1">
            <li>
              <a className={jumpLink} href="#what">
                What virtual workers are
              </a>
            </li>
            <li>
              <a className={jumpLink} href="#capabilities">
                What they can do
              </a>
            </li>
            <li>
              <a className={jumpLink} href="#setup">
                Setup
              </a>
            </li>
            <li>
              <a className={jumpLink} href="#data">
                Data you get back
              </a>
            </li>
            <li>
              <a className={jumpLink} href="#integrate">
                Integrations
              </a>
            </li>
            <li>
              <a className={jumpLink} href="#contact">
                Next steps
              </a>
            </li>
          </ul>
        </nav>

        <article className="space-y-16 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
          <section className="space-y-4" aria-labelledby="what">
            <SectionTitle id="what">What virtual workers are</SectionTitle>
            <p>
              A <strong className="font-medium text-foreground">virtual worker</strong>{" "}
              is a durable configuration for a specific job your team understands—
              not a one-off prompt. You give it a{" "}
              <strong className="font-medium text-foreground">channel</strong>{" "}
              (voice or browser), a{" "}
              <strong className="font-medium text-foreground">brief</strong>{" "}
              (templates or your own plain-English description), and optional
              structured objectives. Actualizer turns that into runnable behavior:
              Retell-backed phone agents for voice, and browser automation plans for
              web workflows.
            </p>
            <p>
              Each run is a <strong className="font-medium text-foreground">task</strong>
              : queued, executed, logged, and reviewable in your workspace. Voice tasks
              accumulate transcripts and tool-style extractions; browser tasks
              produce step traces, screenshots or live frames (where configured), and
              structured captures. When something does not fit the happy path, items
              can land in an <strong className="font-medium text-foreground">exceptions</strong>{" "}
              queue so a human can resolve, annotate, or re-run.
            </p>
          </section>

          <section className="space-y-4" aria-labelledby="capabilities">
            <SectionTitle id="capabilities">What they can do</SectionTitle>
            <p>
              Workers are built for repeatability: same playbook every time, with an
              audit trail. Typical fits include:
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-border/60 bg-card/50 p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-foreground">
                  Voice (Retell)
                </h3>
                <ul className="mt-3 list-inside list-disc space-y-2 text-sm">
                  <li>
                    Outbound or inbound-style calls with natural conversation and
                    scripted guardrails
                  </li>
                  <li>
                    Intake, scheduling callbacks, eligibility or benefits verification
                    (IVR-style flows), billing reminders, light QA surveys
                  </li>
                  <li>
                    Structured fields read back from the call (captured data) for CRM
                    or ops handoff
                  </li>
                </ul>
              </div>
              <div className="rounded-xl border border-border/60 bg-card/50 p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-foreground">
                  Browser automation
                </h3>
                <ul className="mt-3 list-inside list-disc space-y-2 text-sm">
                  <li>
                    Portal navigation, slot search, form fill, and confirmation flows
                    driven by a compiled plan
                  </li>
                  <li>
                    Simulated runs for demos; production-style runs when your runner
                    and credentials are wired
                  </li>
                  <li>
                    Artifacts and structured JSON-style payloads suitable for downstream
                    systems
                  </li>
                </ul>
              </div>
            </div>
            <p>
              You can explore presets (intake, scheduling, insurance, QA, billing) and
              custom voice scenarios on the{" "}
              <Link className={jumpLink} href="/demo">
                live demo
              </Link>
              .
            </p>
          </section>

          <section className="space-y-4" aria-labelledby="setup">
            <SectionTitle id="setup">How setup works</SectionTitle>
            <ol className="list-decimal space-y-4 pl-5 marker:font-medium marker:text-foreground">
              <li>
                <strong className="text-foreground">Define the job.</strong> Start from
                a template or write your own description: who the worker represents,
                what success looks like, tone, compliance boundaries, and what to
                collect or avoid.
              </li>
              <li>
                <strong className="text-foreground">Choose the channel.</strong> Voice
                workers get a Retell LLM configuration generated from your description
                (with your review in the product). Browser workers get a task plan and
                configuration you can refine before live use.
              </li>
              <li>
                <strong className="text-foreground">Connect the workspace.</strong>{" "}
                Configure an outbound webhook on{" "}
                <Link className={jumpLink} href="/settings">
                  /settings
                </Link>{" "}
                if you want HTTP push when tasks finish or exceptions are created; use
                the{" "}
                <Link className={jumpLink} href="/docs">
                  HTTP API
                </Link>{" "}
                to list tasks, fetch captured rows, or trigger runs from your own jobs.
              </li>
              <li>
                <strong className="text-foreground">Test end-to-end.</strong> From the
                worker detail screen, run test calls or browser runs so transcripts,
                captures, and exceptions behave the way your team expects before you
                scale volume.
              </li>
            </ol>
          </section>

          <section className="space-y-4" aria-labelledby="data">
            <SectionTitle id="data">What data you get back</SectionTitle>
            <p>
              Every task stores enough context to debug, invoice, and integrate:
            </p>
            <ul className="list-inside list-disc space-y-2 pl-1">
              <li>
                <strong className="text-foreground">Status and lifecycle</strong> —
                started and completed timestamps, duration, estimated cost where
                applicable, terminal status (success vs failure), and error messages
                when runs fail.
              </li>
              <li>
                <strong className="text-foreground">Voice artifacts</strong> —{" "}
                full or partial <strong className="text-foreground">transcripts</strong>
                , Retell call linkage, and live UI state while a call is active
                (dialing through wrap-up) when webhooks or polling are configured.
              </li>
              <li>
                <strong className="text-foreground">Captured Data</strong> — structured
                rows attached to the task: a <code className="rounded bg-muted px-1 py-px text-xs">kind</code>
                , optional label, JSON <code className="rounded bg-muted px-1 py-px text-xs">payload</code>
                , timestamps, optional structured field summaries for dashboards, and
                links to contacts or customers when you model them that way.
              </li>
              <li>
                <strong className="text-foreground">Exceptions</strong> — items that
                need a human: failures, escalations, or data problems, with room for
                resolution notes so ops can close the loop.
              </li>
            </ul>
            <p>
              The same captured payloads are bundled into{" "}
              <strong className="text-foreground">outbound webhooks</strong> when tasks
              finish, so your CRM, warehouse, or ticketing system can consume one JSON
              event per completion without polling.
            </p>
          </section>

          <section className="space-y-4" aria-labelledby="integrate">
            <SectionTitle id="integrate">
              How to integrate with your existing tools
            </SectionTitle>
            <p>
              Actualizer meets you where your automation stack already lives:
            </p>
            <dl className="space-y-5">
              <div className="rounded-xl border border-border/60 bg-muted/15 px-4 py-3">
                <dt className="font-semibold text-foreground">Outbound webhook</dt>
                <dd className="mt-2">
                  Save an HTTPS URL on{" "}
                  <Link className={jumpLink} href="/settings">
                    /settings
                  </Link>{" "}
                  (or under Dashboard → Settings). Actualizer{" "}
                  <strong className="text-foreground">POSTs JSON</strong> when tasks
                  complete or fail (
                  <code className="rounded bg-muted px-1 py-px text-xs">task.completed</code> /{" "}
                  <code className="rounded bg-muted px-1 py-px text-xs">task.failed</code>
                  ), including task metadata,{" "}
                  <strong className="text-foreground">capturedData</strong>, and linked{" "}
                  <strong className="text-foreground">exceptions</strong>. A separate{" "}
                  <code className="rounded bg-muted px-1 py-px text-xs">exception.created</code>{" "}
                  event fires when a new exception row is created. Signing and richer auth
                  are on the roadmap—treat the URL as secret for now.
                </dd>
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/15 px-4 py-3">
                <dt className="font-semibold text-foreground">HTTP API</dt>
                <dd className="mt-2">
                  Use <code className="rounded bg-muted px-1 py-px text-[13px]">GET /api/v1/tasks</code>{" "}
                  (optional filters),{" "}
                  <code className="rounded bg-muted px-1 py-px text-[13px]">GET /api/v1/tasks/{`{id}`}</code>,{" "}
                  <code className="rounded bg-muted px-1 py-px text-[13px]">GET /api/v1/captured-data</code>,{" "}
                  <code className="rounded bg-muted px-1 py-px text-[13px]">GET /api/v1/workers</code>,{" "}
                  <code className="rounded bg-muted px-1 py-px text-[13px]">GET /api/v1/workers/{`{id}`}</code>, and{" "}
                  <code className="rounded bg-muted px-1 py-px text-[13px]">POST /api/v1/tasks/trigger</code>{" "}
                  to orchestrate runs from schedulers, ETL, or internal tools. See the{" "}
                  <Link className={jumpLink} href="/docs">
                    API reference
                  </Link>{" "}
                  for paths and payloads. Partner-style API keys are planned; today&apos;s
                  routes are oriented toward fast prototyping.
                </dd>
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/15 px-4 py-3">
                <dt className="font-semibold text-foreground">Dashboard-first ops</dt>
                <dd className="mt-2">
                  Teams can live in Actualizer for task history, contact context,
                  captured-field review, and exception handling—then copy or export into
                  spreadsheets and CRMs until webhooks or API jobs are wired.
                </dd>
              </div>
            </dl>
          </section>

          <section
            id="contact"
            className="scroll-mt-24 space-y-4 rounded-xl border border-border/60 bg-card p-6 shadow-xs sm:p-8"
            aria-labelledby="contact-heading"
          >
            <h2
              id="contact-heading"
              className="text-lg font-semibold text-foreground"
            >
              Next steps
            </h2>
            <p>
              Try a preset or custom scenario on the demo, compare plans, or talk to us
              from the floating assistant—we&apos;ll help map your workflows to workers
              and integrations.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link className={cn(buttonVariants({ size: "lg" }))} href="/demo">
                Try a live demo
              </Link>
              <Link
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
                href="/pricing"
              >
                View pricing
              </Link>
              <Link
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
                href="/settings"
              >
                Webhook settings
              </Link>
              <Link
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
                href="/contact"
              >
                Contact us
              </Link>
              <Link
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
                href="/docs"
              >
                Read the API
              </Link>
            </div>
          </section>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/icon.svg
````````````````````````````````````````````````````````````````````````

```
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="6" fill="#1e3a5f"/>
  <text x="16" y="22" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" font-weight="700" fill="#ffffff">A</text>
</svg>
```


````````````````````````````````````````````````````````````````````````
## FILE: app/layout.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { ConditionalPublicChatbot } from "@/components/public/ConditionalPublicChatbot";
import { ThemeProvider } from "@/components/theme-provider";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_KEYWORDS,
  SITE_NAME,
  TAGLINE,
} from "@/lib/site-config";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const metadataBase = new URL(
  process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
);

export const metadata: Metadata = {
  metadataBase,
  applicationName: SITE_NAME,
  title: {
    default: `${SITE_NAME} — ${TAGLINE}`,
    template: `%s · ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  keywords: DEFAULT_KEYWORDS,
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  formatDetection: {
    telephone: true,
    email: true,
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-icon", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: metadataBase,
    siteName: SITE_NAME,
    title: `${SITE_NAME} — ${TAGLINE}`,
    description: DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — ${TAGLINE}`,
    description: DEFAULT_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full scroll-smooth antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <Script id="actualizer-theme-boot" strategy="beforeInteractive">
          {`(function(){try{var k='actualizer-theme',t=localStorage.getItem(k)||'dark',d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){document.documentElement.classList.add('dark');}})();`}
        </Script>
        <ThemeProvider>
          <ConvexClientProvider>
            {children}
            <ConditionalPublicChatbot />
          </ConvexClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/opengraph-image.tsx
````````````````````````````````````````````````````````````````````````

```
import { ImageResponse } from "next/og";

import { DEFAULT_DESCRIPTION, SITE_NAME, TAGLINE } from "@/lib/site-config";

export const runtime = "edge";

export const alt = `${SITE_NAME} — ${TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background: "linear-gradient(145deg, #0f172a 0%, #1e3a5f 55%, #0f172a 100%)",
          color: "white",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            fontSize: 56,
            fontWeight: 600,
            letterSpacing: -1,
            lineHeight: 1.1,
            maxWidth: 900,
          }}
        >
          {SITE_NAME} — {TAGLINE}
        </div>
        <div
          style={{
            marginTop: 24,
            fontSize: 26,
            opacity: 0.85,
            maxWidth: 780,
            lineHeight: 1.35,
          }}
        >
          {DEFAULT_DESCRIPTION}
        </div>
      </div>
    ),
    { ...size },
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import Link from "next/link";
import {
  LayoutTemplate,
  MessageSquareText,
  MonitorPlay,
  Stethoscope,
  Headset,
  Calendar,
  Shield,
  ArrowRight,
} from "lucide-react";

import {
  MarketingEyebrow,
  MarketingSectionHeader,
} from "@/components/public/marketing-primitives";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { homePageMetadata } from "@/lib/page-metadata";
import { cn } from "@/lib/utils";

export const metadata: Metadata = homePageMetadata();

export default function Home() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />

      <main className="page-enter flex flex-1 flex-col">
        <section
          aria-labelledby="hero-heading"
          className="relative overflow-hidden border-b border-border/55 dark:border-border/40"
        >
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
            <div className="absolute inset-0 bg-gradient-to-b from-muted/40 via-background to-background dark:from-muted/15 dark:via-background dark:to-background" />
            <div className="absolute -top-[52%] left-1/2 h-[min(88vh,840px)] w-[min(132vw,1180px)] -translate-x-1/2 rounded-[50%] bg-primary/[0.07] blur-[100px] dark:bg-primary/[0.11]" />
            <div className="absolute top-[28%] -right-[12%] h-[min(52vw,440px)] w-[min(52vw,440px)] rounded-full bg-primary/[0.045] blur-[90px] dark:bg-primary/[0.075]" />
          </div>
          <div className="relative mx-auto flex max-w-5xl flex-col gap-12 px-6 py-20 sm:gap-14 sm:py-28 lg:py-36">
            <div className="max-w-3xl space-y-7">
              <MarketingEyebrow>Virtual workers</MarketingEyebrow>
              <h1
                id="hero-heading"
                className="text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-[3.35rem] lg:leading-[1.06]"
              >
                Actualizer — Hire Virtual Workers.
              </h1>
              <p className="max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl sm:leading-relaxed">
                We set up AI workers that place calls, follow scripts, and carry
                out web tasks on your behalf—so you can hand off repetitive
                outreach and browser work without hiring a full team.
              </p>
              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "group w-full gap-2 shadow-md shadow-primary/15 sm:w-auto",
                  )}
                  href="/demo"
                >
                  Try a live demo
                  <ArrowRight
                    className="size-4 opacity-90 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
                <Link
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "w-full sm:w-auto",
                  )}
                  href="#how-it-works"
                >
                  How it works
                </Link>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground/90">
                Voice via Retell · Browser automation · Dashboard transcripts &
                captured fields
              </p>
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-steps-heading"
          className="scroll-mt-16 border-b border-border/55 bg-muted/[0.28] dark:border-border/40 dark:bg-muted/[0.08]"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <MarketingSectionHeader
              eyebrow="How it works"
              titleId="how-steps-heading"
              title="From template to live run in three steps"
              description="Spin up a worker, describe the job in plain English, then follow along as they call or browse—with transcripts, screenshots, and structured data you can use downstream."
            />
            <ol className="mt-14 grid list-none gap-10 md:mt-20 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border/45 dark:md:divide-border/35">
              {[
                {
                  title: "Pick a worker",
                  blurb:
                    "Choose a template—intake, scheduling, insurance verification, QA, billing—or start blank and name it yourself.",
                  Icon: LayoutTemplate,
                },
                {
                  title: "Describe what they do",
                  blurb:
                    "Write the workflow in plain English. We turn that into voice prompts or a browser automation plan your team can refine.",
                  Icon: MessageSquareText,
                },
                {
                  title: "Watch them work",
                  blurb:
                    "Listen to calls and open live browser views. Captured fields land in your dashboard ready to sync to CRM or billing tools.",
                  Icon: MonitorPlay,
                },
              ].map((item, index) => (
                <li
                  key={item.title}
                  className="relative md:px-8 md:first:pl-0 md:last:pr-0"
                >
                  <div className="flex flex-col items-start sm:flex-row sm:gap-5 md:flex-col md:gap-0">
                    <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-start sm:gap-3">
                      <span
                        className="flex size-9 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-foreground shadow-sm ring-4 ring-primary/10 dark:ring-primary/20"
                        aria-hidden
                      >
                        {index + 1}
                      </span>
                      <div
                        className="flex size-[3.75rem] items-center justify-center rounded-2xl border border-primary/18 bg-primary/[0.08] text-primary shadow-sm dark:border-primary/25 dark:bg-primary/[0.12]"
                        aria-hidden
                      >
                        <item.Icon className="size-7" strokeWidth={1.5} />
                      </div>
                    </div>
                    <div className="mt-5 min-w-0 sm:mt-0 md:mt-7">
                      <h3 className="text-lg font-semibold tracking-tight text-foreground">
                        {item.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                        {item.blurb}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-14 flex flex-wrap items-center gap-3 border-t border-border/50 pt-12 dark:border-border/35 md:mt-16">
              <Link
                href="/demo"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "group inline-flex gap-2",
                )}
              >
                Launch demo
                <ArrowRight
                  className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden
                />
              </Link>
              <Link
                href="/how-it-works"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "lg" }),
                  "inline-flex text-muted-foreground hover:text-foreground",
                )}
              >
                Full walkthrough
              </Link>
            </div>
          </div>
        </section>

        <section
          id="use-cases"
          aria-labelledby="use-cases-heading"
          className="scroll-mt-16 border-b border-border/55 dark:border-border/40"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <MarketingSectionHeader
              eyebrow="Use cases"
              titleId="use-cases-heading"
              title="Built for teams drowning in repeatable work"
              description="Voice workers handle calls and narration; browser workers tackle portals and forms—so humans stay on exceptions and relationships."
            />
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:mt-14 lg:gap-6">
              {[
                {
                  title: "Homecare Intake",
                  desc: "Qualify referrals, verify payer basics, capture care needs and preferred windows, and hand off a clean summary for scheduling.",
                  icon: Stethoscope,
                },
                {
                  title: "Insurance Verification",
                  desc: "Outbound or guided payer checks—eligibility, benefits, auth and referral requirements—with reference numbers your billing team can trust.",
                  icon: Shield,
                },
                {
                  title: "Customer QA Calls",
                  desc: "Structured follow-ups after a visit or delivery: ratings, verbatim feedback, and automatic flags when scores need a human callback.",
                  icon: Headset,
                },
                {
                  title: "Appointment Scheduling",
                  desc: "Browser automation that signs in, searches constraints, books the slot, and saves confirmation details where your ops stack expects them.",
                  icon: Calendar,
                },
              ].map((u) => (
                <div
                  key={u.title}
                  className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/55 bg-card p-6 shadow-sm ring-1 ring-black/[0.03] transition-[border-color,box-shadow,transform] duration-200 hover:border-primary/28 hover:shadow-md hover:ring-primary/10 dark:ring-white/[0.04] dark:hover:border-primary/35 sm:p-7"
                >
                  <div className="flex size-12 items-center justify-center rounded-xl border border-primary/16 bg-primary/[0.07] text-primary transition-colors duration-200 group-hover:border-primary/28 group-hover:bg-primary/[0.11] dark:bg-primary/[0.10]">
                    <u.icon className="size-6" strokeWidth={1.5} aria-hidden />
                  </div>
                  <h3 className="mt-5 text-lg font-semibold tracking-tight text-foreground">
                    {u.title}
                  </h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                    {u.desc}
                  </p>
                  <Link
                    href="/demo"
                    className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-primary transition-colors duration-150 hover:gap-1.5 hover:text-primary/90"
                  >
                    Try a related demo
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="live-demo"
          aria-labelledby="demo-heading"
          className="scroll-mt-16 border-b border-border/55 dark:border-border/40"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <div className="rounded-2xl border border-border/55 bg-gradient-to-br from-muted/50 via-card to-card p-8 shadow-sm ring-1 ring-black/[0.03] dark:from-muted/12 dark:via-card dark:to-card dark:ring-white/[0.04] sm:p-10 md:p-12">
              <div className="max-w-2xl space-y-4">
                <MarketingEyebrow>Interactive</MarketingEyebrow>
                <h2
                  id="demo-heading"
                  className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
                >
                  Try a live demo
                </h2>
                <p className="text-pretty text-muted-foreground leading-relaxed sm:text-lg">
                  Hear a worker on your phone or watch a browser flow stream
                  screenshots with captured fields updating beside it.
                </p>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/demo"
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "group gap-2",
                  )}
                >
                  Open demo
                  <ArrowRight
                    className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
                <Link
                  href="/docs"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                  )}
                >
                  API overview
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="scroll-mt-16 border-b border-border/55 bg-muted/[0.22] dark:border-border/40 dark:bg-muted/[0.06]"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <div className="flex flex-col gap-10 md:flex-row md:items-end md:justify-between md:gap-12">
              <MarketingSectionHeader
                eyebrow="Pricing"
                titleId="pricing-heading"
                title="Plans that scale with your automation"
                description="Start with a single worker, grow to a fleet, or talk to us for custom throughput and integrations."
                className="md:max-w-xl"
              />
              <Link
                href="/pricing"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "shrink-0 self-start md:self-auto",
                )}
              >
                Compare tiers
              </Link>
            </div>
          </div>
        </section>

        <section className="border-b border-border/55 bg-gradient-to-b from-primary/[0.07] via-background to-background dark:border-border/40 dark:from-primary/[0.11]">
          <div className="mx-auto flex max-w-5xl flex-col items-start gap-6 px-6 py-16 sm:flex-row sm:items-center sm:justify-between sm:py-20">
            <div className="max-w-xl space-y-2">
              <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                Ready to hand off the repetitive work?
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Talk through your workflows—we&apos;ll map voice and browser paths
                and show you a pilot on your real scenarios.
              </p>
            </div>
            <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:flex-row">
              <Link
                href="/contact"
                className={cn(buttonVariants({ size: "lg" }), "justify-center")}
              >
                Contact sales
              </Link>
              <Link
                href="/demo"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "justify-center",
                )}
              >
                Try demo first
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/pricing/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { MarketingSectionHeader } from "@/components/public/marketing-primitives";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { publicPageMeta } from "@/lib/page-metadata";
import { cn } from "@/lib/utils";

export const metadata: Metadata = publicPageMeta({
  title: "Pricing",
  description:
    "Starter, Growth, and Custom plans for teams scaling phone and browser automation—transparent packaging you can share with procurement.",
  path: "/pricing",
});

type PlanParam = "starter" | "growth" | "custom";

function Tier({
  name,
  blurb,
  plan,
  emphasized,
  children,
}: {
  name: string;
  blurb: string;
  plan: PlanParam;
  emphasized?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex h-full flex-col rounded-2xl border border-border/55 bg-card p-6 shadow-sm ring-1 ring-black/[0.03] transition-[border-color,box-shadow] duration-200 hover:border-primary/25 hover:shadow-md dark:ring-white/[0.04] md:p-7",
        emphasized &&
          "border-primary/28 shadow-md ring-primary/15 hover:border-primary/35 md:relative md:z-[1]",
      )}
    >
      <h3 className="text-lg font-semibold tracking-tight text-foreground">
        {name}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {blurb}
      </p>
      <ul className="mt-5 flex-1 space-y-2.5 text-sm text-foreground">
        {children}
      </ul>
      <Link
        href={`/contact?plan=${plan}`}
        className={cn(buttonVariants({ size: "lg" }), "mt-8 w-full justify-center")}
      >
        Get started
      </Link>
    </div>
  );
}

export default function PricingPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-5xl flex-1 px-6 py-16 sm:py-20">
        <header className="mb-14 md:mb-16">
          <MarketingSectionHeader
            eyebrow="Pricing"
            heading="h1"
            title="Simple tiers, serious automation"
            description={
              <>
                Three options: prove value with one worker, run a small fleet,
                or go unlimited with custom integrations and enterprise support.{" "}
                <strong className="font-medium text-foreground">
                  Auth and billing are next
                </strong>
                —today, every plan uses{" "}
                <Link
                  href="/contact"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Contact us
                </Link>{" "}
                after you pick{" "}
                <strong className="font-medium text-foreground">
                  Get started
                </strong>
                .
              </>
            }
          />
        </header>
        <div className="grid gap-6 md:grid-cols-3 md:gap-7">
          <Tier
            name="Starter"
            plan="starter"
            blurb="Prove one workflow end-to-end with your team before you scale."
          >
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>
                <strong className="font-medium text-foreground">1</strong> concurrent
                virtual worker
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Dashboard + task history</span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Email support</span>
            </li>
          </Tier>
          <Tier
            name="Growth"
            plan="growth"
            emphasized
            blurb="Operational teams running several phone or browser flows at once."
          >
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>
                Up to <strong className="font-medium text-foreground">5</strong>{" "}
                workers
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Webhooks + HTTP API</span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Shared exception queue</span>
            </li>
          </Tier>
          <Tier
            name="Custom"
            plan="custom"
            blurb="High volume, compliance reviews, and deep integrations with your stack."
          >
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>
                <strong className="font-medium text-foreground">Unlimited</strong>{" "}
                workers
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Dedicated success engineer</span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>
                Custom integrations, SLAs, and rollout support
              </span>
            </li>
          </Tier>
        </div>
        <p className="mt-12 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Questions before you choose?{" "}
          <Link
            href="/contact"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Contact us
          </Link>{" "}
          or use the in-page assistant on any public site screen.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/settings/page.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";
import Link from "next/link";
import { AppearanceThemeSection } from "@/components/appearance-theme-section";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { SettingsWebhookForm } from "@/components/dashboard/SettingsWebhookForm";
import { publicPageMeta } from "@/lib/page-metadata";

export const metadata: Metadata = publicPageMeta({
  title: "Settings",
  description:
    "Configure outbound webhooks and integration endpoints for your Actualizer workspace (pilot / pre-production).",
  path: "/settings",
});

export default function PublicSettingsPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-2xl flex-1 px-6 py-16">
        <header className="mb-8 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Workspace
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">
            Settings
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            <strong className="font-medium text-foreground">No authentication yet</strong>
            —this page is for development and internal pilots. Do not rely on it for
            production tenant isolation until auth ships.
          </p>
        </header>

        <AppearanceThemeSection />

        <section className="space-y-4 rounded-xl border border-border/60 bg-muted/15 p-5 text-sm leading-relaxed text-muted-foreground">
          <h2 className="text-base font-semibold text-foreground">Outbound webhook</h2>
          <p>
            When a URL is saved, Convex delivers{" "}
            <strong className="font-medium text-foreground">POST</strong> requests with{" "}
            <code className="rounded bg-muted px-1 py-px text-xs">Content-Type: application/json</code>.
          </p>
          <ul className="list-inside list-disc space-y-1.5 pl-1">
            <li>
              <code className="rounded bg-muted px-1 text-[13px]">task.completed</code> /{" "}
              <code className="rounded bg-muted px-1 text-[13px]">task.failed</code> — task
              summary, captured data rows, and linked exception rows (if any).
            </li>
            <li>
              <code className="rounded bg-muted px-1 text-[13px]">exception.created</code>{" "}
              — fired when a new exception is recorded (e.g. browser/voice automation
              failure). You may receive this before or in addition to the task event for
              the same run.
            </li>
          </ul>
          <p>
            API details:{" "}
            <Link href="/docs" className="font-medium text-primary underline-offset-4 hover:underline">
              /docs
            </Link>
            .
          </p>
        </section>

        <div className="mt-8">
          <SettingsWebhookForm />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: app/twitter-image.tsx
````````````````````````````````````````````````````````````````````````

```
import { ImageResponse } from "next/og";

import { DEFAULT_DESCRIPTION, SITE_NAME, TAGLINE } from "@/lib/site-config";

export const runtime = "edge";

export const alt = `${SITE_NAME} — ${TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function TwitterImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background:
            "linear-gradient(145deg, #0f172a 0%, #1e3a5f 55%, #0f172a 100%)",
          color: "white",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            fontSize: 56,
            fontWeight: 600,
            letterSpacing: -1,
            lineHeight: 1.1,
            maxWidth: 900,
          }}
        >
          {SITE_NAME} — {TAGLINE}
        </div>
        <div
          style={{
            marginTop: 24,
            fontSize: 26,
            opacity: 0.85,
            maxWidth: 780,
            lineHeight: 1.35,
          }}
        >
          {DEFAULT_DESCRIPTION}
        </div>
      </div>
    ),
    { ...size },
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: CLAUDE.md
````````````````````````````````````````````````````````````````````````

```
@AGENTS.md
```


````````````````````````````````````````````````````````````````````````
## FILE: components.json
````````````````````````````````````````````````````````````````````````

```
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "base-nova",
  "rsc": true,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "app/globals.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "rtl": false,
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "menuColor": "default",
  "menuAccent": "subtle",
  "registries": {}
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/appearance-theme-section.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { ThemeToggle } from "@/components/theme-toggle";

export function AppearanceThemeSection() {
  return (
    <section className="space-y-3 rounded-xl border border-border/60 bg-card p-5 shadow-xs">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Appearance</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Light, dark, or match your system. Your choice is saved in this browser.
        </p>
      </div>
      <ThemeToggle />
    </section>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/ConvexClientProvider.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { useMemo, type ReactNode } from "react";

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  const convex = useMemo(
    () => (url ? new ConvexReactClient(url) : null),
    [url],
  );

  if (!convex) {
    return <>{children}</>;
  }

  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/ConvexPing.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

function ConvexPingInner() {
  const result = useQuery(api.connectionTest.ping);

  if (result === undefined) {
    return (
      <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        Loading Convex…
      </p>
    );
  }

  return (
    <p
      className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-foreground"
      data-testid="convex-ping"
    >
      <span className="font-medium text-primary">{result.message}</span>
      <span className="text-muted-foreground"> · deployment reachable</span>
    </p>
  );
}

export function ConvexPing() {
  if (!process.env.NEXT_PUBLIC_CONVEX_URL) {
    return (
      <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        Run <code className="font-mono text-foreground">npx convex dev</code> to
        create <code className="font-mono text-foreground">.env.local</code>{" "}
        with <code className="font-mono text-foreground">NEXT_PUBLIC_CONVEX_URL</code>
        .
      </p>
    );
  }

  return <ConvexPingInner />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/crm/CrmHub.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { Building2, Contact, Database, ExternalLink } from "lucide-react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

type CrmHubProps = {
  /** When true, shown under public marketing header (slightly more explain copy). */
  variant?: "public" | "dashboard";
};

function formatCaptured(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function CrmHub({ variant = "dashboard" }: CrmHubProps) {
  const router = useRouter();
  const contacts = useQuery(api.contacts.listForTable, {});
  const customers = useQuery(api.customers.listForTable, {});
  const captured = useQuery(api.dashboard.recentCapturedData, {});

  const loading =
    contacts === undefined ||
    customers === undefined ||
    captured === undefined;

  const contactPreview = contacts?.slice(0, 8) ?? [];
  const customerPreview = customers?.slice(0, 8) ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-2 border-b border-border/45 pb-6 dark:border-border/35">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          CRM
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground md:text-[0.9375rem]">
          Accounts, contacts, and everything your workers capture—one place to
          see what would sync to Salesforce, HubSpot, or your own API. Data
          comes straight from Convex; integrations map these tables and{" "}
          <code className="rounded bg-muted px-1 py-px text-xs">capturedData</code>{" "}
          rows.
        </p>
        {variant === "public" ? (
          <p className="max-w-3xl text-sm text-muted-foreground">
            Runs <Link className="text-primary underline-offset-4 hover:underline" href="/demo">live demos</Link>{" "}
            write real rows here (for example scheduling confirmations). Use the
            dashboard for full edit workflows.
          </p>
        ) : null}
      </header>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-border/60 bg-muted/20"
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border/60 bg-card px-5 py-4 shadow-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Building2 className="size-4" strokeWidth={1.75} aria-hidden />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Accounts
              </span>
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {customers.length}
            </p>
            <Link
              href="/dashboard/customers"
              className={cn(
                buttonVariants({ variant: "link" }),
                "mt-1 h-auto p-0 text-xs text-primary",
              )}
            >
              Manage customers
            </Link>
          </div>
          <div className="rounded-xl border border-border/60 bg-card px-5 py-4 shadow-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Contact className="size-4" strokeWidth={1.75} aria-hidden />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Contacts
              </span>
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {contacts.length}
            </p>
            <Link
              href="/dashboard/contacts"
              className={cn(
                buttonVariants({ variant: "link" }),
                "mt-1 h-auto p-0 text-xs text-primary",
              )}
            >
              Manage contacts
            </Link>
          </div>
          <div className="rounded-xl border border-border/60 bg-card px-5 py-4 shadow-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Database className="size-4" strokeWidth={1.75} aria-hidden />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Recent captures
              </span>
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {captured.length}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Newest rows listed in the feed (sample)
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Captured data feed
            </h2>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
            >
              Dashboard overview
              <ExternalLink className="size-3 opacity-70" aria-hidden />
            </Link>
          </div>
          <div className="rounded-lg border border-border bg-card">
            {captured === undefined ? (
              <ul className="divide-y divide-border p-2">
                {[0, 1, 2, 3].map((i) => (
                  <li key={i} className="px-3 py-3">
                    <div className="h-3 w-28 animate-pulse rounded bg-muted/50" />
                    <div className="mt-2 h-3 w-full animate-pulse rounded bg-muted/40" />
                  </li>
                ))}
              </ul>
            ) : captured.length === 0 ? (
              <DashboardEmptyState
                className="border-none py-10"
                title="No captures yet"
                description="Run a voice or browser demo—or any worker—so structured fields appear here. This feed is the same data your CRM integration consumes."
              />
            ) : (
              <ul className="divide-y divide-border">
                {captured.map((row) => (
                  <li
                    key={row.id}
                    className={cn("px-4 py-3", dashRow, "hover:bg-muted/15")}
                  >
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {row.kind.replace(/_/g, " ")}
                    </p>
                    <p className="mt-1 line-clamp-2 text-sm text-foreground">
                      {row.label ?? row.payloadPreview ?? "—"}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {row.workerId ? (
                        <Link
                          href={`/dashboard/workers/${row.workerId}`}
                          className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                        >
                          {row.workerName}
                        </Link>
                      ) : (
                        <span>{row.workerName}</span>
                      )}
                      <span aria-hidden>·</span>
                      <time dateTime={new Date(row.capturedAt).toISOString()}>
                        {formatCaptured(row.capturedAt)}
                      </time>
                      {row.taskId ? (
                        <>
                          <span aria-hidden>·</span>
                          <Link
                            href="/dashboard/tasks"
                            className="text-primary underline-offset-4 hover:underline"
                          >
                            Task in console
                          </Link>
                        </>
                      ) : null}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="space-y-8">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Contacts
            </h2>
            {contacts === undefined ? (
              <DashboardTableSkeleton rows={4} />
            ) : contacts.length === 0 ? (
              <DashboardEmptyState
                title="No contacts"
                description="Add contacts from the dashboard or link them when logging calls."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border/60">
                <table className="w-full min-w-[480px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/30">
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Name
                      </th>
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Phone
                      </th>
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Email
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {contactPreview.map((row) => (
                      <tr
                        key={row._id}
                        role="link"
                        tabIndex={0}
                        className={cn(
                          "cursor-pointer border-b border-border/40 last:border-0",
                          dashRow,
                          "hover:bg-muted/25",
                        )}
                        onClick={() =>
                          router.push(`/dashboard/contacts/${row._id}`)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            router.push(`/dashboard/contacts/${row._id}`);
                          }
                        }}
                      >
                        <td className="max-w-[200px] truncate px-3 py-2.5 font-medium">
                          {row.displayName}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {row.phone ?? "—"}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {row.email ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {contacts && contacts.length > 8 ? (
              <Link
                href="/dashboard/contacts"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                All contacts
              </Link>
            ) : null}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Customers (accounts)
            </h2>
            {customers === undefined ? (
              <DashboardTableSkeleton rows={4} />
            ) : customers.length === 0 ? (
              <DashboardEmptyState
                title="No customers"
                description="Create accounts to roll up contacts, calls, and captures."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border/60">
                <table className="w-full min-w-[480px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/30">
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Name
                      </th>
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Status
                      </th>
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Contacts
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerPreview.map((row) => (
                      <tr
                        key={row._id}
                        role="link"
                        tabIndex={0}
                        className={cn(
                          "cursor-pointer border-b border-border/40 last:border-0",
                          dashRow,
                          "hover:bg-muted/25",
                        )}
                        onClick={() =>
                          router.push(`/dashboard/customers/${row._id}`)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            router.push(`/dashboard/customers/${row._id}`);
                          }
                        }}
                      >
                        <td className="max-w-[220px] truncate px-3 py-2.5 font-medium">
                          {row.name}
                        </td>
                        <td className="px-3 py-2.5 capitalize text-muted-foreground">
                          {row.status}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                          {row.contactCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {customers && customers.length > 8 ? (
              <Link
                href="/dashboard/customers"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                All customers
              </Link>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/browser-run-demo-viewport.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import type { Doc } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";

type LiveSession = Doc<"browserLiveSessions">;
type Task = Doc<"tasks">;

type CapturedRow = Doc<"capturedData">;

function payloadPreview(payload: unknown): string {
  if (payload === null || payload === undefined) return "—";
  try {
    const s = JSON.stringify(payload, null, 0);
    return s.length > 280 ? `${s.slice(0, 277)}…` : s;
  } catch {
    return String(payload);
  }
}

export function BrowserRunCrmPreview({
  captured,
  session,
  task,
  running,
  loading,
}: {
  captured: CapturedRow[] | undefined;
  session: LiveSession;
  task: Task;
  running: boolean;
  loading: boolean;
}) {
  const liveRows: { key: string; field: string; value: string }[] = [
    {
      key: "step",
      field: "Automation step",
      value:
        session.stepNumber != null ? `Step ${session.stepNumber}` : "Starting…",
    },
    {
      key: "page",
      field: "Page",
      value:
        session.currentTitle?.trim() ||
        (running ? "Loading…" : "—"),
    },
    {
      key: "action",
      field: "Last action",
      value:
        session.actionLine?.trim() ||
        (running ? "In progress…" : "—"),
    },
    {
      key: "url",
      field: "URL",
      value:
        session.currentUrl?.trim() ||
        (running ? "…" : "—"),
    },
  ];

  const capturedSorted =
    captured?.slice().sort((a, b) => a.capturedAt - b.capturedAt) ?? [];

  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-sm">
      <div className="flex items-center justify-between border-b border-border/60 bg-muted/30 px-4 py-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          CRM preview — this run
        </p>
        {running ? (
          <span className="text-[10px] font-medium uppercase tracking-wide text-primary">
            Syncing…
          </span>
        ) : task.status === "completed" ? (
          <span className="text-[10px] font-medium uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
            Run complete
          </span>
        ) : null}
      </div>
      <div className="max-h-[min(52vh,420px)] overflow-auto">
        {loading ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">Loading captures…</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border/50 bg-muted/20 text-[10px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 font-medium">Field</th>
                <th className="px-4 py-2 font-medium">Value</th>
              </tr>
            </thead>
            <tbody>
              {liveRows.map((r) => (
                <tr key={r.key} className="border-b border-border/40">
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                    {r.field}
                  </td>
                  <td className="max-w-[min(52vw,320px)] break-words px-4 py-2.5 font-medium text-foreground">
                    {r.value}
                  </td>
                </tr>
              ))}
              {capturedSorted.map((row) => (
                <tr
                  key={row._id}
                  className="border-b border-border/40 bg-primary/[0.03]"
                >
                  <td className="px-4 py-2.5 align-top">
                    <span className="font-medium text-foreground">
                      {row.label?.trim() || row.kind}
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] text-muted-foreground">
                      {row.kind}
                    </span>
                  </td>
                  <td className="max-w-[min(52vw,360px)] break-words px-4 py-2.5 align-top text-xs leading-relaxed text-foreground">
                    {payloadPreview(row.payload)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="border-t border-border/50 px-4 py-2 text-[10px] leading-relaxed text-muted-foreground">
        Rows mirror <code className="rounded bg-muted px-1">capturedData</code>{" "}
        for this task—the same payloads you&apos;d POST to Salesforce, HubSpot, or
        your warehouse.
      </p>
    </div>
  );
}

/** Faux browser chrome with a CSS-animated cursor (no screenshot APIs). */
export function BrowserChromeWithAnimatedCursor({
  session,
  running,
}: {
  session: LiveSession;
  running: boolean;
}) {
  const url =
    session.currentUrl?.trim() ||
    "https://portal.example-clinic.health/schedule";
  const shortUrl = url.length > 42 ? `${url.slice(0, 40)}…` : url;

  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/20 shadow-sm">
      <p className="border-b border-border/50 bg-muted/35 px-3 py-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        Automation viewport (demo motion)
      </p>
      <div className="relative flex aspect-video w-full flex-col overflow-hidden bg-gradient-to-b from-muted/50 to-muted/80">
        <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-border/40 bg-background/90 px-2">
          <span className="size-2 rounded-full bg-red-400/90" aria-hidden />
          <span className="size-2 rounded-full bg-amber-400/90" aria-hidden />
          <span className="size-2 rounded-full bg-emerald-400/90" aria-hidden />
          <div className="ml-2 min-w-0 flex-1 truncate rounded-md border border-border/50 bg-muted/40 px-2 py-1 font-mono text-[10px] text-foreground/90">
            {shortUrl}
          </div>
        </div>
        <div className="relative min-h-0 flex-1 p-3 sm:p-4">
          <div className="mx-auto flex h-full min-h-[140px] max-w-[92%] flex-col rounded-lg border border-border/50 bg-card/95 p-3 shadow-sm">
            <div className="h-2 w-2/5 rounded bg-muted" />
            <div className="mt-3 grid gap-2">
              <div
                className={cn(
                  "h-9 rounded-md border border-dashed bg-background/60",
                  running && "border-primary/35 ring-1 ring-primary/15",
                )}
              />
              <div className="h-9 rounded-md border bg-background/80" />
            </div>
            <div className="mt-4 flex items-center gap-2">
              <span
                className={cn(
                  "inline-flex h-8 items-center rounded-md bg-primary px-3 text-[11px] font-medium text-primary-foreground shadow-sm",
                  running && "ring-2 ring-primary/30",
                )}
              >
                Confirm booking
              </span>
              <span className="text-[10px] text-muted-foreground">
                {running ? "Pointer follows scripted path" : "Idle"}
              </span>
            </div>
          </div>

          <div
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-b-xl"
            aria-hidden
          >
            <div
              className={cn(
                "absolute left-0 top-0 h-7 w-7",
                running ? "browser-demo-cursor-motion" : "",
              )}
              style={
                running
                  ? undefined
                  : { transform: "translate(calc(42% - 0px), calc(58% - 0px))" }
              }
            >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              className="overflow-visible text-foreground drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)]"
              fill="none"
              aria-hidden
            >
              <path
                d="M5.5 3.5L19.5 14.25H11.25L8.25 21.5L5.5 3.5Z"
                fill="currentColor"
                stroke="var(--background)"
                strokeWidth="1.15"
                strokeLinejoin="round"
              />
            </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/CapturedDataDisplay.tsx
````````````````````````````````````````````````````````````````````````

```
import type { Doc } from "@/convex/_generated/dataModel";

export function CapturedStructuredSection({
  row,
}: {
  row: Doc<"capturedData">;
}) {
  const fields = row.structuredFields;
  const entries = fields ? Object.entries(fields) : [];
  const hasFields = entries.length > 0;

  if (!row.extractionSummary?.trim() && !hasFields) {
    return null;
  }

  return (
    <div className="space-y-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">
        Structured extract
      </p>
      {row.extractionSummary?.trim() ? (
        <p className="text-[13px] leading-snug text-foreground">
          {row.extractionSummary.trim()}
        </p>
      ) : null}
      {hasFields ? (
        <dl className="grid gap-2 sm:grid-cols-2">
          {entries.map(([k, v]) => (
            <div
              key={k}
              className="rounded border border-border/50 bg-background/80 px-2.5 py-1.5"
            >
              <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                {k}
              </dt>
              <dd className="mt-0.5 text-[13px] leading-snug text-foreground whitespace-pre-wrap">
                {v}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/ContactDetailPage.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";

import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

type ContactDetailPageProps = {
  contactId: string;
};

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-96 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function formatWhen(ts: number | undefined): string {
  if (ts === undefined) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

function formatDurationMs(ms: number | undefined): string {
  if (ms === undefined) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export function ContactDetailPage({ contactId }: ContactDetailPageProps) {
  const data = useQuery(
    api.contacts.detail,
    contactId ? { contactId: contactId as Id<"contacts"> } : "skip",
  );

  if (data === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (data === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/dashboard/contacts"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Contacts
        </Link>
        <DashboardEmptyState
          title="Contact not found"
          description="This record may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const { contact, timeline } = data;

  return (
    <div className="mx-auto max-w-4xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <Link
        href="/dashboard/contacts"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      >
        ← Contacts
      </Link>

      <header className="space-y-2.5 border-b border-border/60 pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          {contact.displayName}
        </h1>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          {contact.phone ? (
            <a
              href={`tel:${contact.phone.replace(/\s+/g, "")}`}
              className="text-foreground underline-offset-4 hover:text-primary hover:underline"
            >
              {contact.phone}
            </a>
          ) : (
            <span>Phone · —</span>
          )}
          {contact.email ? (
            <a
              href={`mailto:${contact.email}`}
              className="text-foreground underline-offset-4 hover:text-primary hover:underline"
            >
              {contact.email}
            </a>
          ) : (
            <span>Email · —</span>
          )}
          {contact.jobTitle ? (
            <span className="text-foreground">{contact.jobTitle}</span>
          ) : null}
          {contact.leadStage ? (
            <span className="rounded-md border border-border/60 bg-muted/25 px-2 py-0.5 text-[12px] text-foreground">
              {contact.leadStage}
            </span>
          ) : null}
        </div>
        {contact.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {contact.tags.map((tag, i) => (
              <span
                key={`${tag}-${i}`}
                className="rounded-md border border-border/50 bg-background px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
        {contact.notes ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            {contact.notes}
          </p>
        ) : null}
      </header>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">
          All interactions
        </h2>
        <p className="text-sm leading-snug text-muted-foreground">
          Every call and every captured payload from any task, newest first.
        </p>

        {timeline.length === 0 ? (
          <DashboardEmptyState
            title="No interactions yet"
            description="Link call logs and captured data to this contact to build a full history."
          />
        ) : (
          <ul className="space-y-3">
            {timeline.map((item) =>
              item.interaction === "call" ? (
                <li
                  key={`call-${item.id}`}
                  className={cn(
                    "rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
                    dashSurface,
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Call</span>
                    <span className="text-foreground/70">·</span>
                    <span className="capitalize text-foreground">
                      {item.direction}
                    </span>
                    <span className="text-foreground/70">·</span>
                    <span className="tabular-nums text-foreground">
                      {formatWhen(item.at)}
                    </span>
                  </div>
                  <div className="mt-3 grid gap-2 text-[13px] sm:grid-cols-2">
                    <p>
                      <span className="text-muted-foreground">From </span>
                      <span className="font-medium text-foreground">
                        {item.fromNumber}
                      </span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">To </span>
                      <span className="font-medium text-foreground">
                        {item.toNumber}
                      </span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">Disposition </span>
                      <span className="font-medium text-foreground">
                        {item.disposition}
                      </span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">Duration </span>
                      <span className="font-medium text-foreground">
                        {formatDurationMs(item.durationMs)}
                      </span>
                    </p>
                  </div>
                  {item.summary ? (
                    <p className="mt-3 text-sm leading-relaxed text-foreground">
                      {item.summary}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground">
                    {item.workerId && item.workerName ? (
                      <span>
                        Worker{" "}
                        <Link
                          href={`/dashboard/workers/${item.workerId}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          {item.workerName}
                        </Link>
                      </span>
                    ) : (
                      <span>Worker —</span>
                    )}
                    {item.taskId ? (
                      <span className="font-mono text-[11px] text-foreground/80" title={item.taskId}>
                        Task {item.taskId}
                      </span>
                    ) : null}
                    {item.recordingUrl ? (
                      <a
                        href={item.recordingUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        Recording
                      </a>
                    ) : null}
                  </div>
                </li>
              ) : (
                <li
                  key={`captured-${item.id}`}
                  className={cn(
                    "rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
                    dashSurface,
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Captured</span>
                    <span className="text-foreground/70">·</span>
                    <span className="text-foreground">{item.kind}</span>
                    <span className="text-foreground/70">·</span>
                    <span className="tabular-nums text-foreground">
                      {formatWhen(item.at)}
                    </span>
                  </div>
                  {item.label ? (
                    <p className="mt-2 text-sm font-medium text-foreground">
                      {item.label}
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground">
                    {item.workerId && item.workerName ? (
                      <span>
                        Worker{" "}
                        <Link
                          href={`/dashboard/workers/${item.workerId}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          {item.workerName}
                        </Link>
                      </span>
                    ) : (
                      <span>Worker —</span>
                    )}
                    {item.taskId ? (
                      <span className="font-mono text-[11px] text-foreground/80" title={item.taskId}>
                        Task {item.taskId}
                      </span>
                    ) : null}
                    {item.sourceUrl ? (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        Source URL
                      </a>
                    ) : null}
                  </div>
                  <div className="mt-3">
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Payload (all fields)
                    </p>
                    <JsonBlock value={item.payload} />
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
      </section>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/ContactsTable.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

function formatLastContacted(ts: number | null): string {
  if (ts == null) return "Never";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

const empty = () => (
  <span className="text-muted-foreground">—</span>
);

export function ContactsTable() {
  const router = useRouter();
  const rows = useQuery(api.contacts.listForTable, {});

  if (rows === undefined) {
    return <DashboardTableSkeleton rows={6} />;
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        title="No contacts yet"
        description="Add people in Convex or sync from your CRM. Link call logs and captured data to contacts to populate interactions automatically."
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border/60 motion-safe:transition-shadow motion-safe:duration-200">
      <table className="w-full min-w-[860px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border/60 bg-muted/30">
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Name
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Phone
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Email
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Last Contacted
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Total Interactions
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Source
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row._id}
              role="link"
              tabIndex={0}
              aria-label={`Open ${row.displayName}`}
              className={cn(
                "cursor-pointer border-b border-border/40 last:border-b-0",
                dashRow,
                "hover:bg-muted/25 focus-visible:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              )}
              onClick={() => router.push(`/dashboard/contacts/${row._id}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(`/dashboard/contacts/${row._id}`);
                }
              }}
            >
              <td className="max-w-[220px] truncate px-4 py-3 font-medium text-foreground">
                {row.displayName}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                {row.phone ? (
                  <a
                    href={`tel:${row.phone.replace(/\s+/g, "")}`}
                    className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {row.phone}
                  </a>
                ) : (
                  empty()
                )}
              </td>
              <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground">
                {row.email ? (
                  <a
                    href={`mailto:${row.email}`}
                    className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                    title={row.email}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {row.email}
                  </a>
                ) : (
                  empty()
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                {formatLastContacted(row.lastContactedAt)}
              </td>
              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                {row.totalInteractions}
              </td>
              <td className="max-w-[160px] truncate px-4 py-3 text-muted-foreground">
                {row.source ? (
                  <span title={row.source}>{row.source}</span>
                ) : (
                  empty()
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/CreateCustomerDialog.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useEffect, useId, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

function getConvexErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "Could not create customer.";
}

type CreateCustomerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateCustomerDialog({
  open,
  onOpenChange,
}: CreateCustomerDialogProps) {
  const formId = useId();
  const create = useMutation(api.customers.create);

  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [industry, setIndustry] = useState("");
  const [status, setStatus] = useState("prospect");
  const [planTier, setPlanTier] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setName("");
      setDomain("");
      setIndustry("");
      setStatus("prospect");
      setPlanTier("");
      setNotes("");
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const n = name.trim();
    if (!n) {
      setError("Name is required.");
      return;
    }
    setSubmitting(true);
    try {
      await create({
        name: n,
        ...(domain.trim() ? { domain: domain.trim() } : {}),
        ...(industry.trim() ? { industry: industry.trim() } : {}),
        status: status.trim() || "prospect",
        ...(planTier.trim() ? { planTier: planTier.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      onOpenChange(false);
    } catch (err) {
      setError(getConvexErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-background/70 backdrop-blur-[2px] transition-opacity"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-title`}
        className="relative z-10 max-h-[min(90vh,720px)] w-full max-w-md overflow-y-auto rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={`${formId}-title`}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          New customer
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a company or account your workers engage with.
        </p>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-name`}>
              Name <span className="text-destructive">*</span>
            </label>
            <input
              id={`${formId}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="Acme Health"
              disabled={submitting}
              required
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-domain`}>
              Domain
            </label>
            <input
              id={`${formId}-domain`}
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="acme.com"
              disabled={submitting}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-industry`}>
              Industry
            </label>
            <input
              id={`${formId}-industry`}
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="Home health"
              disabled={submitting}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-status`}>
              Status
            </label>
            <select
              id={`${formId}-status`}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={cn(fieldClass, "h-9")}
              disabled={submitting}
            >
              <option value="prospect">Prospect</option>
              <option value="active">Active</option>
              <option value="churned">Churned</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-plan`}>
              Plan tier
            </label>
            <input
              id={`${formId}-plan`}
              value={planTier}
              onChange={(e) => setPlanTier(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="Enterprise"
              disabled={submitting}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-notes`}>
              Notes
            </label>
            <textarea
              id={`${formId}-notes`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              className={cn(fieldClass, "min-h-[96px] resize-y")}
              placeholder="Context for your team"
              disabled={submitting}
            />
          </div>

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              className={cn(buttonVariants({ variant: "outline" }))}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={cn(buttonVariants())}>
              {submitting ? "Saving…" : "Create"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/CreateWorkerDialog.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useEffect, useId, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  WORKER_TEMPLATES,
  getTemplateById,
  type WorkerTemplate,
} from "@/lib/worker-templates";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

function getConvexErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "Could not create worker. Check that Convex is running and deployed.";
}

type WorkerChannel = "voice" | "browser";

type CreateWorkerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateWorkerDialog({
  open,
  onOpenChange,
}: CreateWorkerDialogProps) {
  const formId = useId();
  const nameId = `${formId}-name`;
  const descId = `${formId}-desc`;

  const createWorker = useMutation(api.workers.create);

  const [name, setName] = useState("");
  const [channel, setChannel] = useState<WorkerChannel>("voice");
  const [description, setDescription] = useState("");
  const [templateId, setTemplateId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setName("");
      setChannel("voice");
      setDescription("");
      setTemplateId("");
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!templateId) return;
    const t = getTemplateById(templateId);
    if (t && t.type !== channel) {
      setTemplateId("");
    }
  }, [channel, templateId]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  function startFromScratch() {
    setTemplateId("");
    setName("");
    setDescription("");
    setChannel("voice");
  }

  function applyTemplate(t: WorkerTemplate) {
    setTemplateId(t.id);
    setName(t.name);
    setChannel(t.type);
    setDescription(t.description);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    if (!trimmedName || !trimmedDesc) {
      setError("Name and description are required.");
      return;
    }

    setSubmitting(true);
    try {
      const template = templateId ? getTemplateById(templateId) : undefined;

      const configuration: Record<string, unknown> = {
        ...(channel === "voice"
          ? { channel: "retell", provider: "Retell AI" }
          : { channel: "browser_use", provider: "Browser Use" }),
        ...(template?.starterConfiguration ?? {}),
      };
      if (templateId) {
        configuration.templateId = templateId;
      }

      let browserUseConfig: Record<string, unknown> | undefined;
      if (channel === "browser") {
        const fromTemplate =
          template?.browserUseConfig &&
          typeof template.browserUseConfig === "object"
            ? { ...template.browserUseConfig }
            : {};
        const taskFromTemplate =
          typeof fromTemplate.naturalLanguageTask === "string" &&
          fromTemplate.naturalLanguageTask.trim()
            ? fromTemplate.naturalLanguageTask.trim()
            : trimmedDesc;
        browserUseConfig = {
          enabled: true,
          ...fromTemplate,
          naturalLanguageTask: taskFromTemplate,
        };
      }

      await createWorker({
        name: trimmedName,
        type: channel,
        status: "idle",
        description: trimmedDesc,
        configuration,
        ...(browserUseConfig ? { browserUseConfig } : {}),
      });
      // Convex sync updates useQuery(api.workers.listWithStats) in WorkersGrid; new card appears at top (createdAt desc).
      onOpenChange(false);
    } catch (err) {
      setError(getConvexErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-background/70 backdrop-blur-[2px] transition-opacity"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-title`}
        className="relative z-10 w-full max-w-lg rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={`${formId}-title`}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          Create new worker
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Describe what this worker does. Pick a template or start from scratch.
        </p>

        <div className="mt-4">
          <p
            id={`${formId}-templates-label`}
            className="text-sm font-medium text-foreground"
          >
            Templates
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Choose a starter or begin empty. Templates fill description and default configuration.
          </p>
          <div
            className="mt-3 grid max-h-[220px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2"
            role="list"
            aria-labelledby={`${formId}-templates-label`}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => startFromScratch()}
              className={cn(
                "rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                "hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                templateId === "" && !submitting
                  ? "border-primary/60 bg-primary/[0.06] ring-1 ring-primary/25"
                  : "border-border/70 bg-muted/15",
              )}
            >
              <span className="font-medium text-foreground">
                Start from scratch
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                No template — you choose type and wording below.
              </span>
            </button>
            {WORKER_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={submitting}
                onClick={() => applyTemplate(t)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                  "hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                  templateId === t.id && !submitting
                    ? "border-primary/60 bg-primary/[0.06] ring-1 ring-primary/25"
                    : "border-border/70 bg-muted/15",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{t.name}</span>
                  <span className="shrink-0 rounded bg-background/80 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    {t.type}
                  </span>
                </span>
                <span className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {t.description}
                </span>
              </button>
            ))}
          </div>
        </div>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <label htmlFor={nameId} className="text-sm font-medium text-foreground">
              Name
            </label>
            <input
              id={nameId}
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Outbound renewal calls"
              className={cn(fieldClass, "h-9")}
              autoComplete="off"
              disabled={submitting}
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Type</legend>
            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5 transition-colors has-[:checked]:border-primary/35 has-[:checked]:bg-primary/[0.06]">
                <input
                  type="radio"
                  name="worker-type"
                  value="voice"
                  checked={channel === "voice"}
                  onChange={() => setChannel("voice")}
                  disabled={submitting}
                  className="mt-0.5 size-3.5 shrink-0 accent-primary"
                />
                <span>
                  <span className="text-sm font-medium text-foreground">
                    Voice
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Phone calls via Retell
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5 transition-colors has-[:checked]:border-primary/35 has-[:checked]:bg-primary/[0.06]">
                <input
                  type="radio"
                  name="worker-type"
                  value="browser"
                  checked={channel === "browser"}
                  onChange={() => setChannel("browser")}
                  disabled={submitting}
                  className="mt-0.5 size-3.5 shrink-0 accent-primary"
                />
                <span>
                  <span className="text-sm font-medium text-foreground">
                    Browser
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Web tasks via Browser Use
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor={descId} className="text-sm font-medium text-foreground">
              Description
            </label>
            <textarea
              id={descId}
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Plain English: who they call, what sites they use, and what success looks like."
              rows={4}
              className={cn(fieldClass, "min-h-[100px] resize-y")}
              disabled={submitting}
            />
          </div>

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              className={cn(buttonVariants({ variant: "outline" }))}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={cn(buttonVariants())}
            >
              {submitting ? "Creating…" : "Create worker"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/CustomerDetailPage.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

const notesFieldClass = cn(
  "w-full min-h-[120px] resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow]",
  "placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

type Props = { customerId: string };

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "contacts", label: "Contacts" },
  { id: "activity", label: "Activity" },
  { id: "settings", label: "Settings" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

function statusPill(status: string) {
  const s = status.toLowerCase().trim();
  const base =
    "inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize leading-tight";

  if (s === "active") {
    return (
      <span
        className={cn(
          base,
          "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
        )}
      >
        {status}
      </span>
    );
  }
  if (s === "churned") {
    return (
      <span
        className={cn(
          base,
          "bg-amber-500/15 text-amber-900 dark:text-amber-200",
        )}
      >
        {status}
      </span>
    );
  }
  if (s === "archived") {
    return (
      <span
        className={cn(
          base,
          "bg-muted text-muted-foreground ring-1 ring-border/60",
        )}
      >
        {status}
      </span>
    );
  }
  return (
    <span
      className={cn(
        base,
        "bg-sky-500/15 text-sky-900 dark:text-sky-200",
      )}
    >
      {status}
    </span>
  );
}

function planTierBadge(tier: string | undefined) {
  if (!tier?.trim()) return null;
  return (
    <span className="inline-flex items-center rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground">
      {tier}
    </span>
  );
}

function activityKindLabel(
  kind: "call" | "capture" | "exception",
): "Call" | "Data captured" | "Exception" {
  if (kind === "call") return "Call";
  if (kind === "capture") return "Data captured";
  return "Exception";
}

function activityBodyText(
  item:
    | {
        kind: "call";
        direction: string;
        fromNumber: string;
        toNumber: string;
        disposition: string;
        summary: string | null;
      }
    | { kind: "capture"; captureKind: string; label: string | null }
    | {
        kind: "exception";
        title: string;
        severity: string;
        status: string;
    },
): string {
  if (item.kind === "call") {
    const parts = [
      `${item.direction} call`,
      `${item.fromNumber} → ${item.toNumber}`,
      item.disposition,
    ];
    if (item.summary?.trim()) {
      parts.push(item.summary.trim());
    }
    return parts.join(" · ");
  }
  if (item.kind === "capture") {
    return [item.label?.trim() || null, item.captureKind].filter(Boolean).join(" · ");
  }
  return `${item.title} · ${item.severity} · ${item.status}`;
}

export function CustomerDetailPage({ customerId }: Props) {
  const baseId = useId();
  const [tab, setTab] = useState<TabId>("overview");
  const data = useQuery(
    api.customers.detail,
    customerId ? { customerId: customerId as Id<"customers"> } : "skip",
  );

  const update = useMutation(api.customers.update);
  const archive = useMutation(api.customers.archive);

  const [overviewNotesDraft, setOverviewNotesDraft] = useState("");
  const [overviewSaving, setOverviewSaving] = useState(false);

  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [industry, setIndustry] = useState("");
  const [status, setStatus] = useState("");
  const [planTier, setPlanTier] = useState("");
  const [notes, setNotes] = useState("");
  const [externalId, setExternalId] = useState("");
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    if (!data?.customer) return;
    const c = data.customer;
    setName(c.name);
    setDomain(c.domain ?? "");
    setIndustry(c.industry ?? "");
    setStatus(c.status);
    setPlanTier(c.planTier ?? "");
    setNotes(c.notes ?? "");
    setExternalId(c.externalId ?? "");
    setOverviewNotesDraft(c.notes ?? "");
  }, [customerId, data?.customer?._id, data?.customer?.updatedAt]);

  const overviewNotesSaved = data?.customer?.notes ?? "";
  const overviewDirty =
    overviewNotesDraft !== (overviewNotesSaved ?? "");

  const isArchived =
    (data?.customer?.status ?? "").toLowerCase().trim() === "archived";

  if (data === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (data === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/dashboard/customers"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Customers
        </Link>
        <DashboardEmptyState
          title="Customer not found"
          description="This record may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const { customer, stats, contacts, activity } = data;
  const cid = customer._id;

  const statCards: {
    label: string;
    value: number;
    danger?: boolean;
  }[] = [
    { label: "Contacts", value: stats.contactCount },
    { label: "Calls", value: stats.callCount },
    { label: "Captured records", value: stats.capturedCount },
    {
      label: "Open exceptions",
      value: stats.openExceptions,
      danger: stats.openExceptions > 0,
    },
  ];

  async function saveOverviewNotes() {
    setOverviewSaving(true);
    try {
      await update({
        customerId: cid,
        notes: overviewNotesDraft.trim() || undefined,
      });
    } finally {
      setOverviewSaving(false);
    }
  }

  function discardOverviewNotes() {
    setOverviewNotesDraft(customer.notes ?? "");
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await update({
        customerId: cid,
        name: name.trim(),
        domain: domain.trim() || undefined,
        industry: industry.trim() || undefined,
        status: status.trim() || "prospect",
        planTier: planTier.trim() || undefined,
        notes: notes.trim() || undefined,
        externalId: externalId.trim() || undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function doArchive() {
    if (!confirm("Archive this customer? Linked records stay in place; you can set status back in Settings if needed.")) {
      return;
    }
    setArchiving(true);
    try {
      await archive({ customerId: cid });
    } finally {
      setArchiving(false);
    }
  }

  const subtitleParts = [customer.industry, customer.domain].filter(
    (x): x is string => Boolean(x && String(x).trim()),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <Link
        href="/dashboard/customers"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      >
        ← Customers
      </Link>

      <header className="flex flex-col gap-4 border-b border-border/60 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
              {customer.name}
            </h1>
            {statusPill(customer.status)}
            {planTierBadge(customer.planTier)}
          </div>
          {subtitleParts.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              {subtitleParts.join(" · ")}
            </p>
          ) : null}
        </div>
        {!isArchived ? (
          <button
            type="button"
            disabled={archiving}
            className={cn(buttonVariants({ variant: "outline" }), "shrink-0")}
            onClick={() => void doArchive()}
          >
            {archiving ? "Archiving…" : "Archive"}
          </button>
        ) : null}
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className={cn(
              "rounded-lg border border-border/60 bg-card px-4 py-3 shadow-xs",
              dashSurface,
            )}
          >
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {card.label}
            </p>
            <p
              className={cn(
                "mt-1 tabular-nums text-2xl font-semibold text-foreground",
                card.danger && "text-destructive",
              )}
            >
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div
        role="tablist"
        aria-label="Customer sections"
        className="flex flex-wrap gap-1 border-b border-border/60"
      >
        {TABS.map((t) => {
          const selected = tab === t.id;
          const count =
            t.id === "contacts"
              ? contacts.length
              : t.id === "activity"
                ? stats.activityTotalCount
                : null;
          const label =
            count != null ? `${t.label} (${count})` : t.label;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(t.id)}
              className={cn(
                "relative -mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors duration-200",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                selected
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      {tab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-3">
            <h2 className="text-sm font-medium text-foreground">Notes</h2>
            <textarea
              id={`${baseId}-overview-notes`}
              value={overviewNotesDraft}
              onChange={(e) => setOverviewNotesDraft(e.target.value)}
              className={notesFieldClass}
              placeholder="Context for your team — strategy, escalation history, buying signals…"
              disabled={overviewSaving}
              aria-label="Customer notes"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!overviewDirty || overviewSaving}
                className={cn(buttonVariants())}
                onClick={() => void saveOverviewNotes()}
              >
                {overviewSaving ? "Saving…" : "Save notes"}
              </button>
              <button
                type="button"
                disabled={!overviewDirty || overviewSaving}
                className={cn(buttonVariants({ variant: "outline" }))}
                onClick={discardOverviewNotes}
              >
                Discard
              </button>
            </div>
          </div>
          <div
            className={cn(
              "rounded-xl border border-border/60 bg-muted/15 p-4 lg:col-span-2",
              dashSurface,
            )}
          >
            <h2 className="text-sm font-medium text-foreground">Details</h2>
            <dl className="mt-3 grid gap-3 text-sm">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Domain
                </dt>
                <dd className="mt-0.5 break-all text-foreground">
                  {customer.domain?.trim() ? customer.domain : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Industry
                </dt>
                <dd className="mt-0.5 text-foreground">
                  {customer.industry?.trim() ? customer.industry : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Plan tier
                </dt>
                <dd className="mt-0.5 text-foreground">
                  {customer.planTier?.trim() ? customer.planTier : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  External ID
                </dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-foreground">
                  {customer.externalId?.trim() ? customer.externalId : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Created
                </dt>
                <dd className="mt-0.5 tabular-nums text-foreground">
                  {formatWhen(customer.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Updated
                </dt>
                <dd className="mt-0.5 tabular-nums text-foreground">
                  {formatWhen(customer.updatedAt)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : null}

      {tab === "contacts" ? (
        contacts.length === 0 ? (
          <DashboardEmptyState
            className="py-8"
            title="No linked contacts"
            description="Link contacts to this customer from Convex or future contact tools."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border/60">
            <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border/60 bg-muted/30">
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Name
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Title
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Email
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Phone
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Lead stage
                  </th>
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => (
                  <tr
                    key={c._id}
                    className="border-b border-border/40 last:border-b-0"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/contacts/${c._id}`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {c.displayName}
                      </Link>
                    </td>
                    <td className="max-w-[160px] truncate px-4 py-3 text-muted-foreground">
                      {c.jobTitle?.trim() || "—"}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground">
                      {c.email?.trim() ? (
                        <a
                          href={`mailto:${c.email}`}
                          className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                          title={c.email}
                        >
                          {c.email}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {c.phone?.trim() ? (
                        <a
                          href={`tel:${c.phone.replace(/\s+/g, "")}`}
                          className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                        >
                          {c.phone}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 capitalize text-muted-foreground">
                      {c.leadStage?.trim() || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {tab === "activity" ? (
        activity.length === 0 ? (
          <DashboardEmptyState
            className="py-8"
            title="No activity yet"
            description="Calls, captured data, and exceptions linked to this customer will show here."
          />
        ) : (
          <ul className="space-y-2">
            {activity.map((item) => {
              const kind = activityKindLabel(item.kind);
              const body = activityBodyText(item);
              const worker = item.workerName?.trim() || null;
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  className="rounded-lg border border-border/50 bg-card px-4 py-3 text-sm"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium text-foreground">{kind}</span>
                    <span className="tabular-nums text-xs text-muted-foreground">
                      {formatWhen(item.at)}
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">
                    {body}
                  </p>
                  {worker ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Worker · {worker}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )
      ) : null}

      {tab === "settings" ? (
        <form
          onSubmit={saveSettings}
          className="max-w-xl space-y-4 rounded-xl border border-border/60 bg-card p-5"
        >
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-name`}>
              Name
            </label>
            <input
              id={`${baseId}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={cn(fieldClass, "h-9")}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-domain`}>
              Domain
            </label>
            <input
              id={`${baseId}-domain`}
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className={cn(fieldClass, "h-9")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-industry`}>
              Industry
            </label>
            <input
              id={`${baseId}-industry`}
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className={cn(fieldClass, "h-9")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-status`}>
              Status
            </label>
            <select
              id={`${baseId}-status`}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={cn(fieldClass, "h-9")}
            >
              <option value="prospect">Prospect</option>
              <option value="active">Active</option>
              <option value="churned">Churned</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-plan`}>
              Plan tier
            </label>
            <input
              id={`${baseId}-plan`}
              value={planTier}
              onChange={(e) => setPlanTier(e.target.value)}
              className={cn(fieldClass, "h-9")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-ext`}>
              External ID
            </label>
            <input
              id={`${baseId}-ext`}
              value={externalId}
              onChange={(e) => setExternalId(e.target.value)}
              className={cn(fieldClass, "h-9 font-mono text-xs")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-notes`}>
              Notes
            </label>
            <textarea
              id={`${baseId}-notes`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              className={cn(fieldClass, "min-h-[96px] resize-y")}
            />
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="submit" disabled={saving} className={cn(buttonVariants())}>
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/CustomersPageContent.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";
import { CreateCustomerDialog } from "@/components/dashboard/CreateCustomerDialog";
import { cn } from "@/lib/utils";

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(ts));
}

const empty = () => <span className="text-muted-foreground">—</span>;

function statusPill(status: string) {
  const s = status.toLowerCase().trim();
  const base =
    "inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize leading-tight";

  if (s === "active") {
    return (
      <span
        className={cn(
          base,
          "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
        )}
      >
        {status}
      </span>
    );
  }
  if (s === "churned") {
    return (
      <span
        className={cn(
          base,
          "bg-amber-500/15 text-amber-900 dark:text-amber-200",
        )}
      >
        {status}
      </span>
    );
  }
  if (s === "archived") {
    return (
      <span
        className={cn(
          base,
          "bg-muted text-muted-foreground ring-1 ring-border/60",
        )}
      >
        {status}
      </span>
    );
  }
  /* prospect and default */
  return (
    <span
      className={cn(
        base,
        "bg-sky-500/15 text-sky-900 dark:text-sky-200",
      )}
    >
      {status}
    </span>
  );
}

export type CustomersTableProps = {
  onRequestNewCustomer?: () => void;
};

export function CustomersTable({ onRequestNewCustomer }: CustomersTableProps) {
  const router = useRouter();
  const rows = useQuery(api.customers.listForTable, {});

  if (rows === undefined) {
    return <DashboardTableSkeleton rows={8} />;
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        title="No customers yet"
        description="Create a customer to roll up activity from contacts, call logs, captured data, and exceptions."
        action={
          onRequestNewCustomer ? (
            <button
              type="button"
              className={cn(buttonVariants(), "inline-flex")}
              onClick={onRequestNewCustomer}
            >
              Create your first customer
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border/60 motion-safe:transition-shadow motion-safe:duration-200">
      <table className="w-full min-w-[920px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border/60 bg-muted/30">
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Name
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Status
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Industry
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Plan
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Contacts
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Calls
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Open exceptions
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Last activity
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row._id}
              role="link"
              tabIndex={0}
              aria-label={`Open ${row.name}`}
              className={cn(
                "cursor-pointer border-b border-border/40 last:border-b-0",
                dashRow,
                "hover:bg-muted/25 focus-visible:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              )}
              onClick={() => router.push(`/dashboard/customers/${row._id}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(`/dashboard/customers/${row._id}`);
                }
              }}
            >
              <td className="max-w-[240px] px-4 py-3">
                <div className="font-medium text-foreground">{row.name}</div>
                {row.domain ? (
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {row.domain}
                  </div>
                ) : null}
              </td>
              <td className="whitespace-nowrap px-4 py-3 align-middle">
                {statusPill(row.status)}
              </td>
              <td className="max-w-[160px] truncate px-4 py-3 text-muted-foreground">
                {row.industry ?? empty()}
              </td>
              <td className="max-w-[120px] truncate px-4 py-3 text-muted-foreground">
                {row.planTier ?? empty()}
              </td>
              <td className="tabular-nums px-4 py-3 text-muted-foreground">
                {row.contactCount}
              </td>
              <td className="tabular-nums px-4 py-3 text-muted-foreground">
                {row.callCount}
              </td>
              <td className="tabular-nums px-4 py-3">
                {row.openExceptions > 0 ? (
                  <span className="font-medium text-destructive tabular-nums">
                    {row.openExceptions}
                  </span>
                ) : (
                  <span className="text-muted-foreground">0</span>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                {row.lastActivityAt != null
                  ? formatWhen(row.lastActivityAt)
                  : empty()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Header (“Customers”), New customer control, table, and create dialog. */
export function CustomersPageContent() {
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
            Customers
          </h1>
          <p className="max-w-xl text-sm leading-snug text-muted-foreground">
            Roll up activity from contacts, calls, captured data, and exceptions
            for each account you work.
          </p>
        </div>
        <button
          type="button"
          className={cn(buttonVariants(), "shrink-0")}
          onClick={() => setCreateOpen(true)}
        >
          New customer
        </button>
      </div>

      <CustomersTable onRequestNewCustomer={() => setCreateOpen(true)} />

      <CreateCustomerDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/dashboard-states.tsx
````````````````````````````````````````````````````````````````````````

```
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Row hover / background updates from Convex subscriptions */
export const dashRow =
  "transition-[background-color,color,opacity] duration-200 ease-out";

/** Cards, bordered panels */
export const dashSurface =
  "transition-[background-color,border-color,box-shadow] duration-200 ease-out";

type DashboardEmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
};

export function DashboardEmptyState({
  title,
  description,
  action,
  className,
}: DashboardEmptyStateProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-dashed border-border/80 bg-gradient-to-b from-muted/20 via-muted/5 to-transparent px-5 py-10 text-center shadow-xs",
        dashSurface,
        className,
      )}
    >
      <p className="text-[15px] font-semibold tracking-tight text-foreground">
        {title}
      </p>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action ? (
        <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}

export function DetailLoadingSkeleton() {
  return (
    <div
      className="mx-auto max-w-3xl space-y-3"
      role="status"
      aria-busy="true"
      aria-label="Loading"
    >
      <span className="sr-only">Loading…</span>
      <div className="h-7 w-28 animate-pulse rounded-md bg-muted/50" />
      <div className="h-9 max-w-sm animate-pulse rounded-md bg-muted/45" />
      <div className="h-px w-full bg-border/40" />
      <div className="h-36 w-full animate-pulse rounded-lg border border-border/40 bg-muted/25" />
      <div className="h-16 w-full animate-pulse rounded-md bg-muted/20" />
    </div>
  );
}

type DashboardTableSkeletonProps = {
  rows?: number;
  showHeaderBar?: boolean;
};

export function DashboardTableSkeleton({
  rows = 7,
  showHeaderBar = true,
}: DashboardTableSkeletonProps) {
  return (
    <div
      className="overflow-hidden rounded-lg border border-border/60 shadow-xs"
      role="status"
      aria-busy="true"
      aria-label="Loading table"
    >
      <span className="sr-only">Loading table…</span>
      {showHeaderBar ? (
        <div className="h-10 animate-pulse bg-muted/30" />
      ) : null}
      <div className="divide-y divide-border/35">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 px-4 py-2.5"
          >
            <div className="h-3.5 w-3.5 shrink-0 animate-pulse rounded bg-muted/45" />
            <div className="h-3.5 min-w-0 flex-1 animate-pulse rounded bg-muted/40" />
            <div className="h-3.5 w-14 shrink-0 animate-pulse rounded bg-muted/38" />
            <div className="hidden h-3.5 w-20 shrink-0 animate-pulse rounded bg-muted/35 sm:block" />
            <div className="hidden h-3.5 w-24 shrink-0 animate-pulse rounded bg-muted/30 md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/DashboardActivityFeed.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

import {
  DashboardEmptyState,
  dashRow,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

function formatRelativeTime(fromMs: number, nowMs: number): string {
  const sec = Math.floor((nowMs - fromMs) / 1000);
  if (sec < 0) return "just now";
  if (sec < 10) return "just now";
  if (sec < 60) return `${sec} second${sec === 1 ? "" : "s"} ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"} ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} day${day === 1 ? "" : "s"} ago`;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(fromMs);
}

function useNowTicker(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function DashboardActivityFeed() {
  /** Convex `useQuery` opens a live subscription; rows refresh when data changes. */
  const items = useQuery(api.dashboard.activityFeed, { limit: 24 });
  const now = useNowTicker(30_000);

  return (
    <section className="space-y-2" aria-labelledby="dashboard-activity-heading">
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="dashboard-activity-heading"
          className="text-sm font-semibold tracking-tight text-foreground"
        >
          Recent activity
        </h2>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60 opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
          </span>
          Live
        </span>
      </div>

      <div
        className={cn(
          "rounded-lg border border-border bg-card shadow-xs",
          dashSurface,
        )}
      >
        {items === undefined ? (
          <ul className="divide-y divide-border px-1 py-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} className="px-4 py-2.5">
                <div className="h-4 w-full max-w-md animate-pulse rounded bg-muted/50" />
                <div className="mt-2 h-3 w-24 animate-pulse rounded bg-muted/40" />
              </li>
            ))}
          </ul>
        ) : items.length === 0 ? (
          <DashboardEmptyState
            className="border-none bg-transparent py-8"
            title="No activity yet"
            description="When workers complete calls or tasks, a live feed of what happened will appear here."
          />
        ) : (
          <ul
            className="divide-y divide-border motion-safe:transition-opacity motion-safe:duration-200"
            aria-live="polite"
            aria-relevant="additions text"
          >
            {items.map((row) => (
              <li
                key={row.key}
                className={cn("px-4 py-2.5", dashRow, "hover:bg-muted/20")}
              >
                <p
                  className={cn(
                    "text-sm leading-relaxed text-foreground",
                    row.tone === "warning" && "text-amber-900 dark:text-amber-200",
                  )}
                >
                  {row.workerId ? (
                    <Link
                      href={`/dashboard/workers/${row.workerId}`}
                      className="font-medium text-foreground underline-offset-4 transition-colors duration-200 hover:text-primary hover:underline"
                    >
                      {row.workerName}
                    </Link>
                  ) : (
                    <span className="font-medium">{row.workerName}</span>
                  )}{" "}
                  {row.action}{" "}
                  <span className="text-muted-foreground">
                    {formatRelativeTime(row.at, now)}.
                  </span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/DashboardCharts.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useQuery } from "convex/react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/convex/_generated/api";

import {
  DashboardEmptyState,
  dashRow,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

const PIE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

export function DashboardCharts() {
  const data = useQuery(api.dashboard.chartData, {});

  if (data === undefined) {
    return (
      <div className="grid gap-3 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="h-[220px] animate-pulse rounded-lg border border-border bg-muted/30"
          />
        ))}
      </div>
    );
  }

  const pieRows = data.statusToday.map((r) => ({
    name: r.status,
    value: r.count,
  }));
  const totalToday = data.statusToday.reduce((s, r) => s + r.count, 0);

  return (
    <div className="grid gap-3 motion-safe:transition-opacity motion-safe:duration-200 lg:grid-cols-2">
      <section
        className={cn(
          "rounded-lg border border-border bg-card p-3.5 shadow-xs",
          dashSurface,
        )}
      >
        <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Tasks per day
        </h3>
        <p className="mb-3 text-[11px] text-muted-foreground">
          Last 7 days, start time · UTC
        </p>
        <div className="h-[200px] w-full max-w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data.volumeByDay}
              margin={{ top: 6, right: 8, left: 0, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
                width={32}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "var(--foreground)",
                }}
                formatter={(value) => [
                  typeof value === "number" ? value : Number(value) || 0,
                  "Tasks",
                ]}
              />
              <Line
                type="monotone"
                dataKey="count"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ fill: "var(--primary)", r: 3, strokeWidth: 0 }}
                activeDot={{ r: 5, fill: "var(--primary)" }}
                name="Tasks"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section
        className={cn(
          "rounded-lg border border-border bg-card p-3.5 shadow-xs",
          dashSurface,
        )}
      >
        <h3 className="mb-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Tasks by status
        </h3>
        <p className="mb-2.5 text-[11px] text-muted-foreground">
          Started today · UTC
        </p>
        {totalToday === 0 ? (
          <DashboardEmptyState
            className="border-none bg-transparent py-8"
            title="No tasks yet today"
            description="Status mix will appear once tasks start in the current UTC day."
          />
        ) : (
          <div className="flex h-[200px] max-w-full flex-col gap-3 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-4">
            <div className="mx-auto h-[180px] w-[180px] shrink-0 min-[480px]:mx-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieRows}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={76}
                    paddingAngle={2}
                  >
                    {pieRows.map((_, i) => (
                      <Cell
                        key={i}
                        fill={PIE_COLORS[i % PIE_COLORS.length]}
                        stroke="var(--card)"
                        strokeWidth={1}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "var(--foreground)",
                    }}
                    formatter={(value, name) => [
                      typeof value === "number" ? value : Number(value) || 0,
                      name,
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="min-h-0 min-w-0 flex-1 space-y-1.5 overflow-y-auto text-xs">
              {data.statusToday.map((row, i) => (
                <li
                  key={row.status}
                  className={cn(
                    "flex items-center gap-2 rounded-md py-0.5",
                    dashRow,
                  )}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                    style={{
                      backgroundColor: PIE_COLORS[i % PIE_COLORS.length],
                    }}
                  />
                  <span
                    className="min-w-0 flex-1 truncate text-foreground"
                    title={row.status}
                  >
                    {row.status}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {row.count}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/DashboardRecentCaptured.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

import {
  DashboardEmptyState,
  dashRow,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

function formatRelativeTime(fromMs: number, nowMs: number): string {
  const sec = Math.floor((nowMs - fromMs) / 1000);
  if (sec < 0) return "just now";
  if (sec < 10) return "just now";
  if (sec < 60) return `${sec} second${sec === 1 ? "" : "s"} ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"} ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} day${day === 1 ? "" : "s"} ago`;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(fromMs);
}

function useNowTicker(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function DashboardRecentCaptured() {
  const rows = useQuery(api.dashboard.recentCapturedData, {});
  const now = useNowTicker(30_000);

  return (
    <section className="space-y-2" aria-labelledby="dashboard-captured-heading">
      <h2
        id="dashboard-captured-heading"
        className="text-sm font-semibold tracking-tight text-foreground"
      >
        Recent Captured Data
      </h2>
      <div
        className={cn(
          "rounded-lg border border-border bg-card shadow-xs",
          dashSurface,
        )}
      >
        {rows === undefined ? (
          <ul className="divide-y divide-border">
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} className="px-4 py-2.5">
                <div className="h-3 w-24 animate-pulse rounded bg-muted/50" />
                <div className="mt-2 h-3 w-full animate-pulse rounded bg-muted/40" />
                <div className="mt-2 h-3 w-2/3 animate-pulse rounded bg-muted/30" />
              </li>
            ))}
          </ul>
        ) : rows.length === 0 ? (
          <DashboardEmptyState
            className="border-none bg-transparent py-8"
            title="Nothing captured yet"
            description="Structured fields extracted during voice or browser runs will show up here for quick review."
          />
        ) : (
          <ul className="divide-y divide-border motion-safe:transition-opacity motion-safe:duration-200">
            {rows.map((row) => (
              <li
                key={row.id}
                className={cn("px-4 py-2.5", dashRow, "hover:bg-muted/20")}
              >
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {row.kind.replace(/_/g, " ")}
                </p>
                <p
                  className={cn(
                    "mt-1 line-clamp-2 text-sm leading-snug text-foreground",
                    !row.label && !row.payloadPreview && "text-muted-foreground",
                  )}
                >
                  {row.label ?? row.payloadPreview ?? "—"}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {row.workerId ? (
                    <Link
                      href={`/dashboard/workers/${row.workerId}`}
                      className="font-medium text-foreground underline-offset-4 transition-colors duration-200 hover:text-primary hover:underline"
                    >
                      {row.workerName}
                    </Link>
                  ) : (
                    <span>{row.workerName}</span>
                  )}{" "}
                  · {formatRelativeTime(row.capturedAt, now)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/DashboardSidebar.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Contact,
  FolderKanban,
  LayoutDashboard,
  Settings,
  Users,
} from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "dashboard-sidebar-collapsed";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/crm", label: "CRM", icon: FolderKanban },
  { href: "/dashboard/workers", label: "Workers", icon: Users },
  { href: "/dashboard/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/dashboard/customers", label: "Customers", icon: Building2 },
  { href: "/dashboard/contacts", label: "Contacts", icon: Contact },
  { href: "/dashboard/exceptions", label: "Exceptions", icon: AlertTriangle },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
] as const;

function navItemActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  if (href === "/dashboard/tasks") {
    return pathname === "/dashboard/tasks";
  }
  if (href === "/dashboard/customers") {
    return (
      pathname === "/dashboard/customers" ||
      pathname.startsWith("/dashboard/customers/")
    );
  }
  if (href === "/dashboard/crm") {
    return pathname === "/dashboard/crm" || pathname.startsWith("/dashboard/crm/");
  }
  if (href === "/dashboard/workers") {
    return (
      pathname === "/dashboard/workers" ||
      pathname.startsWith("/dashboard/workers/") ||
      pathname.startsWith("/dashboard/calls/") ||
      /^\/workers\/[^/]+$/.test(pathname)
    );
  }
  if (href === "/dashboard/contacts") {
    return (
      pathname === "/dashboard/contacts" ||
      pathname.startsWith("/dashboard/contacts/")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function DashboardSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed, hydrated]);

  return (
    <aside
      className={cn(
        "flex h-screen shrink-0 flex-col border-r border-border/40 transition-[width] duration-200 ease-out",
        "bg-muted/[0.22] text-foreground backdrop-blur-[2px] dark:bg-muted/12",
        collapsed ? "w-14" : "w-[13.5rem]",
      )}
    >
      <div
        className={cn(
          "flex h-12 shrink-0 items-center border-b border-border/35",
          collapsed ? "justify-center px-2" : "gap-1 px-2",
        )}
      >
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-md",
            "text-muted-foreground transition-colors duration-150",
            "hover:bg-muted/90 hover:text-foreground",
            "active:bg-muted",
            "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background focus-visible:outline-none",
          )}
          aria-expanded={!collapsed}
          aria-controls="dashboard-sidebar-nav"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <ChevronRight className="size-4" strokeWidth={1.75} />
          ) : (
            <ChevronLeft className="size-4" strokeWidth={1.75} />
          )}
        </button>
        {!collapsed ? (
          <Link
            href="/"
            className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-[13px] font-semibold tracking-tight text-foreground transition-colors duration-150 hover:bg-muted/80 hover:text-primary"
          >
            Actualizer
          </Link>
        ) : null}
      </div>
      <nav
        id="dashboard-sidebar-nav"
        aria-label="Workspace"
        className="flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden p-2"
      >
        {nav.map(({ href, label, icon: Icon }) => {
          const active = navItemActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={cn(
                "group relative flex items-center rounded-md text-[13px] font-medium leading-none outline-none",
                "transition-[background-color,color] duration-150 ease-out",
                "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                collapsed
                  ? "justify-center px-0 py-2.5"
                  : "gap-2.5 px-2 py-1.5",
                active
                  ? cn(
                      "z-0 text-foreground",
                      collapsed
                        ? "bg-primary/[0.14] text-primary ring-1 ring-inset ring-primary/15"
                        : "bg-primary/[0.09] hover:bg-primary/[0.12]",
                    )
                  : cn(
                      "text-muted-foreground",
                      "hover:bg-muted/80 hover:text-foreground",
                      "active:bg-muted",
                    ),
              )}
            >
              {active && !collapsed ? (
                <span
                  className="absolute top-1/2 left-0 z-10 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary"
                  aria-hidden
                />
              ) : null}
              <Icon
                className={cn(
                  "size-[15px] shrink-0 transition-[color,opacity] duration-150",
                  active
                    ? "text-primary opacity-100"
                    : "opacity-65 group-hover:opacity-100",
                )}
                strokeWidth={1.75}
              />
              <span
                className={cn(
                  "truncate transition-opacity duration-150",
                  collapsed ? "sr-only" : "inline",
                )}
              >
                {label}
              </span>
            </Link>
          );
        })}
      </nav>
      <div
        className={cn(
          "mt-auto shrink-0 border-t border-border/35 p-2",
          collapsed ? "flex justify-center" : "",
        )}
      >
        <ThemeToggle layout={collapsed ? "vertical" : "horizontal"} />
      </div>
    </aside>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/DashboardSummary.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

import { dashSurface } from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

function SummaryCard({
  title,
  value,
  hint,
  href,
}: {
  title: string;
  value: ReactNode;
  hint?: string;
  href?: string;
}) {
  const inner = (
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-foreground">
        {value}
      </p>
      {hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </>
  );

  const className = cn(
    "rounded-lg border border-border bg-card p-4 shadow-xs",
    dashSurface,
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(className, "block hover:border-border hover:bg-muted/25")}
      >
        {inner}
      </Link>
    );
  }

  return <div className={className}>{inner}</div>;
}

export function DashboardSummary() {
  const data = useQuery(api.dashboard.summary, {});

  if (data === undefined) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-lg border border-border bg-muted/35"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 motion-safe:transition-opacity motion-safe:duration-200">
      <SummaryCard
        title="Total Tasks Today"
        value={data.tasksToday}
        hint="Started today (UTC)"
      />
      <SummaryCard
        title="Success Rate"
        value={
          data.successRateToday === null ? "—" : `${data.successRateToday}%`
        }
        hint={
          data.successRateToday === null
            ? "No completions today (UTC)"
            : "Completed today (UTC)"
        }
      />
      <SummaryCard
        title="Exceptions Needing Review"
        value={data.exceptionsNeedingReview}
        hint="Open / not dismissed"
        href="/dashboard/exceptions"
      />
      <SummaryCard
        title="Active Workers"
        value={data.activeWorkers}
        hint="Not archived or disabled"
      />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/DashboardToastHost.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useEffect, useRef } from "react";

import { useTheme } from "@/components/theme-provider";
import { Toaster, toast } from "sonner";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { isInProgressStatus, resolveStatusTone } from "@/lib/status-badge";

type TaskSnap = {
  startedAt?: number;
  completedAt?: number;
  status: string;
  errorMessage?: string;
};

function snap(t: {
  startedAt?: number;
  completedAt?: number;
  status: string;
  errorMessage?: string;
}): TaskSnap {
  return {
    startedAt: t.startedAt,
    completedAt: t.completedAt,
    status: t.status,
    errorMessage: t.errorMessage,
  };
}

function taskFailed(t: { status: string; errorMessage?: string }) {
  return resolveStatusTone(t.status) === "failed" || Boolean(t.errorMessage);
}

function useDashboardToastSubscriptions() {
  const tasks = useQuery(api.tasks.watchListForToasts, {});
  const exceptions = useQuery(api.exceptions.watchListForToasts, {});

  const tasksReady = useRef(false);
  const taskPrev = useRef<Map<string, TaskSnap>>(new Map());

  const excReady = useRef(false);
  const excSeen = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (tasks === undefined) return;

    if (!tasksReady.current) {
      for (const t of tasks) {
        taskPrev.current.set(t._id, snap(t));
      }
      tasksReady.current = true;
      return;
    }

    for (const t of tasks) {
      const id = t._id;
      const prev = taskPrev.current.get(id);

      if (!prev) {
        if (t.completedAt) {
          if (taskFailed(t)) {
            toast.error("Task failed", {
              description: `${t.workerName} · ${t.taskType}${t.errorMessage ? ` — ${t.errorMessage}` : ""}`,
            });
          } else {
            toast.success("Task completed", {
              description: `${t.workerName} · ${t.taskType}`,
            });
          }
        } else if (t.startedAt || isInProgressStatus(t.status)) {
          toast.info("Task started", {
            description: `${t.workerName} · ${t.taskType}`,
          });
        }
      } else {
        if (!prev.completedAt && t.completedAt) {
          if (taskFailed(t)) {
            toast.error("Task failed", {
              description: `${t.workerName} · ${t.taskType}${t.errorMessage ? ` — ${t.errorMessage}` : ""}`,
            });
          } else {
            toast.success("Task completed", {
              description: `${t.workerName} · ${t.taskType}`,
            });
          }
        } else if (
          !t.completedAt &&
          ((!prev.startedAt && Boolean(t.startedAt)) ||
            (!isInProgressStatus(prev.status) && isInProgressStatus(t.status)))
        ) {
          toast.info("Task started", {
            description: `${t.workerName} · ${t.taskType}`,
          });
        }
      }

      taskPrev.current.set(id, snap(t));
    }
  }, [tasks]);

  useEffect(() => {
    if (exceptions === undefined) return;

    if (!excReady.current) {
      for (const e of exceptions) {
        excSeen.current.add(e._id);
      }
      excReady.current = true;
      return;
    }

    for (const e of exceptions) {
      if (!excSeen.current.has(e._id)) {
        excSeen.current.add(e._id);
        toast.warning("Exception recorded", {
          description: e.title,
        });
      }
    }
  }, [exceptions]);
}

export function DashboardToastHost() {
  useDashboardToastSubscriptions();
  const { resolvedTheme, mounted } = useTheme();

  const toasterTheme =
    mounted && resolvedTheme === "dark"
      ? "dark"
      : mounted && resolvedTheme === "light"
        ? "light"
        : "system";

  return (
    <Toaster
      position="bottom-right"
      theme={toasterTheme}
      richColors
      closeButton
      offset={16}
      toastOptions={{
        classNames: {
          toast:
            "border border-border bg-card text-foreground shadow-lg backdrop-blur-sm",
          title: "text-foreground",
          description: "text-muted-foreground",
        },
      }}
    />
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/ExceptionDetailPage.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";

const notesFieldClass = cn(
  "w-full min-h-[120px] resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow]",
  "placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

type ExceptionDetailPageProps = {
  exceptionId: string;
};

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-72 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function severityBadgeClass(severity: string): string {
  const s = severity.toLowerCase();
  if (s === "critical" || s === "high") {
    return "border-destructive/30 bg-destructive/10 text-destructive";
  }
  if (s === "medium") {
    return "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-300";
  }
  return "border-border bg-muted text-muted-foreground";
}

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function ExceptionDetailPage({ exceptionId }: ExceptionDetailPageProps) {
  const data = useQuery(
    api.exceptions.detail,
    exceptionId ? { exceptionId: exceptionId as Id<"exceptions"> } : "skip",
  );

  const saveNotes = useMutation(api.exceptions.saveResolutionNotes);
  const resolveExc = useMutation(api.exceptions.resolve);

  const [notesDraft, setNotesDraft] = useState("");
  const [notesSaved, setNotesSaved] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [resolveBusy, setResolveBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setNotesDraft(data.exception.resolutionNotes ?? "");
  }, [data?.exception._id]);

  async function handleSaveNotes() {
    if (!data) return;
    setNotesSaving(true);
    setNotesSaved(false);
    try {
      await saveNotes({
        exceptionId: data.exception._id,
        notes: notesDraft,
      });
      setNotesSaved(true);
      window.setTimeout(() => setNotesSaved(false), 2000);
    } finally {
      setNotesSaving(false);
    }
  }

  async function handleResolve() {
    if (!data) return;
    const st = data.exception.status.toLowerCase().trim();
    if (st === "resolved" || st === "dismissed") return;
    setResolveBusy(true);
    try {
      await resolveExc({
        exceptionId: data.exception._id,
        resolutionNotes: notesDraft,
      });
    } finally {
      setResolveBusy(false);
    }
  }

  if (data === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (data === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/dashboard/exceptions"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Exceptions
        </Link>
        <DashboardEmptyState
          title="Exception not found"
          description="This record may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const { exception, task } = data;
  const st = exception.status.toLowerCase().trim();
  const isClosed = st === "resolved" || st === "dismissed";

  return (
    <div className="mx-auto max-w-3xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <div className="flex flex-wrap items-center gap-2.5">
        <Link
          href="/dashboard/exceptions"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Exceptions
        </Link>
        {!isClosed ? (
          <button
            type="button"
            disabled={resolveBusy}
            onClick={handleResolve}
            className={cn(
              buttonVariants({ size: "sm" }),
              "min-w-[7.5rem] transition-opacity duration-200",
            )}
          >
            {resolveBusy ? "Working…" : "Mark resolved"}
          </button>
        ) : null}
      </div>

      <header className="space-y-2 border-b border-border/60 pb-4">
        <div className="flex flex-wrap items-start gap-3">
          <h1 className="flex-1 text-xl font-semibold tracking-tight text-foreground md:text-2xl">
            {exception.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide",
                severityBadgeClass(exception.severity),
              )}
            >
              {exception.severity}
            </span>
            <span className={statusBadgeClassName(exception.status)}>
              {exception.status}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="capitalize">
            Issue type · {exception.category.replace(/_/g, " ")}
          </span>
          <span className="tabular-nums">Logged · {formatWhen(exception.createdAt)}</span>
          {exception.workerId ? (
            <span>
              Worker ·{" "}
              <Link
                href={`/dashboard/workers/${exception.workerId}`}
                className="font-medium text-primary underline-offset-2 hover:underline"
              >
                {exception.workerName}
              </Link>
            </span>
          ) : (
            <span>Worker · {exception.workerName}</span>
          )}
        </div>
      </header>

      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Task transcript
        </h2>
        {task?.transcript ? (
          <div className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-background px-3 py-2.5 text-[13px] leading-relaxed text-foreground">
            {task.transcript}
          </div>
        ) : (
          <DashboardEmptyState
            className="border-none bg-transparent py-4"
            title="No transcript"
            description={
              task
                ? task.taskType === "voice"
                  ? "No transcript was stored for this voice task."
                  : "Transcripts apply to voice tasks; this run was browser automation."
                : "No task is linked to this exception, so there is no transcript."
            }
          />
        )}
      </section>

      <section
        className={cn(
          "space-y-2.5 rounded-lg border border-border/60 bg-muted/15 p-3.5",
          dashSurface,
        )}
      >
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          What went wrong
        </h2>
        {exception.detail ? (
          <p className="text-sm leading-relaxed text-foreground">{exception.detail}</p>
        ) : null}
        {exception.errorMessage ? (
          <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {exception.errorMessage}
          </p>
        ) : null}
        {!exception.detail && !exception.errorMessage ? (
          <p className="text-sm leading-snug text-muted-foreground">
            No extra detail beyond the title and category.
          </p>
        ) : null}
        {exception.context ? (
          <div className="space-y-1">
            <p className="text-[10px] font-medium uppercase text-muted-foreground">
              Context
            </p>
            <JsonBlock value={exception.context} />
          </div>
        ) : null}
      </section>

      <section className="space-y-2">
        <label
          htmlFor="resolution-notes"
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Resolution notes
        </label>
        <p className="text-xs text-muted-foreground">
          Describe what you did or decided. Save with{" "}
          <span className="font-medium text-foreground">Save notes</span>. Use{" "}
          <span className="font-medium text-foreground">Mark resolved</span> when
          the item is closed (your current note text is saved with it).
        </p>
        <textarea
          id="resolution-notes"
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          placeholder="e.g. Called customer back, corrected the record in CRM, retried task…"
          rows={5}
          className={notesFieldClass}
          disabled={notesSaving}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={notesSaving}
            onClick={handleSaveNotes}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            {notesSaving ? "Saving…" : "Save notes"}
          </button>
          {notesSaved ? (
            <span className="text-xs text-muted-foreground transition-opacity duration-200">
              Saved.
            </span>
          ) : null}
        </div>
      </section>

      {exception.resolvedAt ? (
        <p className="text-xs text-muted-foreground">
          Resolved {formatWhen(exception.resolvedAt)}
          {exception.resolvedBy ? ` · ${exception.resolvedBy}` : null}
        </p>
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/ExceptionsTable.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";

function formatStartedAt(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

function formatIssueType(category: string): string {
  const t = category.trim() || "—";
  return t.replace(/_/g, " ");
}

function severityBadgeClass(severity: string): string {
  const s = severity.toLowerCase();
  if (s === "critical" || s === "high") {
    return "border-destructive/30 bg-destructive/10 text-destructive";
  }
  if (s === "medium") {
    return "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-300";
  }
  return "border-border bg-muted text-muted-foreground";
}

export function ExceptionsTable() {
  const router = useRouter();
  const rows = useQuery(api.exceptions.listWithTasks, {});
  const resolveException = useMutation(api.exceptions.resolve);
  const [pendingId, setPendingId] = useState<Id<"exceptions"> | null>(null);

  async function onResolve(id: Id<"exceptions">) {
    setPendingId(id);
    try {
      await resolveException({ exceptionId: id });
    } finally {
      setPendingId(null);
    }
  }

  if (rows === undefined) {
    return <DashboardTableSkeleton rows={6} />;
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        title="No task exceptions"
        description="When a run raises an exception tied to a task, it appears here for triage and resolution."
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border/60 motion-safe:transition-shadow motion-safe:duration-200">
      <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border/60 bg-muted/30">
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Worker
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Issue Type
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Severity
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Started At
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Status
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const st = row.status.toLowerCase().trim();
            const isClosed = st === "resolved" || st === "dismissed";
            const busy = pendingId === row._id;

            return (
              <tr
                key={row._id}
                role="link"
                tabIndex={0}
                aria-label={`Open exception: ${row.title}`}
                className={cn(
                  "cursor-pointer border-b border-border/40 last:border-b-0",
                  dashRow,
                  "hover:bg-muted/25 focus-visible:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                )}
                onClick={() => router.push(`/dashboard/exceptions/${row._id}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    router.push(`/dashboard/exceptions/${row._id}`);
                  }
                }}
              >
                <td className="max-w-[180px] truncate px-4 py-3 font-medium text-foreground">
                  {row.workerId ? (
                    <Link
                      href={`/dashboard/workers/${row.workerId}`}
                      className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {row.workerName}
                    </Link>
                  ) : (
                    row.workerName
                  )}
                </td>
                <td className="max-w-[220px] px-4 py-3 text-muted-foreground">
                  <span className="capitalize" title={row.title}>
                    {formatIssueType(row.issueType)}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide",
                      severityBadgeClass(row.severity),
                    )}
                  >
                    {row.severity}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                  {formatStartedAt(row.startedAt)}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span className={statusBadgeClassName(row.status)}>
                    {row.status}
                  </span>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <button
                    type="button"
                    disabled={isClosed || busy}
                    onClick={(e) => {
                      e.stopPropagation();
                      onResolve(row._id);
                    }}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "min-w-[4.5rem] transition-opacity duration-200",
                    )}
                  >
                    {busy ? "Working…" : "Resolve"}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/LiveBrowserSession.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
} from "@/components/dashboard/dashboard-states";
import {
  BrowserChromeWithAnimatedCursor,
  BrowserRunCrmPreview,
} from "@/components/dashboard/browser-run-demo-viewport";
import { cn } from "@/lib/utils";

function ReasoningBlock({
  label,
  text,
}: {
  label: string;
  text: string | undefined | null;
}) {
  if (!text?.trim()) {
    return null;
  }
  return (
    <div className="space-y-1 rounded-lg border border-border/50 bg-muted/15 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="text-[13px] leading-relaxed text-foreground whitespace-pre-wrap">
        {text.trim()}
      </p>
    </div>
  );
}

export function LiveBrowserSession({ taskId }: { taskId: string }) {
  const session = useQuery(
    api.browserLive.getByTaskId,
    taskId ? { taskId: taskId as Id<"tasks"> } : "skip",
  );
  const task = useQuery(
    api.tasks.get,
    taskId ? { id: taskId as Id<"tasks"> } : "skip",
  );
  const expansion = useQuery(
    api.tasks.expansionData,
    taskId ? { taskId: taskId as Id<"tasks"> } : "skip",
  );

  if (session === undefined || task === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (!task) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <DashboardEmptyState
          title="Task not found"
          description="This task may have been deleted or the id is invalid."
        />
        <Link href="/dashboard/tasks" className={cn(buttonVariants({ variant: "outline" }))}>
          ← Tasks
        </Link>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <DashboardEmptyState
          title="No live session"
          description="This task has no browser live row yet. Start a browser test from the worker page, or the session may still be initializing."
        />
        <Link
          href={`/dashboard/workers/${task.workerId}`}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Worker
        </Link>
      </div>
    );
  }

  const frame =
    session.displayScreenshotUrl?.trim() ||
    session.screenshotUrl?.trim() ||
    null;

  /** Scripted demos use picsum or `browser_simulation`; live runs use real runner screenshots. */
  const usesDemoPlaceholderViewport =
    task.triggerSource === "browser_simulation" ||
    Boolean(
      frame &&
        (frame.includes("picsum.photos") || frame.includes("picsum.")),
    );

  const running =
    session.phase !== "completed" &&
    session.phase !== "failed" &&
    task.status === "in_progress";

  const stepLabel =
    session.stepNumber != null ? `Step ${session.stepNumber}` : null;

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      {usesDemoPlaceholderViewport ? (
        <div
          role="note"
          className="rounded-lg border border-primary/25 bg-primary/[0.06] px-4 py-3 text-sm text-foreground"
        >
          <p className="font-medium text-foreground">Product demo mode</p>
          <p className="mt-1 text-muted-foreground leading-relaxed">
            The main panel is a live CRM-style view fed by this task (streaming fields
            now, structured captures when the run finishes). On the right, a stylized
            portal with a moving pointer is{" "}
            <strong className="font-medium text-foreground">CSS-only</strong> motion,
            not a recording API. With{" "}
            <span className="font-mono text-foreground/90">BROWSER_USE_RUNNER_URL</span>{" "}
            configured, this page instead shows{" "}
            <strong className="font-medium text-foreground">real Playwright</strong>{" "}
            screenshots from your runner.
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/dashboard/workers/${task.workerId}`}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Worker
        </Link>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {stepLabel ? (
            <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
              {stepLabel}
            </span>
          ) : null}
          {running ? (
            <span className="inline-flex items-center gap-2 font-medium text-primary">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/40 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-primary" />
              </span>
              Live
            </span>
          ) : (
            <span className="text-muted-foreground capitalize">
              {session.phase.replace(/_/g, " ")}
            </span>
          )}
        </div>
      </div>

      <header className="space-y-1 border-b border-border/60 pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          Browser run
        </h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">
            {session.currentTitle?.trim() || "—"}
          </span>
          {session.currentUrl ? (
            <span className="mt-1 block truncate font-mono text-xs text-foreground/85">
              {session.currentUrl}
            </span>
          ) : null}
        </p>
        {session.actionLine?.trim() ? (
          <p className="text-sm leading-snug text-foreground">
            <span className="text-muted-foreground">Now: </span>
            {session.actionLine.trim()}
          </p>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-5">
        {usesDemoPlaceholderViewport ? (
          <>
            <div className="space-y-4 lg:col-span-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                CRM preview (live fields + captures)
              </p>
              <BrowserRunCrmPreview
                captured={expansion?.captured}
                session={session}
                task={task}
                running={running}
                loading={expansion === undefined}
              />
            </div>
            <div className="space-y-4 lg:col-span-2">
              <BrowserChromeWithAnimatedCursor
                session={session}
                running={running}
              />
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Planned actions
                </p>
                <pre className="mt-2 max-h-[140px] overflow-auto rounded-lg border border-border/60 bg-card p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {session.interactionSummary?.trim() ||
                    "Model actions (click, input_text, etc.) appear here each step."}
                </pre>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Activity log
                </p>
                <pre className="mt-2 max-h-[160px] overflow-auto rounded-lg border border-border/60 bg-card p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {session.log || "—"}
                </pre>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-4 lg:col-span-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Screenshot (per step)
              </p>
              <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/20 shadow-sm">
                {frame ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={frame}
                    alt="Latest Browser Use viewport"
                    className="aspect-video w-full bg-background object-contain"
                    width={880}
                    height={520}
                  />
                ) : (
                  <div className="flex aspect-video items-center justify-center px-4 text-center text-sm text-muted-foreground">
                    {running
                      ? "Waiting for the first screenshot from the runner…"
                      : "No screenshot for this run."}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Agent reasoning
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <ReasoningBlock label="Thinking" text={session.agentThinking} />
                  <ReasoningBlock
                    label="Previous step"
                    text={session.agentEvalPreviousGoal}
                  />
                  <ReasoningBlock label="Memory" text={session.agentMemory} />
                  <ReasoningBlock label="Next goal" text={session.agentNextGoal} />
                </div>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-2">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Planned actions
                </p>
                <pre className="mt-2 max-h-[220px] overflow-auto rounded-lg border border-border/60 bg-card p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {session.interactionSummary?.trim() ||
                    "Model actions (click, input_text, etc.) appear here each step."}
                </pre>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Activity log
                </p>
                <pre className="mt-2 max-h-[280px] overflow-auto rounded-lg border border-border/60 bg-card p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {session.log || "—"}
                </pre>
              </div>
            </div>
          </>
        )}
      </div>

      {usesDemoPlaceholderViewport ? (
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Agent reasoning
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <ReasoningBlock label="Thinking" text={session.agentThinking} />
            <ReasoningBlock
              label="Previous step"
              text={session.agentEvalPreviousGoal}
            />
            <ReasoningBlock label="Memory" text={session.agentMemory} />
            <ReasoningBlock label="Next goal" text={session.agentNextGoal} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/LiveVoiceCallView.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { buttonVariants } from "@/components/ui/button";
import { DashboardEmptyState } from "@/components/dashboard/dashboard-states";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

function phaseDisplayLabel(uiPhase: string): string {
  switch (uiPhase) {
    case "dialing":
      return "Dialing";
    case "connected":
      return "Connected";
    case "talking":
      return "Talking";
    case "completed":
      return "Completed";
    default:
      return uiPhase;
  }
}

function statusToneForPhase(uiPhase: string): string {
  if (uiPhase === "completed") return "completed";
  if (uiPhase === "dialing") return "queued";
  return "in_progress";
}

type LiveVoiceCallViewProps = {
  retellCallId: string;
};

export function LiveVoiceCallView({ retellCallId }: LiveVoiceCallViewProps) {
  const session = useQuery(api.liveVoiceCall.getByRetellCallId, {
    retellCallId,
  });
  const worker = useQuery(
    api.workers.get,
    session?.workerId ? { id: session.workerId } : "skip",
  );

  const sync = useAction(api.liveVoiceCallActions.syncRetellCallForLiveView);
  const hangUp = useAction(api.liveVoiceCallActions.hangUpRetellCall);

  const endRef = useRef<HTMLDivElement>(null);
  const [hangUpBusy, setHangUpBusy] = useState(false);

  useEffect(() => {
    if (session === undefined || session === null) {
      return;
    }
    if (session.uiPhase === "completed") {
      return;
    }
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      sync({ retellCallId }).catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [session, retellCallId, sync]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [session?.transcript]);

  if (session === undefined) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 motion-safe:animate-pulse">
        <div className="h-8 w-40 rounded-md bg-muted" />
        <div className="h-48 rounded-xl border border-border/60 bg-muted/30" />
      </div>
    );
  }

  if (session === null) {
    return (
      <div className="mx-auto max-w-2xl">
        <DashboardEmptyState
          title="Call not found"
          description="This live session may have expired or the link is invalid. Start a new test call from a voice worker."
        />
        <Link
          href="/dashboard/workers"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "mt-4 inline-flex",
          )}
        >
          ← Workers
        </Link>
      </div>
    );
  }

  const done = session.uiPhase === "completed";

  async function onHangUp() {
    setHangUpBusy(true);
    try {
      await hangUp({ retellCallId });
    } finally {
      setHangUpBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={
            worker
              ? `/dashboard/workers/${worker._id}`
              : "/dashboard/workers"
          }
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← {worker?.name ?? "Workers"}
        </Link>
      </div>

      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border/60 pb-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Live call
          </h1>
          <p className="font-mono text-xs text-muted-foreground">
            {session.retellCallId}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={statusBadgeClassName(statusToneForPhase(session.uiPhase))}
          >
            {phaseDisplayLabel(session.uiPhase)}
          </span>
          <button
            type="button"
            disabled={done || hangUpBusy}
            className={cn(buttonVariants({ variant: "destructive", size: "sm" }))}
            onClick={() => void onHangUp()}
          >
            {hangUpBusy ? "Hanging up…" : "Hang up"}
          </button>
        </div>
      </header>

      <p className="text-xs text-muted-foreground">
        Status updates from Retell webhooks when{" "}
        <code className="rounded bg-muted px-1 py-px text-[11px]">
          RETELL_WEBHOOK_URL
        </code>{" "}
        is set; this page also polls every few seconds so local dev works without
        a tunnel.
      </p>

      <div
        className={cn(
          "rounded-xl border border-border/60 bg-muted/15 px-4 py-3",
          "min-h-[280px] max-h-[min(60vh,520px)] overflow-y-auto",
        )}
      >
        {session.transcript.trim() ? (
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-foreground">
            {session.transcript}
          </pre>
        ) : (
          <p className="text-sm text-muted-foreground">
            {done
              ? "No transcript text was returned for this call."
              : "Waiting for audio and transcription…"}
          </p>
        )}
        <div ref={endRef} />
      </div>

      {session.disconnectionReason ? (
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Reason: </span>
          {session.disconnectionReason}
        </p>
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/SettingsWebhookForm.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function SettingsWebhookForm() {
  const saved = useQuery(api.settings.getOutboundWebhookUrl);
  const setUrl = useMutation(api.settings.setOutboundWebhookUrl);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (saved !== undefined) setValue(saved);
  }, [saved]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await setUrl({ url: value });
      toast.success("Webhook URL saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  if (saved === undefined) {
    return (
      <div className="h-24 animate-pulse rounded-lg border border-border/50 bg-muted/30" />
    );
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border border-border/60 bg-card p-5">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Outbound webhook</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          We&apos;ll POST JSON to this URL when tasks finish (
          <code className="rounded bg-muted px-1 text-xs">task.completed</code> /{" "}
          <code className="rounded bg-muted px-1 text-xs">task.failed</code>) and when a
          new exception is opened (
          <code className="rounded bg-muted px-1 text-xs">exception.created</code>
          ). Configure here or on the public{" "}
          <a href="/settings" className="font-medium text-primary underline-offset-2 hover:underline">
            /settings
          </a>{" "}
          page. Signing and auth are planned—keep the URL private.
        </p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="webhook-url" className="text-sm font-medium text-foreground">
          Webhook URL
        </label>
        <input
          id="webhook-url"
          name="webhookUrl"
          type="url"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="https://example.com/hooks/actualizer"
          className={cn(fieldClass, "h-10 font-mono text-[13px]")}
          autoComplete="off"
        />
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={saving} className={cn(buttonVariants())}>
          {saving ? "Saving…" : "Save webhook"}
        </button>
      </div>
    </form>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/TaskExpansionPanel.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import { CapturedStructuredSection } from "@/components/dashboard/CapturedDataDisplay";

type TaskExpansionPanelProps = {
  taskId: Id<"tasks">;
  transcript: string | undefined;
  errorMessage: string | undefined;
};

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-72 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function TaskExpansionPanel({
  taskId,
  transcript,
  errorMessage,
}: TaskExpansionPanelProps) {
  const data = useQuery(api.tasks.expansionData, { taskId });

  const capturedSorted =
    data?.captured
      .slice()
      .sort((a, b) => {
        const pri = (k: string) => (k === "task_structured_extract" ? 0 : 1);
        const d = pri(a.kind) - pri(b.kind);
        if (d !== 0) return d;
        return b.capturedAt - a.capturedAt;
      }) ?? [];

  return (
    <div className="space-y-5 border-t border-border/50 px-4 py-4 motion-safe:transition-opacity motion-safe:duration-200 md:px-5 md:py-4">
      <section className="space-y-2 motion-safe:transition-opacity motion-safe:duration-200">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Transcript
        </h3>
        {transcript ? (
          <div className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-border/60 bg-background px-3 py-2.5 text-[13px] leading-relaxed text-foreground">
            {transcript}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No transcript for this task.</p>
        )}
      </section>

      {errorMessage ? (
        <section className="space-y-2 motion-safe:transition-opacity motion-safe:duration-200">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-destructive">
            Task error
          </h3>
          <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {errorMessage}
          </p>
        </section>
      ) : null}

      <section className="space-y-2 motion-safe:transition-opacity motion-safe:duration-200">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Captured data
        </h3>
        {data === undefined ? (
          <div className="h-16 animate-pulse rounded-md bg-muted/40" />
        ) : capturedSorted.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/70 bg-muted/10 px-4 py-8 text-center text-sm text-muted-foreground transition-colors duration-200">
            No captured fields linked to this task.
          </div>
        ) : (
          <ul className="space-y-3">
            {capturedSorted.map((doc) => (
              <li
                key={doc._id}
                className="rounded-md border border-border/60 bg-background px-3 py-2.5 transition-[border-color,background-color] duration-200"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-foreground">{doc.kind}</span>
                  {doc.label ? (
                    <span className="text-xs text-muted-foreground">· {doc.label}</span>
                  ) : null}
                  {doc.sourceUrl ? (
                    <a
                      href={doc.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto truncate text-xs text-primary underline-offset-2 hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Source
                    </a>
                  ) : null}
                </div>
                <div className="mt-2 space-y-2">
                  <CapturedStructuredSection row={doc} />
                  <JsonBlock value={doc.payload} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2 motion-safe:transition-opacity motion-safe:duration-200">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Exceptions
        </h3>
        {data === undefined ? (
          <div className="h-16 animate-pulse rounded-md bg-muted/40" />
        ) : data.exceptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No exceptions for this task.</p>
        ) : (
          <ul className="space-y-3">
            {data.exceptions.map((ex) => (
              <li
                key={ex._id}
                className="rounded-md border border-border/60 bg-background px-3 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">{ex.title}</span>
                  <span
                    className={cn(
                      "rounded border px-1.5 py-px text-[10px] font-medium uppercase",
                      ex.severity === "critical" || ex.severity === "high"
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : ex.severity === "medium"
                          ? "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-300"
                          : "border-border bg-muted text-muted-foreground",
                    )}
                  >
                    {ex.severity}
                  </span>
                  <span className={statusBadgeClassName(ex.status)}>{ex.status}</span>
                  <span className="text-[11px] text-muted-foreground">{ex.category}</span>
                </div>
                {ex.detail ? (
                  <p className="mt-2 text-sm text-muted-foreground">{ex.detail}</p>
                ) : null}
                {ex.errorMessage ? (
                  <p className="mt-1 text-sm text-destructive">{ex.errorMessage}</p>
                ) : null}
                {ex.context ? (
                  <div className="mt-2">
                    <p className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">
                      Context
                    </p>
                    <JsonBlock value={ex.context} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/TasksPageContent.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { TasksTable } from "@/components/dashboard/TasksTable";
import { cn } from "@/lib/utils";

const controlClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

function startOfLocalDayMs(ymd: string): number | undefined {
  if (!ymd) return undefined;
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

function endOfLocalDayMs(ymd: string): number | undefined {
  if (!ymd) return undefined;
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

export function TasksPageContent() {
  const workers = useQuery(api.workers.list, {});

  const [workerId, setWorkerId] = useState<string>("");
  const [statusContains, setStatusContains] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const queryArgs = useMemo(() => {
    const args: {
      limit: number;
      workerId?: Id<"workers">;
      statusContains?: string;
      dateFrom?: number;
      dateTo?: number;
    } = { limit: 200 };

    if (workerId) {
      args.workerId = workerId as Id<"workers">;
    }
    const st = statusContains.trim();
    if (st) {
      args.statusContains = st;
    }
    const from = startOfLocalDayMs(dateFrom);
    const to = endOfLocalDayMs(dateTo);
    if (from !== undefined) {
      args.dateFrom = from;
    }
    if (to !== undefined) {
      args.dateTo = to;
    }

    return args;
  }, [workerId, statusContains, dateFrom, dateTo]);

  const hasActiveFilters = Boolean(
    workerId ||
      statusContains.trim() ||
      dateFrom ||
      dateTo,
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Tasks
        </h1>
        <p className="max-w-xl text-sm leading-snug text-muted-foreground">
          Recent task runs across all workers: type, status, timing, and cost.
        </p>
      </div>

      {workers === undefined ? (
        <div className="rounded-lg border border-border/60 bg-muted/10 p-3.5 md:p-4">
          <div className="mb-3 flex justify-between">
            <div className="h-4 w-16 animate-pulse rounded bg-muted/45" />
            <div className="h-4 w-14 animate-pulse rounded bg-muted/35" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-9 animate-pulse rounded-md border border-border/30 bg-muted/30"
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-border/60 bg-muted/10 p-3.5 md:p-4">
          <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
            <p className="text-[13px] font-medium text-foreground">Filters</p>
            <button
              type="button"
              disabled={!hasActiveFilters}
              onClick={() => {
                setWorkerId("");
                setStatusContains("");
                setDateFrom("");
                setDateTo("");
              }}
              className={cn(
                "text-[13px] font-medium text-muted-foreground underline-offset-4 transition-colors duration-200 hover:text-foreground hover:underline disabled:pointer-events-none disabled:opacity-40",
              )}
            >
              Clear all
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label
              htmlFor="task-filter-worker"
              className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Worker
            </label>
            <select
              id="task-filter-worker"
              value={workerId}
              onChange={(e) => setWorkerId(e.target.value)}
              disabled={workers === undefined}
              className={cn(controlClass, "cursor-pointer")}
            >
              <option value="">All workers</option>
              {workers?.map((w) => (
                <option key={w._id} value={w._id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="task-filter-status"
              className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              Status
            </label>
            <input
              id="task-filter-status"
              type="text"
              value={statusContains}
              onChange={(e) => setStatusContains(e.target.value)}
              placeholder="e.g. running, failed"
              className={controlClass}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="task-filter-from"
              className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              From
            </label>
            <input
              id="task-filter-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={cn(controlClass, "cursor-pointer")}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="task-filter-to"
              className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
            >
              To
            </label>
            <input
              id="task-filter-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={cn(controlClass, "cursor-pointer")}
            />
          </div>
        </div>
        <p className="mt-2.5 text-[11px] leading-snug text-muted-foreground">
          Status matches as a substring (case-insensitive). Dates use your
          local timezone; tasks are matched on start time (or created time if
          not started).
        </p>
      </div>
      )}

      <TasksTable
        queryArgs={queryArgs}
        hasActiveFilters={hasActiveFilters}
      />
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/TasksTable.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { ChevronRight } from "lucide-react";
import { api } from "@/convex/_generated/api";

import { TaskExpansionPanel } from "@/components/dashboard/TaskExpansionPanel";
import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Id } from "@/convex/_generated/dataModel";
import { isInProgressStatus, statusBadgeClassName } from "@/lib/status-badge";

function formatStartedAt(startedAt: number | undefined, createdAt: number): string {
  const ts = startedAt ?? createdAt;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

function formatDurationMs(ms: number | undefined): string {
  if (ms === undefined) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function formatCost(cost: number | undefined): string {
  if (cost === undefined) return "—";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(cost);
}

function typeBadge(taskType: "voice" | "browser") {
  if (taskType === "voice")
    return "border-primary/25 bg-primary/10 text-primary";
  return "border-border bg-muted text-muted-foreground";
}

export type TasksListQueryArgs = {
  limit: number;
  workerId?: Id<"workers">;
  statusContains?: string;
  dateFrom?: number;
  dateTo?: number;
};

type TasksTableProps = {
  queryArgs: TasksListQueryArgs;
  hasActiveFilters: boolean;
};

export function TasksTable({ queryArgs, hasActiveFilters }: TasksTableProps) {
  const rows = useQuery(api.tasks.listWithWorkers, queryArgs);
  const [expandedId, setExpandedId] = useState<Id<"tasks"> | null>(null);

  const filterKey = JSON.stringify(queryArgs);
  useEffect(() => {
    setExpandedId(null);
  }, [filterKey]);

  if (rows === undefined) {
    return <DashboardTableSkeleton rows={8} />;
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        title={hasActiveFilters ? "No matching tasks" : "No tasks yet"}
        description={
          hasActiveFilters
            ? "Nothing matches your filters. Try a wider date range, another status keyword, or a different worker."
            : "Runs from your workers will show up here. Create a worker and start phone or browser jobs to see history and transcripts."
        }
        action={
          hasActiveFilters ? undefined : (
            <Link
              href="/dashboard/workers"
              className={cn(buttonVariants(), "inline-flex")}
            >
              Go to Workers
            </Link>
          )
        }
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border/60 motion-safe:transition-shadow motion-safe:duration-200">
      <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border/60 bg-muted/30">
            <th className="w-8 px-2 py-3" aria-hidden />
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Worker
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Type
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Status
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Started
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Duration
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Cost
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const open = expandedId === row._id;
            return (
              <Fragment key={row._id}>
                <tr
                  className={cn(
                    "cursor-pointer border-b border-border/40 last:border-b-0",
                    dashRow,
                    open ? "bg-muted/25" : "hover:bg-muted/25",
                  )}
                  tabIndex={0}
                  aria-expanded={open}
                  aria-label={`${open ? "Hide" : "Show"} details for task ${row.workerName}`}
                  onClick={() =>
                    setExpandedId((id) => (id === row._id ? null : row._id))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setExpandedId((id) => (id === row._id ? null : row._id));
                    }
                  }}
                >
                  <td className="px-2 py-3 align-middle text-muted-foreground">
                    <ChevronRight
                      className={cn(
                        "size-4 shrink-0 transition-transform",
                        open && "rotate-90",
                      )}
                      strokeWidth={1.75}
                      aria-hidden
                    />
                  </td>
                  <td className="max-w-[180px] truncate px-4 py-3 font-medium text-foreground">
                    {row.workerName}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide capitalize",
                        typeBadge(row.taskType),
                      )}
                    >
                      {row.taskType}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {isInProgressStatus(row.status) ? (
                        <span
                          className="inline-flex items-center gap-1.5 text-primary"
                          title="Running now"
                        >
                          <span className="relative flex h-2 w-2 shrink-0">
                            <span
                              className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-50"
                              aria-hidden
                            />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
                          </span>
                          <span className="text-[10px] font-semibold uppercase tracking-wide">
                            Live
                          </span>
                          <span className="sr-only">Task in progress</span>
                        </span>
                      ) : null}
                      <span className={statusBadgeClassName(row.status)}>
                        {row.status}
                      </span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                    {formatStartedAt(row.startedAt, row._creationTime)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                    {formatDurationMs(row.duration)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                    {formatCost(row.cost)}
                  </td>
                </tr>
                {open ? (
                  <tr className="border-b border-border/40 bg-muted/10 last:border-b-0 motion-safe:transition-colors motion-safe:duration-200">
                    <td colSpan={7} className="p-0 align-top">
                      <TaskExpansionPanel
                        taskId={row._id}
                        transcript={row.transcript}
                        errorMessage={row.errorMessage}
                      />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/TestRunVoiceDialog.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useAction } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

const E164 = /^\+\d{10,15}$/;

function getConvexErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "Call could not be started. Check Convex env (Retell keys, caller number) and try again.";
}

type TestRunVoiceDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workerId: Id<"workers">;
  workerName: string;
};

export function TestRunVoiceDialog({
  open,
  onOpenChange,
  workerId,
  workerName,
}: TestRunVoiceDialogProps) {
  const router = useRouter();
  const formId = useId();
  const phoneId = `${formId}-phone`;

  const startOutbound = useAction(api.outboundCalls.startOutboundRetellCall);

  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setPhone("");
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = phone.trim();
    if (!trimmed) {
      setError("Enter a phone number.");
      return;
    }
    if (!E164.test(trimmed)) {
      setError("Use E.164 format with country code (e.g. +14155552671).");
      return;
    }

    setSubmitting(true);
    try {
      const result = await startOutbound({
        workerId,
        toNumber: trimmed,
      });
      toast.success("Outbound call started", {
        description: `${workerName} · task ${result.taskId.slice(0, 8)}…`,
      });
      onOpenChange(false);
      router.push(
        `/dashboard/calls/live/${encodeURIComponent(result.retellCallId)}`,
      );
    } catch (err) {
      setError(getConvexErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-background/70 backdrop-blur-[2px] transition-opacity"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-title`}
        className="relative z-10 w-full max-w-md rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={`${formId}-title`}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          Test run — {workerName}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Dial a number with this worker&apos;s Retell agent. The run appears as
          a queued voice task. Use E.164 (include + and country code).
        </p>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <label
              htmlFor={phoneId}
              className="text-sm font-medium text-foreground"
            >
              Phone number
            </label>
            <input
              id={phoneId}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+14155552671"
              className={cn(fieldClass, "h-9 font-mono text-[13px]")}
              disabled={submitting}
            />
          </div>

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              className={cn(buttonVariants({ variant: "outline" }))}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={cn(buttonVariants())}
            >
              {submitting ? "Calling…" : "Start call"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/WorkerDetailPage.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { browserAutomationTaskDescription } from "@/lib/browser-automation-task";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import { CapturedStructuredSection } from "@/components/dashboard/CapturedDataDisplay";
import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { TestRunVoiceDialog } from "@/components/dashboard/TestRunVoiceDialog";

type WorkerDetailPageProps = {
  workerId: string;
};

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "tasks", label: "Task History" },
  { id: "captured", label: "Captured Data" },
  { id: "configuration", label: "Configuration" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function WorkerDetailTabs({
  worker,
}: {
  worker: Doc<"workers">;
}) {
  const baseId = useId();
  const [tab, setTab] = useState<TabId>("overview");
  const tasks = useQuery(api.tasks.listByWorker, { workerId: worker._id });
  const captured = useQuery(api.capturedData.listByWorker, {
    workerId: worker._id,
    limit: 40,
  });

  const [brief, setBrief] = useState(
    () =>
      (typeof worker.browserUseConfig?.naturalLanguageTask === "string"
        ? worker.browserUseConfig.naturalLanguageTask
        : "") || "",
  );
  const [savingBrief, setSavingBrief] = useState(false);
  const updateBrief = useMutation(api.workers.updateBrowserTaskBrief);
  const compileBrowser = useAction(
    api.workerBrowserAgent.compileInstructionsFromDescription,
  );
  const [compiling, setCompiling] = useState(false);

  const isBrowser = worker.type.toLowerCase() === "browser";

  useEffect(() => {
    setBrief(
      (typeof worker.browserUseConfig?.naturalLanguageTask === "string"
        ? worker.browserUseConfig.naturalLanguageTask
        : "") || "",
    );
  }, [worker._id, worker.browserUseConfig?.naturalLanguageTask]);

  async function saveBrief() {
    if (!isBrowser) return;
    setSavingBrief(true);
    try {
      await updateBrief({ id: worker._id, naturalLanguageTask: brief });
      toast.success("Saved task brief");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSavingBrief(false);
    }
  }

  async function compileInstructions() {
    if (!isBrowser) return;
    setCompiling(true);
    try {
      const result = await compileBrowser({ workerId: worker._id, plainEnglish: brief });
      const preview = result.agentTaskPreview?.trim() ?? "";
      toast.success("Compiled Browser Use instructions", {
        description: preview
          ? preview.slice(0, 200) + (preview.length > 200 ? "…" : "")
          : "agentTask and steps are saved on this worker.",
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Compile failed");
    } finally {
      setCompiling(false);
    }
  }

  return (
    <div className="space-y-4 motion-safe:transition-opacity motion-safe:duration-200">
      <div
        role="tablist"
        aria-label="Worker sections"
        className="flex flex-wrap gap-1 border-b border-border/60"
      >
        {TABS.map((t) => {
          const selected = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${baseId}-${t.id}-tab`}
              aria-selected={selected}
              aria-controls={`${baseId}-${t.id}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={cn(
                "relative -mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors duration-200",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                selected
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-overview-panel`}
        aria-labelledby={`${baseId}-overview-tab`}
        hidden={tab !== "overview"}
        className="min-h-[100px]"
      >
        <div className="space-y-2.5">
          {worker.description ? (
            <div
              className={cn(
                "rounded-lg border border-border/60 bg-muted/20 px-3.5 py-2.5",
                dashSurface,
              )}
            >
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Description
              </p>
              <p className="mt-1 text-sm leading-relaxed text-foreground">
                {worker.description}
              </p>
            </div>
          ) : (
            <DashboardEmptyState
              className="py-5"
              title="No description yet"
              description="Add a short description so your team knows what this worker handles."
            />
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-tasks-panel`}
        aria-labelledby={`${baseId}-tasks-tab`}
        hidden={tab !== "tasks"}
        className="min-h-[100px]"
      >
        {tasks === undefined ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-10 animate-pulse rounded-md border border-border/40 bg-muted/30"
              />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <DashboardEmptyState
            className="py-5"
            title="No tasks yet"
            description="Runs for this worker will appear after you start a test call or browser job."
          />
        ) : (
          <ul className="space-y-2">
            {tasks.slice(0, 40).map((t) => (
              <li
                key={t._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-card px-3 py-2 text-[13px]"
              >
                <Link
                  href="/dashboard/tasks"
                  className="font-medium text-foreground hover:text-primary"
                >
                  {t.taskType} · {t.status}
                </Link>
                <span className="tabular-nums text-muted-foreground">
                  {t.startedAt
                    ? new Date(t.startedAt).toLocaleString()
                    : "Not started"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-captured-panel`}
        aria-labelledby={`${baseId}-captured-tab`}
        hidden={tab !== "captured"}
        className="min-h-[100px]"
      >
        {captured === undefined ? (
          <div className="h-24 animate-pulse rounded-lg border border-border/40 bg-muted/30" />
        ) : captured.length === 0 ? (
          <DashboardEmptyState
            className="py-5"
            title="No captured data"
            description="When tasks finish, transcripts and automation output are stored here. Claude also adds a structured summary row (task_structured_extract) when ANTHROPIC_API_KEY is set on Convex."
          />
        ) : (
          <ul className="space-y-2">
            {captured
              .slice()
              .sort((a, b) => {
                const pri = (k: string) => (k === "task_structured_extract" ? 0 : 1);
                const d = pri(a.kind) - pri(b.kind);
                if (d !== 0) return d;
                return b.capturedAt - a.capturedAt;
              })
              .map((row) => (
                <li
                  key={row._id}
                  className="rounded-lg border border-border/50 bg-muted/15 px-3 py-2 text-[13px]"
                >
                  <p className="font-medium text-foreground">
                    {row.label ?? row.kind}
                    <span className="ml-2 font-normal text-muted-foreground">
                      ({row.kind})
                    </span>
                  </p>
                  <div className="mt-2 space-y-2">
                    <CapturedStructuredSection row={row} />
                    <pre className="max-h-32 overflow-auto rounded bg-background/50 p-2 text-[11px] text-muted-foreground whitespace-pre-wrap">
                      {JSON.stringify(row.payload, null, 2)}
                    </pre>
                  </div>
                </li>
              ))}
          </ul>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-configuration-panel`}
        aria-labelledby={`${baseId}-configuration-tab`}
        hidden={tab !== "configuration"}
        className="min-h-[100px]"
      >
        {isBrowser ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">
                Plain English browser task
              </label>
              <textarea
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                rows={5}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                placeholder="Describe the sites, fields, and success criteria…"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingBrief}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                  onClick={() => void saveBrief()}
                >
                  {savingBrief ? "Saving…" : "Save brief"}
                </button>
                <button
                  type="button"
                  disabled={compiling}
                  className={cn(buttonVariants({ size: "sm" }))}
                  onClick={() => void compileInstructions()}
                >
                  {compiling ? "Compiling…" : "Compile with Claude"}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Save saves your brief. <strong>Compile with Claude</strong> turns it into Browser
                Use instructions (<code className="rounded bg-muted px-1 text-[11px]">agentTask</code>{" "}
                plus a step outline) on this worker. <strong>Test Run</strong> starts automation and
                opens the live view (per-step screenshots and model reasoning when Convex{" "}
                <code className="rounded bg-muted px-1 text-[10px]">BROWSER_LIVE_INGEST_URL</code> is
                set). You can also call{" "}
                <code className="rounded bg-muted px-1 text-[11px]">
                  browserUseAutomation.runPlainEnglishTask
                </code>{" "}
                from the backend.
              </p>
            </div>
            {(() => {
              const cfg = worker.browserUseConfig?.compiledSteps;
              const isObj = cfg !== null && cfg !== undefined && typeof cfg === "object";
              const agentTask = isObj && "agentTask" in cfg && typeof (cfg as { agentTask: unknown }).agentTask === "string"
                ? (cfg as { agentTask: string }).agentTask
                : null;
              const outputFmt =
                isObj &&
                "outputFormat" in cfg &&
                typeof (cfg as { outputFormat: unknown }).outputFormat === "string"
                  ? (cfg as { outputFormat: string }).outputFormat
                  : null;
              if (!cfg) return null;
              return (
                <div className="space-y-3">
                  {agentTask ? (
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Agent task (Browser Use)
                      </p>
                      <pre className="max-h-48 overflow-auto rounded-lg border border-border/50 bg-muted/20 p-3 text-[12px] leading-relaxed whitespace-pre-wrap">
                        {agentTask}
                      </pre>
                    </div>
                  ) : null}
                  {outputFmt ? (
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Expected output
                      </p>
                      <p className="text-sm text-foreground">{outputFmt}</p>
                    </div>
                  ) : null}
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Full compiled config (JSON)
                    </p>
                    <pre className="max-h-64 overflow-auto rounded-lg border border-border/50 bg-muted/20 p-3 text-[11px]">
                      {JSON.stringify(cfg, null, 2)}
                    </pre>
                  </div>
                </div>
              );
            })()}
          </div>
        ) : (
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              Voice workers use Retell. Agent id:{" "}
              <span className="font-mono text-foreground">
                {worker.retellAgentId ?? "—"}
              </span>
            </p>
            <p>
              Provision an agent from the worker description via Convex action{" "}
              <code className="rounded bg-muted px-1 font-mono text-xs">
                workerVoiceAgent.createAgentFromWorkerDescription
              </code>
              .
            </p>
            <pre className="max-h-48 overflow-auto rounded-lg border border-border/50 bg-muted/20 p-3 text-[11px] text-foreground">
              {JSON.stringify(worker.configuration, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

export function WorkerDetailPage({ workerId }: WorkerDetailPageProps) {
  const router = useRouter();
  const [testRunOpen, setTestRunOpen] = useState(false);
  const [browserStarting, setBrowserStarting] = useState(false);
  const runBrowserAutomation = useAction(api.browserUseAutomation.runPlainEnglishTask);

  const worker = useQuery(
    api.workers.get,
    workerId ? { id: workerId as Id<"workers"> } : "skip",
  );

  if (worker === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (worker === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/dashboard/workers"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Workers
        </Link>
        <DashboardEmptyState
          title="Worker not found"
          description="This worker may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const isVoiceWorker = worker.type.toLowerCase() === "voice";
  const isBrowserWorker = worker.type.toLowerCase() === "browser";
  const hasRetellAgent = Boolean(worker.retellAgentId?.trim());
  const resolvedWorkerId = worker._id;

  async function startBrowserTest() {
    const taskDescription = browserAutomationTaskDescription(worker);
    if (!taskDescription) {
      toast.error("Add a task brief (or compile) before running.");
      return;
    }
    setBrowserStarting(true);
    try {
      const result = await runBrowserAutomation({
        taskDescription,
        workerId: resolvedWorkerId,
      });
      if ("taskId" in result && !("success" in result)) {
        toast.success("Live run started", {
          description: "Streaming Browser Use steps on the next screen.",
        });
        router.push(`/dashboard/browser/live/${result.taskId}`);
        return;
      }
      if ("success" in result && result.success === false) {
        toast.error("Browser run finished without success", {
          description:
            result.errors[0] ??
            result.extractedData?.slice(0, 200) ??
            "Check captured data for details.",
        });
        return;
      }
      if ("success" in result) {
        const raw = result.extractedData?.trim() ?? "";
        const snippet = raw.slice(0, 280);
        toast.success("Browser automation finished", {
          description: snippet
            ? snippet + (raw.length > 280 ? "…" : "")
            : "Done.",
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Browser automation failed");
    } finally {
      setBrowserStarting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <Link
        href="/dashboard/workers"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      >
        ← Workers
      </Link>
      <header className="space-y-2 border-b border-border/60 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
            {worker.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {isVoiceWorker ? (
              <button
                type="button"
                disabled={!hasRetellAgent}
                title={
                  hasRetellAgent
                    ? "Place a test outbound call with this worker"
                    : "Create a Retell agent for this worker before running test calls."
                }
                className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                onClick={() => setTestRunOpen(true)}
              >
                Test Run
              </button>
            ) : null}
            {isBrowserWorker ? (
              <button
                type="button"
                disabled={browserStarting}
                title="Runs Browser Use on your configured runner (compiled agent task if present, otherwise saved brief). May take several minutes."
                className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                onClick={() => void startBrowserTest()}
              >
                {browserStarting ? "Running…" : "Test Run"}
              </button>
            ) : null}
            <span className={statusBadgeClassName(worker.status)}>
              {worker.status}
            </span>
          </div>
        </div>
        <p className="text-sm text-muted-foreground capitalize">{worker.type}</p>
      </header>
      <WorkerDetailTabs worker={worker} />
      {isVoiceWorker ? (
        <TestRunVoiceDialog
          open={testRunOpen}
          onOpenChange={setTestRunOpen}
          workerId={worker._id}
          workerName={worker.name}
        />
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/WorkersGrid.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { browserQuickRunTaskDescription } from "@/lib/browser-automation-task";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import {
  DashboardEmptyState,
  dashSurface,
} from "@/components/dashboard/dashboard-states";

const E164 = /^\+\d{10,15}$/;

/** When set (E.164), voice "Run Task" dials this number without opening the dialog. */
const VOICE_QUICK_PHONE =
  typeof process.env.NEXT_PUBLIC_VOICE_QUICK_RUN_PHONE === "string"
    ? process.env.NEXT_PUBLIC_VOICE_QUICK_RUN_PHONE.trim()
    : "";

type WorkersGridProps = {
  onCreateFirstWorker?: () => void;
  onVoiceQuickRun?: (workerId: Id<"workers">, workerName: string) => void;
};

export function WorkersGrid({
  onCreateFirstWorker,
  onVoiceQuickRun,
}: WorkersGridProps) {
  const router = useRouter();
  const rows = useQuery(api.workers.listWithStats);
  const runBrowserAutomation = useAction(api.browserUseAutomation.runPlainEnglishTask);
  const startOutbound = useAction(api.outboundCalls.startOutboundRetellCall);
  const [runningWorkerId, setRunningWorkerId] = useState<Id<"workers"> | null>(
    null,
  );

  if (rows === undefined) {
    return (
      <div
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        role="status"
        aria-busy="true"
        aria-label="Loading workers"
      >
        <span className="sr-only">Loading workers…</span>
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-36 animate-pulse rounded-lg border border-border/50 bg-muted/30"
          />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        title="No workers yet"
        description={
          onCreateFirstWorker
            ? "Add a worker to run phone and browser automations from the dashboard."
            : "Add a worker to run phone and browser automations. Use \"Create New Worker\" above."
        }
        action={
          onCreateFirstWorker ? (
            <button
              type="button"
              className={cn(buttonVariants(), "inline-flex")}
              onClick={onCreateFirstWorker}
            >
              Create your first worker
            </button>
          ) : undefined
        }
      />
    );
  }

  async function handleRun(worker: Doc<"workers">) {
    const workerId = worker._id;
    const t = worker.type.toLowerCase();
    const name = worker.name;
    const hasRetell = Boolean(worker.retellAgentId?.trim());

    if (t === "browser") {
      const taskDescription = browserQuickRunTaskDescription(worker);
      if (!taskDescription) {
        toast.error("Add a worker description or browser task on the detail page.");
        return;
      }
      setRunningWorkerId(workerId);
      try {
        const result = await runBrowserAutomation({
          taskDescription,
          workerId,
        });
        if ("taskId" in result && !("success" in result)) {
          toast.success("Browser run started", {
            description: "Opening live view…",
          });
          router.push(`/dashboard/browser/live/${result.taskId}`);
        }
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not start browser task",
        );
      } finally {
        setRunningWorkerId(null);
      }
      return;
    }

    if (t === "voice") {
      if (!hasRetell) {
        toast.message("Provision Retell first", {
          description:
            "Create a voice agent for this worker before running a call from the grid.",
        });
        return;
      }
      if (VOICE_QUICK_PHONE && E164.test(VOICE_QUICK_PHONE)) {
        setRunningWorkerId(workerId);
        try {
          const result = await startOutbound({
            workerId,
            toNumber: VOICE_QUICK_PHONE,
          });
          toast.success("Outbound call started", {
            description: `${name} · ${VOICE_QUICK_PHONE}`,
          });
          router.push(
            `/dashboard/calls/live/${encodeURIComponent(result.retellCallId)}`,
          );
        } catch (e) {
          toast.error(
            e instanceof Error ? e.message : "Could not start outbound call",
          );
        } finally {
          setRunningWorkerId(null);
        }
        return;
      }
      onVoiceQuickRun?.(workerId, name);
      return;
    }

    toast.message("Run Task", {
      description: `Worker type "${worker.type}" has no quick run yet. Open the worker to configure it.`,
    });
  }

  return (
    <div className="grid gap-3 motion-safe:transition-opacity motion-safe:duration-200 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map(({ worker, tasksToday, successRatePercent }) => (
        <div
          key={worker._id}
          className={cn(
            "flex flex-col rounded-lg border border-border/60 bg-card",
            dashSurface,
            "hover:border-border hover:bg-muted/15 hover:shadow-xs",
          )}
        >
          <Link
            href={`/dashboard/workers/${worker._id}`}
            className={cn(
              "group flex flex-1 flex-col px-4 py-3.5",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="min-w-0 text-[15px] font-semibold leading-snug tracking-tight text-foreground group-hover:text-primary">
                {worker.name}
              </h2>
              <span className={statusBadgeClassName(worker.status)}>
                {worker.status}
              </span>
            </div>
            <p className="mt-2 text-[13px] text-muted-foreground capitalize">
              {worker.type}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border/50 pt-3">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Tasks today
                </dt>
                <dd className="mt-0.5 tabular-nums text-lg font-semibold text-foreground">
                  {tasksToday}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Success rate
                </dt>
                <dd className="mt-0.5 tabular-nums text-lg font-semibold text-foreground">
                  {successRatePercent === null ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <span
                      className={
                        successRatePercent < 70
                          ? "text-destructive"
                          : "text-foreground"
                      }
                    >
                      {successRatePercent}%
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            <p className="mt-2.5 text-[11px] leading-snug text-muted-foreground">
              Success rate uses tasks{" "}
              <span className="font-medium text-foreground/80">completed today</span>{" "}
              (UTC).
            </p>
          </Link>
          <div className="flex justify-end border-t border-border/50 px-3 py-2.5">
            <button
              type="button"
              disabled={runningWorkerId === worker._id}
              title={
                worker.type.toLowerCase() === "voice" &&
                !VOICE_QUICK_PHONE &&
                worker.retellAgentId?.trim()
                  ? "Enter a number in the dialog (set NEXT_PUBLIC_VOICE_QUICK_RUN_PHONE to skip)"
                  : undefined
              }
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void handleRun(worker);
              }}
            >
              {runningWorkerId === worker._id ? "Starting…" : "Run Task"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/dashboard/WorkersPageShell.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useState } from "react";
import type { Id } from "@/convex/_generated/dataModel";

import { CreateWorkerDialog } from "@/components/dashboard/CreateWorkerDialog";
import { TestRunVoiceDialog } from "@/components/dashboard/TestRunVoiceDialog";
import { WorkersGrid } from "@/components/dashboard/WorkersGrid";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function WorkersPageShell() {
  const [createOpen, setCreateOpen] = useState(false);
  const [voiceRun, setVoiceRun] = useState<{
    id: Id<"workers">;
    name: string;
  } | null>(null);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
            Workers
          </h1>
          <p className="max-w-xl text-sm leading-snug text-muted-foreground">
            Monitor AI workers, today&apos;s task volume, and completion
            quality.
          </p>
        </div>
        <button
          type="button"
          className={cn(buttonVariants(), "shrink-0 self-stretch sm:self-auto")}
          onClick={() => setCreateOpen(true)}
        >
          Create New Worker
        </button>
      </div>
      <WorkersGrid
        onCreateFirstWorker={() => setCreateOpen(true)}
        onVoiceQuickRun={(id, name) => setVoiceRun({ id, name })}
      />
      <CreateWorkerDialog open={createOpen} onOpenChange={setCreateOpen} />
      {voiceRun ? (
        <TestRunVoiceDialog
          open
          onOpenChange={(open) => {
            if (!open) setVoiceRun(null);
          }}
          workerId={voiceRun.id}
          workerName={voiceRun.name}
        />
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/demo/DemoCrmJourneyStrip.tsx
````````````````````````````````````````````````````````````````````````

```
import Link from "next/link";
import { ArrowRight, Database, Headset, Share2 } from "lucide-react";

const steps = [
  {
    title: "You talk",
    body: "Answer the call. The virtual worker follows the script you configured—intake, verification, survey, or custom.",
    Icon: Headset,
  },
  {
    title: "We extract",
    body: "When the call ends, we finalize the task: transcript and tool results become structured rows in Convex, tied to your phone number.",
    Icon: Database,
  },
  {
    title: "It hits your CRM",
    body: "Open CRM or Contacts—after hang-up you’ll see a record for this number plus captures (summary fields appear once extraction finishes).",
    Icon: Share2,
  },
] as const;

export function DemoCrmJourneyStrip() {
  return (
    <div
      className="rounded-2xl border border-border/60 bg-muted/20 px-4 py-5 sm:px-6"
      aria-label="How the demo maps conversation to CRM"
    >
      <p className="text-center text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        How this demo maps to your CRM
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-start sm:gap-2">
        {steps.map(({ title, body, Icon }, i) => (
          <div key={title} className="contents sm:contents">
            <div className="flex gap-3 rounded-xl border border-border/50 bg-card/80 p-4 shadow-sm">
              <div
                className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary"
                aria-hidden
              >
                <Icon className="size-5" strokeWidth={1.6} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {body}
                </p>
              </div>
            </div>
            {i < steps.length - 1 ? (
              <div
                className="hidden shrink-0 self-center justify-center sm:flex"
                aria-hidden
              >
                <ArrowRight className="size-5 text-muted-foreground/50" />
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <p className="mt-5 text-center text-xs text-muted-foreground">
        See the same data in your{" "}
        <Link
          href="/crm"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          live CRM view
        </Link>
        .
      </p>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/demo/DemoLiveCallDashboard.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { Mic, PhoneIncoming, Radio } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";

import { CapturedStructuredSection } from "@/components/dashboard/CapturedDataDisplay";
import { DemoCrmJourneyStrip } from "@/components/demo/DemoCrmJourneyStrip";
import { buttonVariants } from "@/components/ui/button";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

/** Flatten capture payload for a CRM-style preview (shallow + one nested level). */
function crmPreviewRows(
  payload: unknown,
  maxRows = 14,
): { field: string; value: string }[] {
  if (payload === null || payload === undefined) {
    return [];
  }
  if (typeof payload !== "object" || Array.isArray(payload)) {
    return [{ field: "value", value: JSON.stringify(payload) }];
  }
  const rows: { field: string; value: string }[] = [];
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (rows.length >= maxRows) break;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        if (rows.length >= maxRows) break;
        rows.push({
          field: `${k}.${k2}`,
          value:
            v2 !== null && typeof v2 === "object"
              ? JSON.stringify(v2)
              : String(v2 ?? ""),
        });
      }
    } else {
      rows.push({
        field: k,
        value:
          v !== null && typeof v === "object"
            ? JSON.stringify(v)
            : String(v ?? ""),
      });
    }
  }
  return rows;
}

/** Prefer Claude `structuredFields` when present so CRM preview matches extraction. */
function captureCrmPreviewRows(
  row: Doc<"capturedData">,
  maxRows = 14,
): { field: string; value: string }[] {
  const sf = row.structuredFields;
  if (sf && Object.keys(sf).length > 0) {
    return Object.entries(sf)
      .slice(0, maxRows)
      .map(([field, value]) => ({ field, value }));
  }
  return crmPreviewRows(row.payload, maxRows);
}

type DemoLiveCallDashboardProps = {
  retellCallId: string;
  taskId: Id<"tasks">;
  workerLabel: string;
  visitorPhone: string;
  onRunAnother: () => void;
};

function phaseDisplayLabel(uiPhase: string): string {
  switch (uiPhase) {
    case "dialing":
      return "Dialing your number";
    case "connected":
      return "Connected";
    case "talking":
      return "Live conversation";
    case "completed":
      return "Call ended";
    default:
      return uiPhase;
  }
}

function statusToneForPhase(uiPhase: string): string {
  if (uiPhase === "completed") return "completed";
  if (uiPhase === "dialing") return "queued";
  return "in_progress";
}

export function DemoLiveCallDashboard({
  retellCallId,
  taskId,
  workerLabel,
  visitorPhone,
  onRunAnother,
}: DemoLiveCallDashboardProps) {
  const session = useQuery(api.liveVoiceCall.getByRetellCallId, {
    retellCallId,
  });
  const expansion = useQuery(api.tasks.expansionData, { taskId });
  const task = useQuery(api.tasks.get, { id: taskId });
  const contacts = useQuery(api.contacts.listForTable, {});

  const sync = useAction(api.liveVoiceCallActions.syncRetellCallForLiveView);
  const hangUp = useAction(api.liveVoiceCallActions.hangUpRetellCall);

  const endTranscriptRef = useRef<HTMLDivElement>(null);
  const [hangUpBusy, setHangUpBusy] = useState(false);

  useEffect(() => {
    if (session === undefined || session === null) return;
    if (session.uiPhase === "completed") return;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      sync({ retellCallId }).catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [session, retellCallId, sync]);

  useEffect(() => {
    endTranscriptRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [session?.transcript]);

  const captures = useMemo(() => {
    const rows = expansion?.captured ?? [];
    return [...rows].sort((a, b) => b.capturedAt - a.capturedAt);
  }, [expansion?.captured]);

  const latestCaptureId = captures[0]?._id;
  const done = session?.uiPhase === "completed";

  const crmContact = useMemo(() => {
    if (!done || !visitorPhone.trim() || !contacts?.length) {
      return null;
    }
    const normalized = visitorPhone.trim();
    return (
      contacts.find(
        (c) => c.phone?.replace(/\s+/g, "") === normalized.replace(/\s+/g, ""),
      ) ?? null
    );
  }, [contacts, done, visitorPhone]);

  async function onHangUp() {
    setHangUpBusy(true);
    try {
      await hangUp({ retellCallId });
    } finally {
      setHangUpBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <DemoCrmJourneyStrip />

      {done ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.07] px-4 py-4 text-sm dark:bg-emerald-500/[0.09]"
        >
          <p className="font-medium text-foreground">
            Call finished — your CRM is updated
          </p>
          <p className="mt-1 text-muted-foreground leading-relaxed">
            Actualizer creates or updates the contact for{" "}
            <span className="font-mono text-foreground">{visitorPhone}</span>{" "}
            when the call completes, links the call log, and attaches transcript /
            extraction rows. Refresh{" "}
            <Link
              className="font-medium text-primary underline-offset-4 hover:underline"
              href="/crm"
            >
              CRM
            </Link>{" "}
            if you don&apos;t see them immediately—structured extract may take a
            few seconds.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              className={cn(buttonVariants({ size: "sm" }))}
              href="/crm"
            >
              Open CRM
            </Link>
            {crmContact ? (
              <Link
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
                href={`/dashboard/contacts/${crmContact._id}`}
              >
                Open contact record
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-b from-card to-muted/20 shadow-lg">
        <div className="border-b border-border/50 bg-muted/30 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              {done ? (
                <span className="relative flex size-3 shrink-0 rounded-full bg-muted-foreground/50" />
              ) : (
                <span className="relative flex size-3 shrink-0">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/40 opacity-75" />
                  <span className="relative inline-flex size-3 rounded-full bg-primary" />
                </span>
              )}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">
                  Live demo dashboard
                </p>
                <h2 className="mt-0.5 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {workerLabel}
                </h2>
              </div>
              {session ? (
                <span
                  className={cn(
                    "shrink-0",
                    statusBadgeClassName(statusToneForPhase(session.uiPhase)),
                  )}
                >
                  {phaseDisplayLabel(session.uiPhase)}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {session ? (
                <span className="rounded-md border border-border/60 bg-background/80 px-2.5 py-1 text-[11px] text-muted-foreground">
                  Retell:{" "}
                  <span className="font-medium text-foreground">
                    {session.retellCallStatus}
                  </span>
                </span>
              ) : null}
              {task ? (
                <span className="rounded-md border border-border/60 bg-background/80 px-2.5 py-1 text-[11px] text-muted-foreground">
                  Task:{" "}
                  <span className="font-medium capitalize text-foreground">
                    {task.status}
                  </span>
                </span>
              ) : null}
              <button
                type="button"
                disabled={done || hangUpBusy}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                onClick={() => void onHangUp()}
              >
                {hangUpBusy ? "Hanging up…" : "Hang up"}
              </button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-background/60 px-4 py-3">
              <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <PhoneIncoming className="size-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Your line
                </p>
                <p className="font-mono text-sm font-medium text-foreground">
                  {visitorPhone || "—"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {session?.uiPhase === "dialing"
                    ? "Ringing you now—answer to hear the virtual worker."
                    : session?.uiPhase === "completed"
                      ? "Session finished. You can start another demo below."
                      : "Audio flows through Retell; transcript updates below."}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-background/60 px-4 py-3">
              <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Radio className="size-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Session
                </p>
                <p className="truncate font-mono text-xs text-foreground">
                  {retellCallId}
                </p>
                {session?.disconnectionReason ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {session.disconnectionReason}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Status syncs via webhook or short polling for local dev.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-0 lg:grid-cols-12 lg:divide-x lg:divide-border/50">
          <div className="lg:col-span-7">
            <div className="flex flex-col gap-0.5 border-b border-border/40 px-4 py-3 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mic className="size-4 text-primary" strokeWidth={1.75} />
                  <h3 className="text-sm font-semibold text-foreground">
                    How you talk to it
                  </h3>
                </div>
                {session === undefined ? (
                  <span className="text-xs text-muted-foreground">Loading…</span>
                ) : null}
              </div>
              <p className="pl-6 text-xs text-muted-foreground leading-relaxed">
                Everything the agent hears shows up here. That same conversation
                drives the CRM-ready fields on the right.
              </p>
            </div>
            <div
              className={cn(
                "max-h-[min(52vh,560px)] overflow-y-auto px-4 py-4 sm:px-6 sm:py-5",
                "bg-gradient-to-b from-background/30 to-muted/10",
              )}
            >
              {session === undefined ? (
                <div className="space-y-3 motion-safe:animate-pulse">
                  <div className="h-4 w-full max-w-md rounded bg-muted" />
                  <div className="h-4 w-full max-w-sm rounded bg-muted" />
                  <div className="h-4 w-full max-w-lg rounded bg-muted" />
                </div>
              ) : session === null ? (
                <p className="text-sm text-muted-foreground">
                  Call session is not available yet. It should appear within a few
                  seconds.
                </p>
              ) : session.transcript.trim() ? (
                <pre className="whitespace-pre-wrap font-sans text-[15px] leading-relaxed text-foreground">
                  {session.transcript}
                </pre>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {done
                    ? "No transcript text was returned for this call."
                    : "Waiting for speech—transcript lines appear here word by word."}
                </p>
              )}
              <div ref={endTranscriptRef} />
            </div>
          </div>

          <div className="border-t border-border/50 lg:col-span-5 lg:border-t-0">
            <div className="flex flex-col gap-0.5 border-b border-border/40 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2">
                <span className="relative flex size-2">
                  {!done && expansion !== undefined ? (
                    <>
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/35" />
                      <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                    </>
                  ) : (
                    <span className="relative inline-flex size-2 rounded-full bg-muted-foreground/40" />
                  )}
                </span>
                <h3 className="text-sm font-semibold text-foreground">
                  What appears in your CRM
                </h3>
              </div>
              <p className="pl-4 text-xs text-muted-foreground leading-relaxed">
                During the call you may see live tool rows; when the call ends we
                finalize and link everything to your contact in CRM. Each block is
                stored in Convex and matches what you&apos;d map to leads or custom
                objects—or POST to your API.
              </p>
            </div>
            <div className="max-h-[min(52vh,560px)] overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
              {expansion === undefined ? (
                <p className="text-sm text-muted-foreground">Loading captures…</p>
              ) : captures.length === 0 ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-dashed border-primary/25 bg-primary/[0.04] px-4 py-6 text-center">
                    <p className="text-sm font-medium text-foreground">
                      Waiting for structured extractions
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                      When the agent (or post-call extraction) writes fields, they
                      show up here in real time—the same payloads your CRM
                      integration consumes via webhook or scheduled sync.
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card px-4 py-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Example CRM row shape
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                      Your mapper might tie{" "}
                      <code className="rounded bg-muted px-1 text-[10px]">
                        kind
                      </code>{" "}
                      +{" "}
                      <code className="rounded bg-muted px-1 text-[10px]">
                        payload
                      </code>{" "}
                      to Lead fields—e.g. name, phone, follow-up date, survey
                      score.
                    </p>
                    <dl className="mt-3 grid gap-1.5 text-xs">
                      {[
                        ["payload.full_name", "Contact Name"],
                        ["payload.phone_e164", "Mobile"],
                        ["payload.callback_window", "Preferred time"],
                        ["payload.notes", "Description"],
                      ].map(([src, crm]) => (
                        <div
                          key={src}
                          className="flex justify-between gap-2 border-b border-border/30 pb-1.5 last:border-0"
                        >
                          <dt className="font-mono text-[10px] text-muted-foreground">
                            {src}
                          </dt>
                          <dd className="shrink-0 text-foreground">{crm}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
              ) : (
                <ul className="space-y-4">
                  {captures.map((c) => {
                    const crmRows = captureCrmPreviewRows(c);
                    return (
                    <li
                      key={c._id}
                      className={cn(
                        "rounded-xl border bg-card p-4 shadow-xs transition-[box-shadow,border-color] duration-300",
                        c._id === latestCaptureId && !done
                          ? "border-primary/35 ring-1 ring-primary/15"
                          : "border-border/60",
                      )}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {c.kind}
                        </p>
                        <time
                          className="tabular-nums text-[10px] text-muted-foreground"
                          dateTime={new Date(c.capturedAt).toISOString()}
                        >
                          {new Date(c.capturedAt).toLocaleTimeString(undefined, {
                            hour: "numeric",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </time>
                      </div>
                      {c.label ? (
                        <p className="mt-1 text-sm font-medium text-foreground">
                          {c.label}
                        </p>
                      ) : null}
                      <div className="mt-2 space-y-2">
                        <CapturedStructuredSection row={c} />
                        {crmRows.length > 0 ? (
                          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-200/90">
                              CRM-style preview
                            </p>
                            <table className="mt-2 w-full text-left text-[11px]">
                              <tbody>
                                {crmRows.map((row) => (
                                  <tr
                                    key={row.field}
                                    className="border-t border-border/40 first:border-0"
                                  >
                                    <th className="max-w-[45%] py-1 pr-2 font-mono font-normal text-muted-foreground">
                                      {row.field}
                                    </th>
                                    <td className="py-1 text-foreground break-all">
                                      {row.value}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : null}
                        <pre className="max-h-36 overflow-auto rounded-lg border border-border/40 bg-muted/20 p-2 text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
                          {JSON.stringify(c.payload, null, 2)}
                        </pre>
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Same stack as the product dashboard: transcript + captured rows are
          what you wire to CRM, data warehouse, or ticketing.
        </p>
        <button
          type="button"
          className={cn(buttonVariants({ variant: "outline" }))}
          onClick={onRunAnother}
        >
          Run another demo
        </button>
      </div>
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/demo/DemoMarketingPage.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  Calendar,
  CreditCard,
  Headset,
  type LucideIcon,
  PenLine,
  Shield,
  Stethoscope,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { DemoLiveCallDashboard } from "@/components/demo/DemoLiveCallDashboard";
import { buttonVariants } from "@/components/ui/button";
import {
  WORKER_TEMPLATES,
  type WorkerTemplateId,
} from "@/lib/worker-templates";
import { cn } from "@/lib/utils";

const TEMPLATE_ICONS: Record<WorkerTemplateId, LucideIcon> = {
  intake_coordinator: Stethoscope,
  scheduling_assistant: Calendar,
  insurance_verifier: Shield,
  quality_assurance_caller: Headset,
  billing_confirmer: CreditCard,
};

const E164 = /^\+\d{10,15}$/;
/** Enough detail for Claude + Retell to generate a usable agent prompt. */
const MIN_SCENARIO_LENGTH = 24;

type Step = "pick" | "phone" | "preview" | "confirm" | "live";

function previewObjectives(
  template: (typeof WORKER_TEMPLATES)[number] | undefined,
): string[] {
  if (!template) return [];
  const raw = template.starterConfiguration?.objectives;
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string" && x.length > 0);
}

export function DemoMarketingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const lastTemplateFromUrl = useRef<string | null>(null);
  const [step, setStep] = useState<Step>("pick");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [customScenario, setCustomScenario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retellCallId, setRetellCallId] = useState<string | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);

  const createWorker = useMutation(api.workers.create);
  const createDemo = useMutation(api.demoSessions.create);
  const linkDemo = useMutation(api.demoSessions.linkWorkerAndTask);
  const provisionVoice = useAction(
    api.workerVoiceAgent.createAgentFromWorkerDescription,
  );
  const startCall = useAction(api.outboundCalls.startOutboundRetellCall);
  const runBrowser = useAction(api.browserRuns.startSimulatedRun);

  const retellOutbound = useQuery(api.connectionTest.retellOutboundReady);

  const template = useMemo(
    () => WORKER_TEMPLATES.find((t) => t.id === templateId),
    [templateId],
  );

  const wizardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const raw = searchParams.get("template");
    if (!raw) {
      lastTemplateFromUrl.current = null;
      return;
    }
    const t = WORKER_TEMPLATES.find((x) => x.id === raw);
    if (!t) return;
    if (step === "live") return;
    if (lastTemplateFromUrl.current === raw) return;
    lastTemplateFromUrl.current = raw;
    setTemplateId(raw);
    setCustomScenario("");
    setError(null);
    setPhone("");
    setStep(t.type === "browser" ? "preview" : "phone");
  }, [searchParams, step]);

  useEffect(() => {
    if (step === "phone" || step === "preview" || step === "confirm") {
      wizardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [step]);

  function pickTemplate(id: string) {
    setTemplateId(id);
    setCustomScenario("");
    const t = WORKER_TEMPLATES.find((x) => x.id === id);
    setError(null);
    setPhone("");
    if (t?.type === "browser") {
      setStep("preview");
    } else {
      setStep("phone");
    }
  }

  function startCustomFlow() {
    const trimmed = customScenario.trim();
    if (!trimmed) {
      setError("Describe your scenario in plain English.");
      return;
    }
    if (trimmed.length < MIN_SCENARIO_LENGTH) {
      setError(
        `Add a bit more detail (at least ${MIN_SCENARIO_LENGTH} characters) so we can configure the caller.`,
      );
      return;
    }
    setTemplateId(null);
    setPhone("");
    setStep("phone");
    setError(null);
  }

  function goBackFromPreview() {
    if (template?.type === "browser" || !template) {
      if (!template) {
        setStep("phone");
        return;
      }
      setStep("pick");
      setTemplateId(null);
      return;
    }
    setStep("phone");
  }

  function continueFromPhone() {
    setError(null);
    if (!E164.test(phone.trim())) {
      setError("Use E.164 with country code, e.g. +14155552671.");
      return;
    }
    setStep("preview");
  }

  async function runDemo() {
    setError(null);
    const runType = template ? template.type : "voice";
    if (runType === "voice" && !E164.test(phone.trim())) {
      setError("Use E.164 with country code, e.g. +14155552671.");
      return;
    }
    if (runType === "voice" && !template) {
      const sc = customScenario.trim();
      if (sc.length < MIN_SCENARIO_LENGTH) {
        setError(
          `Custom scenario is too short (min ${MIN_SCENARIO_LENGTH} characters). Go back and add detail.`,
        );
        return;
      }
    }
    if (
      runType === "voice" &&
      retellOutbound &&
      !retellOutbound.hasCallerId
    ) {
      setError(
        "Outbound caller ID is not configured. Set RETELL_OUTBOUND_FROM_NUMBER (E.164 number from Retell) in `.env.local`, run `npm run convex:env:push`, and restart `npx convex dev`.",
      );
      return;
    }

    setBusy(true);
    try {
      const sessionId = await createDemo({
        kind: template ? "template" : "custom",
        templateId: template?.id,
        visitorPhone: runType === "voice" ? phone.trim() : undefined,
        scenarioText: template ? undefined : customScenario.trim(),
        status: "starting",
      });

      const name = template
        ? `Demo · ${template.name}`
        : "Demo · Custom scenario";
      const description = template
        ? template.description
        : customScenario.trim();
      const type = template ? template.type : "voice";

      const workerId = await createWorker({
        name,
        type,
        status: "idle",
        description,
        configuration: {
          ...(template?.starterConfiguration ?? {}),
          demo: true,
          source: template ? "template" : "custom",
          templateId: template?.id,
        },
        ...(type === "browser"
          ? {
              browserUseConfig: {
                enabled: true,
                demo: true,
                ...(template?.browserUseConfig ?? {}),
                naturalLanguageTask:
                  typeof template?.browserUseConfig?.naturalLanguageTask ===
                    "string" &&
                  template.browserUseConfig.naturalLanguageTask.trim()
                    ? template.browserUseConfig.naturalLanguageTask.trim()
                    : description,
              },
            }
          : {}),
      });

      if (type === "voice") {
        await provisionVoice({ workerId });
        const out = await startCall({
          workerId,
          toNumber: phone.trim(),
        });
        await linkDemo({
          sessionId,
          workerId,
          taskId: out.taskId,
          retellCallId: out.retellCallId,
          status: "in_progress",
        });
        setActiveTaskId(out.taskId);
        setRetellCallId(out.retellCallId);
        setStep("live");
      } else {
        const out = await runBrowser({
          workerId,
          triggerSource: "public_demo",
        });
        await linkDemo({
          sessionId,
          workerId,
          taskId: out.taskId,
          status: "in_progress",
        });
        router.push(`/demo/browser/${out.taskId}`);
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Demo could not start. Ensure Convex env has Retell + Anthropic keys for voice demos.",
      );
    } finally {
      setBusy(false);
    }
  }

  const isLiveVoiceDemo =
    step === "live" && retellCallId !== null && activeTaskId !== null;

  function resetVoiceDemo() {
    setStep("pick");
    setRetellCallId(null);
    setActiveTaskId(null);
    setPhone("");
    setTemplateId(null);
    setCustomScenario("");
    setError(null);
  }

  return (
    <div
      className={cn(
        "mx-auto max-w-7xl px-6",
        isLiveVoiceDemo ? "pb-20 pt-8" : "space-y-12 py-16",
      )}
    >
      {!isLiveVoiceDemo ? (
        <>
          <header className="space-y-4">
            <p className="text-sm font-medium uppercase tracking-widest text-primary">
              Interactive demo
            </p>
            <h1 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-5xl lg:leading-tight">
              See a Virtual Worker in Action.
            </h1>
            <p className="max-w-2xl text-pretty text-muted-foreground leading-relaxed sm:text-lg">
              You talk on the phone; the agent listens and follows your script.
              Structured fields from the conversation appear beside the
              transcript—those same rows are what you sync to your CRM (Salesforce,
              HubSpot, or your own API). Voice needs Retell + Anthropic on Convex
              and{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">
                RETELL_OUTBOUND_FROM_NUMBER
              </code>
              . Browser runs use Playwright (Browser Use) against real pages—with the
              right Convex + runner env, you get live steps and portal captures the
              same way—no phone required.
            </p>
          </header>

          {retellOutbound && !retellOutbound.hasCallerId ? (
            <div
              role="status"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
            >
              <p className="font-medium text-amber-950 dark:text-amber-100">
                Voice calls are blocked until outbound caller ID is set
              </p>
              <p className="mt-1 text-muted-foreground leading-relaxed">
                Add{" "}
                <code className="rounded bg-background/80 px-1 py-px text-xs">
                  RETELL_OUTBOUND_FROM_NUMBER=+1…
                </code>{" "}
                to{" "}
                <code className="rounded bg-background/80 px-1 py-px text-xs">
                  .env.local
                </code>
                , then run{" "}
                <code className="rounded bg-background/80 px-1 py-px text-xs">
                  npm run convex:env:push
                </code>{" "}
                so Convex receives it. Browser demos still work without this.
              </p>
            </div>
          ) : null}
        </>
      ) : (
        <div className="mb-8 max-w-2xl space-y-1">
          <p className="text-xs font-medium uppercase tracking-widest text-primary">
            Live demo
          </p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The strip above the board explains the story: your call → fields we
            extract → the payloads your CRM integration receives. Left: live
            speech as text. Right: structured captures you map to leads,
            contacts, or tickets.
          </p>
        </div>
      )}

      {isLiveVoiceDemo ? (
        <DemoLiveCallDashboard
          retellCallId={retellCallId}
          taskId={activeTaskId as Id<"tasks">}
          workerLabel={template?.name ?? "Custom scenario"}
          visitorPhone={phone}
          onRunAnother={resetVoiceDemo}
        />
      ) : null}

      {step !== "live" ? (
        <>
          {step === "phone" || step === "preview" || step === "confirm" ? (
            <section
              ref={wizardRef}
              tabIndex={-1}
              className="max-w-2xl scroll-mt-24 space-y-5 rounded-xl border border-border/60 bg-card p-6 shadow-sm outline-none ring-ring/40 focus-visible:ring-2 sm:p-8"
            >
              {template && template.type === "voice" ? (
                <div
                  className="flex flex-wrap gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                  aria-hidden
                >
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "phone"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    1 · Phone
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "preview"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    2 · What happens
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "confirm"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    3 · Confirm
                  </span>
                </div>
              ) : !template ? (
                <div
                  className="flex flex-wrap gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                  aria-hidden
                >
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "phone"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    1 · Phone
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "preview"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    2 · Your scenario
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "confirm"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    3 · Confirm
                  </span>
                </div>
              ) : template?.type === "browser" ? (
                <div
                  className="flex flex-wrap gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                  aria-hidden
                >
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "preview"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    1 · What happens
                  </span>
                  <span className="text-border">→</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5",
                      step === "confirm"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted",
                    )}
                  >
                    2 · Confirm
                  </span>
                </div>
              ) : null}

              {step === "phone" ? (
                <>
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">
                      {template ? template.name : "Custom scenario"}
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                      Enter the number where you&apos;d like to receive the demo
                      call. We&apos;ll show you what the worker does before
                      placing it.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="demo-phone"
                      className="text-sm font-medium text-foreground"
                    >
                      Your phone number
                    </label>
                    <input
                      id="demo-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="flex h-11 w-full rounded-md border border-input bg-background px-3 font-mono text-sm"
                      placeholder="+14155552671"
                    />
                    <p className="text-xs text-muted-foreground">
                      Use E.164 format with country code (e.g. +1 for US).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "flex-1 sm:flex-none",
                      )}
                      onClick={() => {
                        setStep("pick");
                        setTemplateId(null);
                        setPhone("");
                        setError(null);
                      }}
                    >
                      {template ? "Cancel" : "Back to demos"}
                    </button>
                    <button
                      type="button"
                      className={cn(buttonVariants(), "min-w-[140px] flex-1")}
                      onClick={() => continueFromPhone()}
                      disabled={!phone.trim()}
                    >
                      Continue
                    </button>
                  </div>
                </>
              ) : null}

              {step === "preview" ? (
                <>
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">
                      What this worker will do
                    </h2>
                    <p className="mt-1 text-sm font-medium text-foreground">
                      {template ? template.name : "Your custom scenario"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/50 bg-muted/20 px-4 py-3 text-sm leading-relaxed text-foreground">
                    {template ? (
                      <p className="whitespace-pre-wrap">{template.description}</p>
                    ) : (
                      <p className="whitespace-pre-wrap">{customScenario.trim()}</p>
                    )}
                  </div>
                  {previewObjectives(template).length > 0 ? (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Focus areas
                      </p>
                      <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-muted-foreground">
                        {previewObjectives(template).map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {template?.type === "browser" &&
                  template.demoWalkthroughBullets &&
                  template.demoWalkthroughBullets.length > 0 ? (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        What this Playwright run does
                      </p>
                      <ul className="mt-2 list-inside list-disc space-y-1.5 text-sm text-foreground leading-relaxed">
                        {template.demoWalkthroughBullets.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {template?.type !== "browser" && phone.trim() ? (
                    <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
                      <p className="font-medium text-foreground">Calling</p>
                      <p className="mt-0.5 font-mono text-foreground">{phone.trim()}</p>
                    </div>
                  ) : null}
                  {template?.type === "browser" ? (
                    <p className="text-sm text-muted-foreground">
                      Next you&apos;ll confirm to start a{" "}
                      <span className="font-medium text-foreground">
                        real browser automation
                      </span>{" "}
                      run: Playwright drives the session (Browser Use), live steps and
                      screenshots stream here—same CRM / webhook capture pattern as
                      voice.
                    </p>
                  ) : (
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-4 py-3 text-sm leading-relaxed">
                      <p className="font-medium text-foreground">
                        After the call connects
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        You&apos;ll get a two-column board: your words as transcript,
                        and structured captures beside it. Those capture payloads are
                        what sync to Salesforce, HubSpot, or your API—no retyping from
                        the recording.
                      </p>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "flex-1 sm:flex-none",
                      )}
                      onClick={() => void goBackFromPreview()}
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      className={cn(buttonVariants(), "min-w-[160px] flex-1")}
                      onClick={() => setStep("confirm")}
                    >
                      Review &amp; confirm
                    </button>
                  </div>
                </>
              ) : null}

              {step === "confirm" ? (
                <>
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">
                      Ready to go?
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                      {template?.type === "browser"
                        ? "We&apos;ll create a temporary browser worker and start a live Playwright run—you&apos;ll watch the real automation on the next screen."
                        : "We&apos;ll place a test call to your number using a fresh demo worker."}
                    </p>
                  </div>
                  <div className="space-y-2 rounded-lg border border-border/60 bg-muted/15 px-4 py-3 text-sm">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Worker</span>
                      <span className="text-right font-medium text-foreground">
                        {template ? template.name : "Custom scenario"}
                      </span>
                    </div>
                    {template?.type !== "browser" ? (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Your number</span>
                        <span className="font-mono text-foreground">
                          {phone.trim()}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {template?.type === "browser"
                      ? "Start the live Playwright automation?"
                      : "Place the test call now?"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "flex-1 sm:flex-none",
                      )}
                      onClick={() => setStep("preview")}
                      disabled={busy}
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      className={cn(buttonVariants(), "min-w-[160px] flex-1")}
                      onClick={() => void runDemo()}
                      disabled={
                        busy ||
                        (template?.type !== "browser" &&
                          retellOutbound !== undefined &&
                          !retellOutbound.hasCallerId)
                      }
                    >
                      {busy
                        ? "Starting…"
                        : template?.type === "browser"
                          ? "Start browser run"
                          : "Place test call"}
                    </button>
                  </div>
                </>
              ) : null}
            </section>
          ) : null}

          {step === "pick" ? (
            <>
              <section
                aria-labelledby="custom-demo-heading"
                className="relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/[0.08] via-card to-card p-6 shadow-sm sm:p-8"
              >
                <div
                  className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-primary/10 blur-2xl"
                  aria-hidden
                />
                <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
                  <div className="flex min-w-0 flex-1 gap-4">
                    <div
                      className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary"
                      aria-hidden
                    >
                      <PenLine className="size-6" strokeWidth={1.6} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                        Custom demo
                      </p>
                      <h2
                        id="custom-demo-heading"
                        className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
                      >
                        Your scenario, your phone
                      </h2>
                      <p className="mt-2 max-w-xl text-sm text-muted-foreground leading-relaxed">
                        Type what you want the agent to do in plain English. We
                        create a temporary voice worker, provision Retell, and call
                        you—then show the transcript and structured fields beside it,
                        the same data shape you&apos;d push to your CRM.
                      </p>
                    </div>
                  </div>
                  <div className="w-full min-w-0 flex-1 lg:max-w-md">
                    <label
                      htmlFor="custom-demo-scenario"
                      className="sr-only"
                    >
                      Describe your custom demo scenario
                    </label>
                    <textarea
                      id="custom-demo-scenario"
                      value={customScenario}
                      onChange={(e) => setCustomScenario(e.target.value)}
                      rows={5}
                      className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm shadow-sm"
                      placeholder="Example: You’re an intake coordinator for a dental clinic. Call me, greet briefly, ask for my full name and date of birth, confirm I’m a new patient, then thank me and end politely."
                    />
                    <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                      {MIN_SCENARIO_LENGTH}+ characters so the AI can build a solid
                      caller script. During the live view, the right panel is
                      CRM-ready captures—not a separate export step.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      className={cn(buttonVariants(), "mt-4 w-full sm:w-auto")}
                      onClick={startCustomFlow}
                    >
                      Continue — custom voice demo
                    </button>
                  </div>
                </div>
              </section>

              <section
                aria-labelledby="preset-templates-heading"
                className="space-y-6"
              >
                <div>
                  <h2
                    id="preset-templates-heading"
                    className="text-2xl font-semibold tracking-tight text-foreground"
                  >
                    Or choose a preset
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm text-muted-foreground leading-relaxed">
                    Five ready-made roles. Voice: we call you, then show transcript +
                    CRM-ready captures from the same run. Browser: Playwright executes
                    a real task (Browser Use); live steps and structured captures match
                    what you&apos;d wire from voice extracts.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                  {WORKER_TEMPLATES.map((t) => {
                    const Icon = TEMPLATE_ICONS[t.id];
                    return (
                      <div
                        key={t.id}
                        className="group flex flex-col rounded-2xl border border-border/60 bg-card p-5 shadow-xs transition-[border-color,box-shadow] duration-200 hover:border-primary/30 hover:shadow-md"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary transition-colors group-hover:bg-primary/[0.14]"
                            aria-hidden
                          >
                            <Icon className="size-5" strokeWidth={1.6} />
                          </div>
                          <span className="rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {t.type === "voice" ? "Voice" : "Browser"}
                          </span>
                        </div>
                        <h3 className="mt-4 text-base font-semibold leading-snug text-foreground">
                          {t.name}
                        </h3>
                        <p className="mt-2 line-clamp-4 flex-1 text-sm leading-relaxed text-muted-foreground">
                          {t.description}
                        </p>
                        <button
                          type="button"
                          disabled={busy}
                          className={cn(buttonVariants(), "mt-5 w-full")}
                          onClick={() => pickTemplate(t.id)}
                        >
                          Try this Demo
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          ) : null}
        </>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/public/ConditionalPublicChatbot.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { usePathname } from "next/navigation";
import { PublicChatbot } from "@/components/public/PublicChatbot";

export function ConditionalPublicChatbot() {
  const pathname = usePathname();
  if (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/admin")
  ) {
    return null;
  }
  return <PublicChatbot />;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/public/ContactUsForm.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PLANS = {
  starter: "Starter — 1 worker",
  growth: "Growth — up to 5 workers",
  custom: "Custom — unlimited + integrations",
} as const;

type PlanKey = keyof typeof PLANS;

function normalizePlan(raw: string | null): PlanKey | null {
  if (raw === "starter" || raw === "growth" || raw === "custom") return raw;
  return null;
}

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function ContactUsForm() {
  const searchParams = useSearchParams();
  const planFromUrl = useMemo(
    () => normalizePlan(searchParams.get("plan")),
    [searchParams],
  );

  const [plan, setPlan] = useState<PlanKey | "">(planFromUrl ?? "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const saveLead = useMutation(api.leads.create);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const tier = plan || planFromUrl;
    if (!tier) {
      setError("Choose the plan you’re interested in.");
      return;
    }
    const nameTrim = name.trim();
    const emailTrim = email.trim();
    if (!nameTrim) {
      setError("Please enter your name.");
      return;
    }
    if (!emailTrim || !emailTrim.includes("@")) {
      setError("Please enter a valid email.");
      return;
    }

    const notesParts = [
      message.trim(),
      `Interested in: ${PLANS[tier]}`,
    ].filter(Boolean);

    setBusy(true);
    try {
      await saveLead({
        email: emailTrim,
        name: nameTrim,
        company: company.trim() || undefined,
        notes: notesParts.join("\n\n") || undefined,
        source: "contact",
        intent: `get_started:${tier}`,
      });
      setDone(true);
      setName("");
      setEmail("");
      setCompany("");
      setMessage("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-border/60 bg-card p-6 shadow-sm sm:p-8">
        <h2 className="text-lg font-semibold text-foreground">Message sent</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Thanks for reaching out. We&apos;ll reply by email—auth and self-serve
          billing are on the way, so our team will confirm next steps for now.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link className={cn(buttonVariants())} href="/pricing">
            Back to pricing
          </Link>
          <Link className={cn(buttonVariants({ variant: "outline" }))} href="/">
            Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-5">
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="contact-plan" className="text-sm font-medium text-foreground">
          Plan
        </label>
        <select
          id="contact-plan"
          required
          value={plan || planFromUrl || ""}
          onChange={(e) =>
            setPlan(normalizePlan(e.target.value) ?? "")
          }
          className={cn(fieldClass, "h-10")}
        >
          <option value="" disabled>
            Select a plan
          </option>
          {(Object.keys(PLANS) as PlanKey[]).map((key) => (
            <option key={key} value={key}>
              {PLANS[key]}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          Pre-filled when you use <strong className="font-medium">Get started</strong>{" "}
          from pricing.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="contact-name" className="text-sm font-medium text-foreground">
          Full name <span className="text-destructive">*</span>
        </label>
        <input
          id="contact-name"
          name="name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={fieldClass}
          placeholder="Jane Doe"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="contact-email" className="text-sm font-medium text-foreground">
          Work email <span className="text-destructive">*</span>
        </label>
        <input
          id="contact-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={fieldClass}
          placeholder="you@company.com"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="contact-company"
          className="text-sm font-medium text-foreground"
        >
          Company <span className="text-muted-foreground">(optional)</span>
        </label>
        <input
          id="contact-company"
          name="company"
          autoComplete="organization"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          className={fieldClass}
          placeholder="Acme Health"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="contact-message"
          className="text-sm font-medium text-foreground"
        >
          How can we help? <span className="text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id="contact-message"
          name="message"
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className={cn(fieldClass, "min-h-[100px] resize-y")}
          placeholder="Rough volume, timelines, integrations, or questions…"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={busy}
          className={cn(buttonVariants({ size: "lg" }))}
        >
          {busy ? "Sending…" : "Submit"}
        </button>
        <Link
          className={cn(buttonVariants({ variant: "ghost", size: "lg" }))}
          href="/pricing"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/public/marketing-primitives.tsx
````````````````````````````````````````````````````````````````````````

```
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function MarketingEyebrow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "inline-flex w-fit items-center rounded-full border border-primary/18 bg-primary/[0.06] px-3 py-1",
        "text-[11px] font-semibold uppercase tracking-[0.16em] text-primary",
        "dark:border-primary/28 dark:bg-primary/[0.11]",
        className,
      )}
    >
      {children}
    </p>
  );
}

export function MarketingSectionHeader({
  eyebrow,
  title,
  description,
  titleId,
  heading: H = "h2",
  align = "left",
  titleClassName,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  titleId?: string;
  heading?: "h1" | "h2";
  align?: "left" | "center";
  titleClassName?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "max-w-2xl space-y-4",
        align === "center" && "mx-auto text-center",
        className,
      )}
    >
      {eyebrow ? (
        <MarketingEyebrow className={align === "center" ? "mx-auto" : undefined}>
          {eyebrow}
        </MarketingEyebrow>
      ) : null}
      <H
        id={titleId}
        className={cn(
          "text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl",
          titleClassName,
        )}
      >
        {title}
      </H>
      {description ? (
        <div className="text-pretty leading-relaxed text-muted-foreground sm:text-lg [&_strong]:font-medium [&_strong]:text-foreground">
          {description}
        </div>
      ) : null}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/public/PublicChatbot.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { MessageCircle, Send, X } from "lucide-react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

/** Turn bare https URLs in assistant replies into clickable links. */
function linkifyContent(text: string): ReactNode {
  const re = /(https?:\/\/[^\s<>"'`;]+)/gi;
  const parts = text.split(re);
  return parts.map((part, idx) => {
    if (/^https?:\/\//i.test(part)) {
      const href = part.replace(/[),.;!?]+$/, "");
      const trailing = part.slice(href.length);
      return (
        <Fragment key={`${idx}-${href}`}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary underline underline-offset-2"
          >
            {href}
          </a>
          {trailing}
        </Fragment>
      );
    }
    return part;
  });
}

/** Heuristic: visitor wants to reach a human (opens lead form automatically). */
function wantsHumanContact(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (
    /\b(don'?t|do not|no thanks|not interested|without)\b.*\b(human|sales|person|call)\b/i.test(
      t,
    )
  ) {
    return false;
  }
  return /\b(real person|human(?:\s+being)?|talk to (?:a )?(?:human|someone|person)|live (?:agent|rep|person)|sales(?:\s+team)?|account exec|schedule (?:a )?call|book (?:a )?call|speak (?:to|with) (?:a )?(?:human|rep|someone)|get in touch|contact (?:your |a )?team|callback from|call me back)\b/i.test(
    t,
  );
}

export function PublicChatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "Hi — I’m the Actualizer assistant. I’ll ask three quick things so I can point you to the right demo or plan: your business, the task you want automated, and what systems you use today. First: what kind of business or industry are you in?",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadName, setLeadName] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadNotes, setLeadNotes] = useState("");
  const [leadError, setLeadError] = useState<string | null>(null);
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const saveLead = useMutation(api.leads.create);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    const next: Msg[] = [...messages, { role: "user", content: text }];
    if (wantsHumanContact(text)) {
      setLeadOpen(true);
      setLeadError(null);
    }
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Chat failed");
      }
      setMessages((m) => [
        ...m,
        { role: "assistant", content: data.reply ?? "—" },
      ]);
    } catch (e) {
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content:
            e instanceof Error
              ? e.message
              : "Something went wrong. Try again shortly.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function submitLead(e: React.FormEvent) {
    e.preventDefault();
    setLeadError(null);
    const name = leadName.trim();
    const email = leadEmail.trim();
    if (!name) {
      setLeadError("Please enter your name.");
      return;
    }
    if (!email) {
      setLeadError("Please enter your email.");
      return;
    }
    const visitorNotes = leadNotes.trim();
    const transcriptBlock =
      messages.length > 0
        ? [
            "--- Recent chat (for follow-up context) ---",
            ...messages.slice(-14).map((m) => `${m.role}: ${m.content}`),
          ].join("\n")
        : "";
    const notes =
      [visitorNotes, transcriptBlock].filter(Boolean).join("\n\n") || undefined;

    setLeadSubmitting(true);
    try {
      await saveLead({
        email,
        name,
        notes,
        source: "chatbot",
        intent: "talk_to_human",
      });
      setLeadOpen(false);
      setLeadName("");
      setLeadEmail("");
      setLeadNotes("");
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content:
            "Thanks — we saved your name and email. A teammate will follow up soon.",
        },
      ]);
    } catch (err) {
      setLeadError(
        err instanceof Error ? err.message : "Could not save. Try again.",
      );
    } finally {
      setLeadSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Open chat"
        onClick={() => setOpen(true)}
        className={cn(
          "fixed right-5 bottom-5 z-[60] flex size-12 items-center justify-center rounded-full shadow-lg",
          "bg-primary text-primary-foreground",
          "hover:opacity-95 active:scale-[0.98]",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        )}
      >
        <MessageCircle className="size-6" strokeWidth={1.75} />
      </button>

      {open ? (
        <div className="fixed right-5 bottom-20 z-[60] flex w-[min(100vw-2rem,22rem)] flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-2xl">
          <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
            <span className="text-sm font-semibold text-foreground">
              Actualizer
            </span>
            <button
              type="button"
              aria-label="Close chat"
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => setOpen(false)}
            >
              <X className="size-4" />
            </button>
          </div>
          <div
            className="max-h-[min(55vh,360px)] space-y-2 overflow-y-auto px-3 py-3 text-sm"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.map((m, i) => (
              <div
                key={i}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 leading-relaxed",
                  m.role === "user"
                    ? "ml-6 bg-primary/15 text-foreground"
                    : "mr-4 bg-muted/50 text-muted-foreground",
                )}
              >
                {m.role === "assistant" ? linkifyContent(m.content) : m.content}
              </div>
            ))}
            {busy ? (
              <div className="mr-4 flex items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
                <span
                  className="inline-flex size-1.5 animate-pulse rounded-full bg-primary"
                  aria-hidden
                />
                Thinking…
              </div>
            ) : null}
          </div>
          <div className="border-t border-border/60 p-2">
            {!leadOpen ? (
              <button
                type="button"
                className="mb-2 w-full text-left text-xs font-medium text-primary hover:underline"
                onClick={() => {
                  setLeadOpen(true);
                  setLeadError(null);
                }}
              >
                Talk to a real person — name &amp; email
              </button>
            ) : (
              <form onSubmit={submitLead} className="mb-2 space-y-1.5">
                <p className="text-[11px] leading-snug text-muted-foreground">
                  We&apos;ll save this to our leads list so someone on the team
                  can reach you.
                </p>
                {leadError ? (
                  <p className="text-[11px] text-destructive">{leadError}</p>
                ) : null}
                <input
                  value={leadName}
                  onChange={(e) => setLeadName(e.target.value)}
                  placeholder="Full name *"
                  required
                  autoComplete="name"
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                />
                <input
                  required
                  type="email"
                  value={leadEmail}
                  onChange={(e) => setLeadEmail(e.target.value)}
                  placeholder="Email *"
                  autoComplete="email"
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                />
                <textarea
                  value={leadNotes}
                  onChange={(e) => setLeadNotes(e.target.value)}
                  placeholder="Optional: what should we know?"
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-background px-2 py-1 text-xs"
                />
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "sm" }),
                      "h-7 text-xs",
                    )}
                    disabled={leadSubmitting}
                    onClick={() => {
                      setLeadOpen(false);
                      setLeadError(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={leadSubmitting}
                    className={cn(buttonVariants({ size: "sm" }), "h-7 text-xs")}
                  >
                    {leadSubmitting ? "Saving…" : "Send"}
                  </button>
                </div>
              </form>
            )}
            <div className="flex gap-1.5">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder="Message…"
                className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm"
              />
              <button
                type="button"
                disabled={busy}
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "size-9 shrink-0 p-0",
                )}
                onClick={() => void send()}
              >
                <Send className="size-4" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/public/SiteChrome.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const navLinkBase =
  "rounded-md px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors duration-150";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/90 shadow-[0_1px_0_0_rgb(0_0_0/0.03)] backdrop-blur-xl dark:border-border/45 dark:bg-background/85 dark:shadow-[0_1px_0_0_rgb(255_255_255/0.06)]">
      <div className="mx-auto flex min-h-14 max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-3 sm:min-h-[3.25rem] sm:py-2.5">
        <Link
          href="/"
          className="rounded-md px-1 py-0.5 text-sm font-semibold tracking-tight text-foreground transition-colors duration-150 hover:text-primary"
        >
          Actualizer
        </Link>
        <nav
          aria-label="Main"
          className="flex flex-wrap items-center gap-x-1 gap-y-1.5 text-sm sm:gap-x-1.5"
        >
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/"
          >
            Home
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/demo"
          >
            Demo
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/crm"
          >
            CRM
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/how-it-works"
          >
            How It Works
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/pricing"
          >
            Pricing
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/settings"
          >
            Settings
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/contact"
          >
            Contact
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/docs"
          >
            API
          </Link>
          <span
            className="mx-1 hidden h-5 w-px shrink-0 bg-border/80 sm:block"
            aria-hidden
          />
          <ThemeToggle className="sm:ml-0.5" />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const link =
    "rounded-sm text-muted-foreground underline-offset-4 transition-colors duration-150 hover:text-foreground hover:underline";
  return (
    <footer className="border-t border-border bg-muted/[0.35] dark:bg-muted/[0.06]">
      <div className="mx-auto max-w-5xl px-6 py-14 sm:py-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-12">
          <div className="lg:pr-4">
            <p className="text-sm font-semibold tracking-tight text-foreground">
              Actualizer
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Virtual workers for phone and browser—with transcripts, captured data,
              and integrations your team can trust.
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Product
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link className={link} href="/crm">
                  CRM
                </Link>
              </li>
              <li>
                <Link className={link} href="/demo">
                  Demo
                </Link>
              </li>
              <li>
                <Link className={link} href="/how-it-works">
                  How it works
                </Link>
              </li>
              <li>
                <Link className={link} href="/pricing">
                  Pricing
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Developers
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link className={link} href="/docs">
                  API reference
                </Link>
              </li>
              <li>
                <Link className={link} href="/settings">
                  Webhooks
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Company
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link className={link} href="/contact">
                  Contact
                </Link>
              </li>
              <li>
                <Link className={link} href="/">
                  Home
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <p className="mt-12 border-t border-border/60 pt-8 text-center text-sm text-muted-foreground dark:border-border/40">
          © {new Date().getFullYear()} Actualizer
        </p>
      </div>
    </footer>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/theme-provider.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/** Must match `app/layout.tsx` boot script and ThemeToggle expectations. */
export const THEME_STORAGE_KEY = "actualizer-theme";

export type ThemeSetting = "light" | "dark" | "system";

export type ThemeContextValue = {
  theme: ThemeSetting;
  setTheme: (theme: ThemeSetting) => void;
  /** Resolved light/dark (after applying system preference). */
  resolvedTheme: "light" | "dark";
  /** False until mounted — avoid SSR/client mismatch in dependents. */
  mounted: boolean;
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function systemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolveResolved(theme: ThemeSetting): "light" | "dark" {
  if (theme === "system") {
    return systemPrefersDark() ? "dark" : "light";
  }
  return theme;
}

function applyDom(theme: ThemeSetting): void {
  document.documentElement.classList.toggle(
    "dark",
    resolveResolved(theme) === "dark",
  );
}

function readStoredTheme(): ThemeSetting {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") {
      return raw;
    }
  } catch {
    /* ignore */
  }
  return "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeSetting>("dark");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const stored = readStoredTheme();
    setThemeState(stored);
    applyDom(stored);
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) {
      return;
    }
    applyDom(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme, mounted]);

  useEffect(() => {
    if (!mounted || theme !== "system") {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyDom("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mounted, theme]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_STORAGE_KEY || e.newValue == null) {
        return;
      }
      const v = e.newValue;
      if (v === "light" || v === "dark" || v === "system") {
        setThemeState(v);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setTheme = useCallback((t: ThemeSetting) => {
    setThemeState(t);
  }, []);

  const resolvedTheme: "light" | "dark" = mounted
    ? resolveResolved(theme)
    : "dark";

  const value = useMemo(
    (): ThemeContextValue => ({
      theme,
      setTheme,
      resolvedTheme,
      mounted,
    }),
    [theme, setTheme, resolvedTheme, mounted],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/theme-toggle.tsx
````````````````````````````````````````````````````````````````````````

```
"use client";

import { Moon, Monitor, Sun } from "lucide-react";

import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

const modes = [
  { id: "light" as const, icon: Sun, label: "Light theme" },
  { id: "dark" as const, icon: Moon, label: "Dark theme" },
  { id: "system" as const, icon: Monitor, label: "Match system" },
];

export function ThemeToggle({
  className,
  layout = "horizontal",
}: {
  className?: string;
  layout?: "horizontal" | "vertical";
}) {
  const { theme, setTheme, mounted } = useTheme();

  if (!mounted) {
    return (
      <div
        className={cn(
          "rounded-lg border border-border/50 bg-muted/40",
          layout === "vertical"
            ? "flex h-[104px] w-9 flex-col gap-1 p-1"
            : "h-9 w-[104px]",
          className,
        )}
        aria-hidden
      />
    );
  }

  return (
    <div
      role="group"
      aria-label="Color theme"
      className={cn(
        "flex rounded-lg border border-border/60 bg-muted/35 p-0.5 shadow-[inset_0_1px_0_0_oklch(1_0_0/6%)] dark:bg-muted/25 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/5%)]",
        layout === "vertical" ? "w-full flex-col gap-0.5" : "flex-row",
        className,
      )}
    >
      {modes.map(({ id, icon: Icon, label }) => {
        const active = theme === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setTheme(id)}
            className={cn(
              "flex items-center justify-center rounded-md transition-[color,background-color,box-shadow] duration-150",
              layout === "vertical"
                ? "w-full flex-none py-2.5"
                : "size-8 flex-none",
              active
                ? "bg-background text-foreground shadow-sm ring-1 ring-border/60 dark:ring-border/40"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
            )}
            aria-pressed={active}
            aria-label={label}
          >
            <Icon className="size-4" strokeWidth={1.75} />
          </button>
        );
      })}
    </div>
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: components/ui/button.tsx
````````````````````````````````````````````````````````````````````````

```
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-out outline-none select-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/45 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-sm shadow-primary/10 [a]:hover:bg-primary/88 hover:shadow-md hover:shadow-primary/15 dark:shadow-primary/20 dark:hover:shadow-primary/25",
        outline:
          "border-border bg-background shadow-xs hover:bg-muted hover:text-foreground hover:shadow-sm aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 min-h-10 gap-2 px-5 text-[0.9375rem] has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/browserLive.ts
````````````````````````````````````````````````````````````````````````

```
import { query } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";

export type BrowserLiveSessionView = Doc<"browserLiveSessions"> & {
  displayScreenshotUrl: string | null;
};

export const getByTaskId = query({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }): Promise<BrowserLiveSessionView | null> => {
    const row = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .unique();
    if (!row) {
      return null;
    }
    let displayScreenshotUrl: string | null = row.screenshotUrl ?? null;
    if (row.screenshotStorageId) {
      const url = await ctx.storage.getUrl(row.screenshotStorageId);
      if (url) {
        displayScreenshotUrl = url;
      }
    }
    return { ...row, displayScreenshotUrl };
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/browserRuns.ts
````````````````````````````````````````````````````````````````````````

```
import { action, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  buildSimulatedStepsFromWorker,
  enrichLegacyCompiledSteps,
} from "./demoBrowserFlows";
import { browserQuickRunTaskDescription } from "./browserTaskDescription";

/** @internal Seed a browser task in queued state. */
export const createQueuedBrowserTask = internalMutation({
  args: {
    workerId: v.id("workers"),
    triggerSource: v.string(),
  },
  handler: async (ctx, { workerId, triggerSource }) => {
    return await ctx.db.insert("tasks", {
      workerId,
      taskType: "browser",
      status: "queued",
      triggerSource,
    });
  },
});

/** @internal Create / replace live session row for UI streaming. */
export const createBrowserLiveSession = internalMutation({
  args: { taskId: v.id("tasks"), workerId: v.id("workers") },
  handler: async (ctx, { taskId, workerId }) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        phase: "loading",
        log: "",
        updatedAt: now,
      });
      return existing._id;
    }
    return await ctx.db.insert("browserLiveSessions", {
      taskId,
      workerId,
      phase: "loading",
      log: "",
      updatedAt: now,
      createdAt: now,
    });
  },
});

/** @internal Patch streaming fields while the run progresses. */
export const patchBrowserLiveSession = internalMutation({
  args: {
    taskId: v.id("tasks"),
    phase: v.string(),
    currentUrl: v.optional(v.string()),
    currentTitle: v.optional(v.string()),
    screenshotUrl: v.optional(v.string()),
    actionLine: v.optional(v.string()),
    appendLog: v.optional(v.string()),
    stepNumber: v.optional(v.number()),
    agentThinking: v.optional(v.string()),
    agentEvalPreviousGoal: v.optional(v.string()),
    agentMemory: v.optional(v.string()),
    agentNextGoal: v.optional(v.string()),
    interactionSummary: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .unique();
    if (!row) {
      return;
    }
    const now = Date.now();
    const log =
      args.appendLog !== undefined
        ? `${row.log}${args.appendLog}`.slice(-12000)
        : row.log;
    await ctx.db.patch(row._id, {
      phase: args.phase,
      currentUrl: args.currentUrl ?? row.currentUrl,
      currentTitle: args.currentTitle ?? row.currentTitle,
      screenshotUrl: args.screenshotUrl ?? row.screenshotUrl,
      actionLine: args.actionLine ?? row.actionLine,
      log,
      updatedAt: now,
      stepNumber: args.stepNumber ?? row.stepNumber,
      agentThinking: args.agentThinking ?? row.agentThinking,
      agentEvalPreviousGoal:
        args.agentEvalPreviousGoal ?? row.agentEvalPreviousGoal,
      agentMemory: args.agentMemory ?? row.agentMemory,
      agentNextGoal: args.agentNextGoal ?? row.agentNextGoal,
      interactionSummary: args.interactionSummary ?? row.interactionSummary,
    });
  },
});

/** @internal Ingest one Browser Use step (HTTP from runner). Screenshot blob must be stored in an action/http handler first (`ctx.storage.store`). */
export const ingestBrowserLiveStep = internalMutation({
  args: {
    taskId: v.id("tasks"),
    stepNumber: v.number(),
    phase: v.string(),
    currentUrl: v.optional(v.string()),
    currentTitle: v.optional(v.string()),
    agentThinking: v.optional(v.string()),
    agentEvalPreviousGoal: v.optional(v.string()),
    agentMemory: v.optional(v.string()),
    agentNextGoal: v.optional(v.string()),
    interactionSummary: v.optional(v.string()),
    actionLine: v.optional(v.string()),
    /** Set when the HTTP action uploaded a new screenshot via `ctx.storage.store`. */
    newScreenshotStorageId: v.optional(v.id("_storage")),
    appendLog: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .unique();
    if (!row) {
      return;
    }

    let screenshotStorageId = row.screenshotStorageId;
    if (args.newScreenshotStorageId !== undefined) {
      if (screenshotStorageId) {
        await ctx.storage.delete(screenshotStorageId);
      }
      screenshotStorageId = args.newScreenshotStorageId;
    }

    const now = Date.now();
    const log =
      args.appendLog !== undefined
        ? `${row.log}${args.appendLog}`.slice(-12000)
        : row.log;

    await ctx.db.patch(row._id, {
      phase: args.phase,
      stepNumber: args.stepNumber,
      currentUrl: args.currentUrl ?? row.currentUrl,
      currentTitle: args.currentTitle ?? row.currentTitle,
      screenshotStorageId,
      agentThinking: args.agentThinking ?? row.agentThinking,
      agentEvalPreviousGoal: args.agentEvalPreviousGoal ?? row.agentEvalPreviousGoal,
      agentMemory: args.agentMemory ?? row.agentMemory,
      agentNextGoal: args.agentNextGoal ?? row.agentNextGoal,
      interactionSummary: args.interactionSummary ?? row.interactionSummary,
      actionLine: args.actionLine ?? row.actionLine,
      log,
      updatedAt: now,
    });
  },
});

/** @internal Mark browser task running / terminal state + optional captured rows + webhook. */
export const finalizeBrowserTask = internalMutation({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    success: v.boolean(),
    runLog: v.string(),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, { taskId, workerId, success, runLog, errorMessage }) => {
    const now = Date.now();
    const task = await ctx.db.get(taskId);
    if (!task) {
      return;
    }
    const started = task.startedAt ?? now;
    await ctx.db.patch(taskId, {
      status: success ? "completed" : "failed",
      completedAt: now,
      duration: now - started,
      transcript: runLog.slice(0, 8000),
      errorMessage: success ? undefined : errorMessage,
    });

    await ctx.db.patch(workerId, { lastRun: now });

    const live = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .unique();
    if (live) {
      await ctx.db.patch(live._id, {
        phase: success ? "completed" : "failed",
        actionLine: success ? "Run finished" : "Run failed",
        log: runLog.slice(-12000),
        updatedAt: now,
      });
    }

    if (success) {
      const worker = await ctx.db.get(workerId);
      const cfg =
        worker?.configuration && typeof worker.configuration === "object"
          ? (worker.configuration as Record<string, unknown>)
          : {};
      const templateId =
        typeof cfg.templateId === "string" ? cfg.templateId : undefined;
      const isDemo = cfg.demo === true;

      const captured = await ctx.db
        .query("capturedData")
        .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
        .collect();
      const hasKind = (kind: string) => captured.some((c) => c.kind === kind);

      if (!hasKind("browser_run_summary")) {
        await ctx.db.insert("capturedData", {
          workerId,
          taskId,
          kind: "browser_run_summary",
          label: "Automation log snapshot",
          payload: {
            logPreview: runLog.slice(0, 2500),
            lineCount: runLog.split("\n").length,
          },
          capturedAt: now,
        });
      }

      if (isDemo && templateId === "scheduling_assistant") {
        if (!hasKind("appointment_confirmation")) {
          await ctx.db.insert("capturedData", {
            workerId,
            taskId,
            kind: "appointment_confirmation",
            label: "EHR booking — finalized",
            payload: {
              confirmationId: "CC-7Q8M-992",
              startIso: "2026-05-01T20:20:00.000Z",
              endIso: "2026-05-01T21:00:00.000Z",
              location: "River East — Cardiology Suite 3",
              providerName: "Dr. Anika Patel",
              visitType: "New patient — specialty follow-up",
              copayNotes: "$40 specialist — at check-in",
              deepLinkExpiresInMin: 15,
            },
            capturedAt: now,
          });
        }
        if (!hasKind("scheduling_slot_analysis")) {
          await ctx.db.insert("capturedData", {
            workerId,
            taskId,
            kind: "scheduling_slot_analysis",
            label: "Slot ranking (demo)",
            payload: {
              selectedSlotId: "SLOT-44F9A",
              score: 0.92,
              alternatives: [
                { slotId: "SLOT-51B2", startIso: "2026-04-30T13:10:00.000Z" },
                { slotId: "SLOT-60C1", startIso: "2026-05-02T16:40:00.000Z" },
              ],
              constraintsNote:
                "Filtered: in-person cardiology, 14d window, avoid anesthesia hold conflict.",
            },
            capturedAt: now,
          });
        }
      } else if (isDemo && worker?.type === "browser") {
        if (!hasKind("ops_run_handoff")) {
          await ctx.db.insert("capturedData", {
            workerId,
            taskId,
            kind: "ops_run_handoff",
            label: "Ops queue handoff (demo)",
            payload: {
              taskId: "TASK-7781",
              summary:
                "Vendor callback auth failure — rotate signing key per runbook 4.2; replay evt_19aac.",
              auditHash: "sim_demo_7f3a91",
              safeMode: true,
            },
            capturedAt: now,
          });
        }
      }
    } else {
      let newExceptionId: Id<"exceptions"> | null = null;
      const ex = await ctx.db
        .query("exceptions")
        .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
        .first();
      if (!ex) {
        newExceptionId = await ctx.db.insert("exceptions", {
          workerId,
          taskId,
          severity: "medium",
          category: "automation_failure",
          status: "open",
          title: "Browser task failed",
          errorMessage: errorMessage ?? "Unknown error",
          createdAt: now,
        });
      }
      if (newExceptionId) {
        await ctx.scheduler.runAfter(
          0,
          internal.integrationWebhooks.deliverExceptionEvent,
          { exceptionId: newExceptionId },
        );
      }
    }

    await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
      taskId,
    });
    await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
      taskId,
    });
  },
});

export const markBrowserTaskInProgress = internalMutation({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const now = Date.now();
    const task = await ctx.db.get(taskId);
    await ctx.db.patch(taskId, {
      status: "in_progress",
      startedAt: task?.startedAt ?? now,
    });
  },
});

type LegacyCompiledStep = {
  url: string;
  title: string;
  actionLine: string;
  screenshotSeed: string;
};

function stepsFromConfig(
  compiled: unknown,
): LegacyCompiledStep[] | null {
  if (!compiled || typeof compiled !== "object") {
    return null;
  }
  const c = compiled as Record<string, unknown>;
  const raw = c.steps;
  if (Array.isArray(raw) && raw.length > 0) {
    const out: LegacyCompiledStep[] = [];
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i];
      if (!s || typeof s !== "object") {
        continue;
      }
      const o = s as Record<string, unknown>;
      out.push({
        url: typeof o.url === "string" ? o.url : "https://example.com",
        title: typeof o.title === "string" ? o.title : "Page",
        actionLine:
          typeof o.action === "string"
            ? o.action
            : typeof o.actionLine === "string"
              ? o.actionLine
              : `Step ${i + 1}`,
        screenshotSeed:
          typeof o.screenshotSeed === "string" ? o.screenshotSeed : `s${i}`,
      });
    }
    return out.length ? out : null;
  }
  if (typeof c.agentTask === "string" && c.agentTask.trim()) {
    return [
      {
        url: "https://example.com",
        title: "Browser Use task",
        actionLine: c.agentTask.trim().slice(0, 220),
        screenshotSeed: "browser-use-task",
      },
    ];
  }
  return null;
}

/**
 * Starts a browser demo or API-triggered run.
 *
 * When **`BROWSER_USE_RUNNER_URL`** and **`BROWSER_USE_RUNNER_SECRET`** are set on the Convex
 * deployment, enqueues the same **Browser Use** job as the dashboard (`runBrowserUseJob`): real
 * Playwright + runner, optional live step ingest via **`BROWSER_LIVE_INGEST_URL`**.
 *
 * Otherwise falls back to the scripted simulation (`browser_simulation` trigger) so the UI still works locally.
 */
export const startSimulatedRun = action({
  args: {
    workerId: v.id("workers"),
    triggerSource: v.optional(v.string()),
  },
  handler: async (ctx, { workerId, triggerSource }) => {
    const worker = await ctx.runQuery(api.workers.get, { id: workerId });
    if (!worker) {
      throw new Error("Worker not found.");
    }
    if (worker.type.toLowerCase() !== "browser") {
      throw new Error("This action is for browser-type workers only.");
    }

    const runnerUrl = process.env.BROWSER_USE_RUNNER_URL?.trim();
    const runnerSecret = process.env.BROWSER_USE_RUNNER_SECRET?.trim();
    if (runnerUrl && runnerSecret) {
      const taskDescription = browserQuickRunTaskDescription(worker);
      if (!taskDescription.trim()) {
        throw new Error(
          "No browser task text: set naturalLanguageTask or worker description before running.",
        );
      }
      const liveTrigger =
        triggerSource?.trim() && triggerSource !== "browser_simulation"
          ? triggerSource.trim()
          : "browser_use_automation";
      const taskId: Id<"tasks"> = await ctx.runMutation(
        internal.tasks.insertBrowserRunTask,
        {
          workerId,
          triggerSource: liveTrigger,
        },
      );
      await ctx.runMutation(internal.browserRuns.createBrowserLiveSession, {
        taskId,
        workerId,
      });
      await ctx.scheduler.runAfter(
        0,
        internal.browserUseAutomation.runBrowserUseJob,
        {
          taskId,
          workerId,
          taskDescription,
          maxSteps: 25,
          headless: true,
        },
      );
      return { taskId, runnerMode: "live" as const };
    }

    const taskId: Id<"tasks"> = await ctx.runMutation(
      internal.browserRuns.createQueuedBrowserTask,
      {
        workerId,
        triggerSource: triggerSource ?? "browser_simulation",
      },
    );

    await ctx.runMutation(internal.browserRuns.createBrowserLiveSession, {
      taskId,
      workerId,
    });

    await ctx.runMutation(internal.browserRuns.markBrowserTaskInProgress, {
      taskId,
    });

    const compiled = worker.browserUseConfig?.compiledSteps;
    const legacy = stepsFromConfig(compiled);
    const steps =
      legacy && legacy.length > 0
        ? enrichLegacyCompiledSteps(legacy)
        : buildSimulatedStepsFromWorker({
            name: worker.name,
            configuration:
              worker.configuration && typeof worker.configuration === "object"
                ? (worker.configuration as Record<string, unknown>)
                : {},
          });

    let log = `[${new Date().toISOString()}] Started browser run for ${worker.name}\n`;
    await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
      taskId,
      phase: "booting",
      stepNumber: 0,
      actionLine: "Spawning isolated browser context (simulation)",
      agentThinking:
        "Allocating read-only demo profile and attaching policy hints from the worker template.",
      agentEvalPreviousGoal: "N/A (run start)",
      agentMemory: `Worker: ${worker.name}`,
      agentNextGoal:
        "Run scripted navigation loop; stream state to Convex after each beat.",
      interactionSummary: JSON.stringify(
        { mode: "simulation", steps: steps.length },
        null,
        2,
      ),
      appendLog: log,
    });

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      await new Promise((r) => setTimeout(r, step.delayMs));
      const shot = `https://picsum.photos/seed/${encodeURIComponent(step.screenshotSeed)}/880/520`;
      log += `[${new Date().toISOString()}] ${step.actionLine}\n`;
      await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
        taskId,
        phase: step.phase,
        stepNumber: i + 1,
        currentUrl: step.url,
        currentTitle: step.title,
        screenshotUrl: shot,
        actionLine: step.actionLine,
        agentThinking: step.agentThinking,
        agentEvalPreviousGoal: step.agentEvalPreviousGoal,
        agentMemory: step.agentMemory,
        agentNextGoal: step.agentNextGoal,
        interactionSummary: step.interactionSummary,
        appendLog: `[${new Date().toISOString()}] ${step.actionLine}\n`,
      });
    }

    await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
      taskId,
      phase: "wrapping_up",
      stepNumber: steps.length + 1,
      actionLine: "Flushing telemetry and closing browser lease",
      agentThinking:
        "No further DOM actions. Verifying screenshot buffers delivered and preparing structured captures.",
      agentEvalPreviousGoal: `Completed ${steps.length} simulation beats.`,
      agentMemory: "Lease TTL: expired gracefully.",
      agentNextGoal: "Signal task completion to dashboard subscribers.",
      interactionSummary: '{"tool":"finalize","ok":true}',
      appendLog: `[${new Date().toISOString()}] Simulation complete.\n`,
    });

    await ctx.runMutation(internal.browserRuns.finalizeBrowserTask, {
      taskId,
      workerId,
      success: true,
      runLog: log,
    });

    return { taskId, runnerMode: "simulation" as const };
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/browserTaskDescription.ts
````````````````````````````````````````````````````````````````````````

```
import type { Doc } from "./_generated/dataModel";

/** Task string for Browser Use: compiled `agentTask` when present, else saved plain-English brief. */
export function browserAutomationTaskDescription(
  worker: Doc<"workers"> | null | undefined,
): string {
  if (!worker) return "";
  const cfg = worker.browserUseConfig;
  const compiled = cfg?.compiledSteps;
  if (compiled && typeof compiled === "object" && compiled !== null) {
    const at = (compiled as { agentTask?: unknown }).agentTask;
    if (typeof at === "string" && at.trim()) {
      return at.trim();
    }
  }
  const brief = cfg?.naturalLanguageTask;
  if (typeof brief === "string" && brief.trim()) {
    return brief.trim();
  }
  return "";
}

/**
 * For on-demand runs: use saved browser config, else a short smoke task from worker description.
 * Matches `lib/browser-automation-task.ts` for Convex actions (no `@/` import).
 */
export function browserQuickRunTaskDescription(
  worker: Doc<"workers"> | null | undefined,
): string {
  const saved = browserAutomationTaskDescription(worker);
  if (saved) return saved;
  const desc = worker?.description?.trim();
  if (desc) {
    return [
      "Smoke test: open a public page relevant to the worker's purpose, confirm it loads, return the page title and URL as JSON {\"title\",\"url\"}.",
      "",
      `Worker purpose: ${desc.slice(0, 1500)}`,
    ].join("\n");
  }
  return "";
}
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/browserUseAutomation.ts
````````````````````````````````````````````````````````````````````````

```
"use node";

import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set in the Convex deployment environment.`);
  }
  return value;
}

export type BrowserUseScreenshot = {
  step: number;
  url: string;
  imageBase64: string | null;
};

export type BrowserUseRunResult = {
  success: boolean | null;
  extractedData: string | null;
  screenshots: BrowserUseScreenshot[];
  errors: string[];
  stepCount: number;
  taskId?: Id<"tasks">;
};

/** Returned when `workerId` is set: run continues in the background; open live view with `taskId`. */
export type BrowserUseStartedAsync = { taskId: Id<"tasks"> };

export type RunPlainEnglishTaskResult =
  | BrowserUseStartedAsync
  | BrowserUseRunResult;

type RunnerPayload = {
  success?: boolean | null;
  extractedData?: string | null;
  screenshots?: BrowserUseScreenshot[];
  errors?: string[];
  stepCount?: number;
  error?: string;
};

type LiveIngestPayload = {
  ingestUrl: string;
  secret: string;
  taskId: Id<"tasks">;
};

async function callRunner(body: {
  taskDescription: string;
  maxSteps: number;
  headless: boolean;
  live?: LiveIngestPayload;
}): Promise<Omit<BrowserUseRunResult, "taskId">> {
  const url = requireEnv("BROWSER_USE_RUNNER_URL");
  const secret = requireEnv("BROWSER_USE_RUNNER_SECRET");
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Runner-Secret": secret,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: RunnerPayload;
  try {
    json = JSON.parse(text) as RunnerPayload;
  } catch {
    throw new Error(
      `Browser Use runner returned non-JSON (HTTP ${res.status}): ${text.slice(0, 500)}`,
    );
  }
  if (!res.ok) {
    throw new Error(
      json.error ??
        `Browser Use runner HTTP ${res.status}: ${text.slice(0, 500)}`,
    );
  }
  if (json.error) {
    throw new Error(json.error);
  }
  return {
    success: json.success ?? null,
    extractedData: json.extractedData ?? null,
    screenshots: json.screenshots ?? [],
    errors: json.errors ?? [],
    stepCount: json.stepCount ?? (json.screenshots?.length ?? 0),
  };
}

export const runBrowserUseJob = internalAction({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    taskDescription: v.string(),
    maxSteps: v.number(),
    headless: v.boolean(),
  },
  handler: async (ctx, args): Promise<void> => {
    const liveIngestUrl = process.env.BROWSER_LIVE_INGEST_URL?.trim();
    const liveSecret = process.env.BROWSER_USE_RUNNER_SECRET?.trim();
    const live: LiveIngestPayload | undefined =
      liveIngestUrl && liveSecret
        ? {
            ingestUrl: liveIngestUrl,
            secret: liveSecret,
            taskId: args.taskId,
          }
        : undefined;

    await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
      taskId: args.taskId,
      phase: "running",
      actionLine: "Connecting to Browser Use runner…",
      appendLog: `[${new Date().toISOString()}] Started automation\n`,
    });

    try {
      const core = await callRunner({
        taskDescription: args.taskDescription,
        maxSteps: args.maxSteps,
        headless: args.headless,
        live,
      });

      const failed = core.success === false;
      await ctx.runMutation(internal.tasks.finishBrowserRunTask, {
        taskId: args.taskId,
        status: failed ? "failed" : "completed",
        transcript: core.extractedData ?? undefined,
        errorMessage: failed
          ? (core.errors[0] ?? "Browser task unsuccessful")
          : undefined,
      });
      await ctx.runMutation(internal.capturedData.insertBrowserUseCapture, {
        workerId: args.workerId,
        taskId: args.taskId,
        label: "Browser Use extraction",
        payload: {
          success: core.success,
          extractedData: core.extractedData,
          stepCount: core.stepCount,
          screenshotCount: core.screenshots.length,
          errors: core.errors,
        },
      });
      await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
        taskId: args.taskId,
        phase: failed ? "failed" : "completed",
        actionLine: failed
          ? (core.errors[0] ?? "Run unsuccessful")
          : "Run finished",
        appendLog: failed
          ? `\n[${new Date().toISOString()}] Failed: ${core.errors[0] ?? "unknown"}\n`
          : `\n[${new Date().toISOString()}] Completed\n`,
      });
      await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
        taskId: args.taskId,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await ctx.runMutation(internal.tasks.finishBrowserRunTask, {
        taskId: args.taskId,
        status: "failed",
        errorMessage: msg,
      });
      await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
        taskId: args.taskId,
        phase: "failed",
        actionLine: msg.slice(0, 240),
        appendLog: `\n[${new Date().toISOString()}] Error: ${msg}\n`,
      });
      await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
        taskId: args.taskId,
      });
    }
  },
});

/**
 * Runs Browser Use (open-source TypeScript port + Playwright) **via your self-hosted runner**.
 *
 * With **`workerId`**: creates a task + live session, returns `{ taskId }` immediately, and runs the
 * job in the background (subscribe on `/dashboard/browser/live/[taskId]`). Step screenshots and
 * agent reasoning stream when **`BROWSER_LIVE_INGEST_URL`** points at your Convex HTTP route
 * `…/browser-live-step` (same secret as **`BROWSER_USE_RUNNER_SECRET`**).
 *
 * Without **`workerId`**: waits for the runner and returns the full result (no live row).
 */
export const runPlainEnglishTask = action({
  args: {
    taskDescription: v.string(),
    maxSteps: v.optional(v.number()),
    headless: v.optional(v.boolean()),
    workerId: v.optional(v.id("workers")),
  },
  handler: async (ctx, args): Promise<RunPlainEnglishTaskResult> => {
    const trimmed = args.taskDescription.trim();
    if (!trimmed) {
      throw new Error("taskDescription is empty.");
    }

    const maxSteps = Math.min(Math.max(args.maxSteps ?? 25, 1), 80);
    const headless = args.headless ?? true;

    if (args.workerId) {
      const browserTaskId = await ctx.runMutation(
        internal.tasks.insertBrowserRunTask,
        {
          workerId: args.workerId,
          triggerSource: "browser_use_automation",
        },
      );
      await ctx.runMutation(internal.browserRuns.createBrowserLiveSession, {
        taskId: browserTaskId,
        workerId: args.workerId,
      });
      await ctx.scheduler.runAfter(0, internal.browserUseAutomation.runBrowserUseJob, {
        taskId: browserTaskId,
        workerId: args.workerId,
        taskDescription: trimmed,
        maxSteps,
        headless,
      });
      return { taskId: browserTaskId };
    }

    return await callRunner({
      taskDescription: trimmed,
      maxSteps,
      headless,
    });
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/callLogs.ts
````````````````````````````````````````````````````````````````````````

```
import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

/** @internal Row when an outbound dial is accepted by Retell (`call_status` typically `registered`). */
export const createOutboundInitiated = internalMutation({
  args: {
    workerId: v.id("workers"),
    taskId: v.id("tasks"),
    fromNumber: v.string(),
    toNumber: v.string(),
    retellCallId: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("callLogs", {
      workerId: args.workerId,
      taskId: args.taskId,
      direction: "outbound",
      fromNumber: args.fromNumber,
      toNumber: args.toNumber,
      disposition: "registered",
      retellCallId: args.retellCallId,
      createdAt: Date.now(),
    });
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/capturedData.ts
````````````````````````````````````````````````````````````````````````

```
import { internalMutation, query } from "./_generated/server";
import { v } from "convex/values";

const jsonObject = v.record(v.string(), v.any());

export const listByWorker = query({
  args: {
    workerId: v.id("workers"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { workerId, limit }) => {
    const take = Math.min(limit ?? 80, 300);
    return await ctx.db
      .query("capturedData")
      .withIndex("by_workerId_capturedAt", (q) => q.eq("workerId", workerId))
      .order("desc")
      .take(take);
  },
});

/** @internal Persist Browser Use result (metadata only; large screenshots stay in action output). */
export const insertBrowserUseCapture = internalMutation({
  args: {
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    payload: jsonObject,
    label: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("capturedData", {
      workerId: args.workerId,
      taskId: args.taskId,
      kind: "browser_use_run",
      label: args.label,
      payload: args.payload,
      capturedAt: Date.now(),
    });
  },
});

/** @internal Merge Claude-extracted fields for a finished task (idempotent per task). */
export const upsertStructuredTaskExtract = internalMutation({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    structuredFields: v.record(v.string(), v.string()),
    extractionSummary: v.string(),
    payload: jsonObject,
  },
  handler: async (ctx, args) => {
    const log = await ctx.db
      .query("callLogs")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .first();
    const contactId = log?.contactId;

    const rows = await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .collect();
    const existing = rows.find((r) => r.kind === "task_structured_extract");
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        workerId: args.workerId,
        structuredFields: args.structuredFields,
        extractionSummary: args.extractionSummary,
        payload: args.payload,
        capturedAt: now,
        label: "Structured extract",
        ...(contactId && !existing.contactId ? { contactId } : {}),
      });
      return existing._id;
    }
    return await ctx.db.insert("capturedData", {
      workerId: args.workerId,
      taskId: args.taskId,
      contactId,
      kind: "task_structured_extract",
      label: "Structured extract",
      structuredFields: args.structuredFields,
      extractionSummary: args.extractionSummary,
      payload: args.payload,
      capturedAt: now,
    });
  },
});

export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 100, 400);
    return await ctx.db.query("capturedData").order("desc").take(take);
  },
});

/** Captured rows for one task (newest first). */
export const listByTaskId = query({
  args: {
    taskId: v.id("tasks"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { taskId, limit }) => {
    const take = Math.min(limit ?? 200, 500);
    return await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .order("desc")
      .take(take);
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/connectionTest.ts
````````````````````````````````````````````````````````````````````````

```
import { query } from "./_generated/server";

/**
 * Lightweight query to verify the Convex deployment is reachable from the app.
 */
export const ping = query({
  args: {},
  handler: async () => {
    return {
      ok: true as const,
      message: "Convex is connected",
    };
  },
});

/** Used by the marketing demo to gate outbound dials (boolean only; never exposes the number). */
export const retellOutboundReady = query({
  args: {},
  handler: async () => ({
    hasCallerId: Boolean(process.env.RETELL_OUTBOUND_FROM_NUMBER?.trim()),
  }),
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/contacts.ts
````````````````````````````````````````````````````````````````````````

```
import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

type Acc = { count: number; lastAt: number };

function bump(acc: Map<string, Acc>, contactId: Id<"contacts">, ts: number) {
  const key = contactId as string;
  const cur = acc.get(key) ?? { count: 0, lastAt: 0 };
  cur.count += 1;
  if (ts > cur.lastAt) cur.lastAt = ts;
  acc.set(key, cur);
}

/**
 * Contacts with interaction stats from `callLogs` and `capturedData` (same contactId).
 * Sorted by most recently touched, then name.
 */
export const listForTable = query({
  args: {},
  handler: async (ctx) => {
    const acc = new Map<string, Acc>();

    const callLogs = await ctx.db.query("callLogs").collect();
    for (const c of callLogs) {
      if (!c.contactId) continue;
      const ts = c.endedAt ?? c.startedAt ?? c.createdAt;
      bump(acc, c.contactId, ts);
    }

    const captured = await ctx.db.query("capturedData").collect();
    for (const row of captured) {
      if (!row.contactId) continue;
      bump(acc, row.contactId, row.capturedAt);
    }

    const contacts = await ctx.db.query("contacts").collect();

    const rows = contacts.map((c) => {
      const stats = acc.get(c._id as string);
      const tag = c.tags?.find((t) => t.trim().length > 0);
      const source =
        (tag && tag.trim()) || (c.leadStage && c.leadStage.trim()) || null;

      return {
        _id: c._id,
        displayName: c.displayName,
        phone: c.phone?.trim() || null,
        email: c.email?.trim() || null,
        lastContactedAt: stats && stats.count > 0 ? stats.lastAt : null,
        totalInteractions: stats?.count ?? 0,
        source,
      };
    });

    rows.sort((a, b) => {
      if (a.lastContactedAt == null && b.lastContactedAt == null) {
        return a.displayName.localeCompare(b.displayName, undefined, {
          sensitivity: "base",
        });
      }
      if (a.lastContactedAt == null) return 1;
      if (b.lastContactedAt == null) return -1;
      return b.lastContactedAt - a.lastContactedAt;
    });

    return rows;
  },
});

export const detail = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) {
      return null;
    }

    const calls = await ctx.db
      .query("callLogs")
      .withIndex("by_contactId_startedAt", (q) => q.eq("contactId", contactId))
      .collect();

    const capturedRows = await ctx.db
      .query("capturedData")
      .withIndex("by_contactId_capturedAt", (q) =>
        q.eq("contactId", contactId),
      )
      .collect();

    const workerIds = new Set<Id<"workers">>();
    for (const c of calls) {
      if (c.workerId) workerIds.add(c.workerId);
    }
    for (const r of capturedRows) {
      if (r.workerId) workerIds.add(r.workerId);
    }

    const workerNames = new Map<Id<"workers">, string>();
    for (const wid of workerIds) {
      const w = await ctx.db.get(wid);
      workerNames.set(wid, w?.name ?? "Unknown worker");
    }

    const workerLabel = (id: Id<"workers"> | undefined) =>
      id ? (workerNames.get(id) ?? "Unknown worker") : null;

    type CallEntry = {
      interaction: "call";
      at: number;
      id: Id<"callLogs">;
      direction: "inbound" | "outbound";
      fromNumber: string;
      toNumber: string;
      startedAt: number | undefined;
      endedAt: number | undefined;
      durationMs: number | undefined;
      disposition: string;
      summary: string | undefined;
      recordingUrl: string | undefined;
      retellCallId: string | undefined;
      workerId: Id<"workers"> | undefined;
      workerName: string | null;
      taskId: Id<"tasks"> | undefined;
    };

    type CapturedEntry = {
      interaction: "captured";
      at: number;
      id: Id<"capturedData">;
      kind: string;
      label: string | undefined;
      sourceUrl: string | undefined;
      payload: Record<string, unknown>;
      workerId: Id<"workers"> | undefined;
      workerName: string | null;
      taskId: Id<"tasks"> | undefined;
    };

    const timeline: (CallEntry | CapturedEntry)[] = [];

    for (const log of calls) {
      const at = log.endedAt ?? log.startedAt ?? log.createdAt;
      timeline.push({
        interaction: "call",
        at,
        id: log._id,
        direction: log.direction,
        fromNumber: log.fromNumber,
        toNumber: log.toNumber,
        startedAt: log.startedAt,
        endedAt: log.endedAt,
        durationMs: log.durationMs,
        disposition: log.disposition,
        summary: log.summary,
        recordingUrl: log.recordingUrl,
        retellCallId: log.retellCallId,
        workerId: log.workerId,
        workerName: workerLabel(log.workerId ?? undefined),
        taskId: log.taskId,
      });
    }

    for (const row of capturedRows) {
      timeline.push({
        interaction: "captured",
        at: row.capturedAt,
        id: row._id,
        kind: row.kind,
        label: row.label,
        sourceUrl: row.sourceUrl,
        payload: row.payload as Record<string, unknown>,
        workerId: row.workerId,
        workerName: workerLabel(row.workerId ?? undefined),
        taskId: row.taskId,
      });
    }

    timeline.sort((a, b) => b.at - a.at);

    return {
      contact: {
        _id: contact._id,
        displayName: contact.displayName,
        phone: contact.phone?.trim() || null,
        email: contact.email?.trim() || null,
        jobTitle: contact.jobTitle?.trim() || null,
        leadStage: contact.leadStage?.trim() || null,
        tags: contact.tags ?? [],
        notes: contact.notes?.trim() || null,
      },
      timeline,
    };
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/customers.ts
````````````````````````````````````````````````````````````````````````

```
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

function isOpenExceptionStatus(status: string): boolean {
  const s = status.toLowerCase().trim();
  return s === "open" || s === "acknowledged";
}

type CustomerTableRow = {
  _id: Id<"customers">;
  name: string;
  domain: string | null;
  industry: string | null;
  status: string;
  planTier: string | null;
  contactCount: number;
  callCount: number;
  capturedCount: number;
  openExceptions: number;
  lastActivityAt: number | null;
  createdAt: number;
};

/**
 * Customers with rolled-up CRM-style stats for the list view.
 * Stats come from contacts, callLogs, capturedData, and exceptions grouped by customerId.
 */
export const listForTable = query({
  args: {},
  handler: async (ctx): Promise<CustomerTableRow[]> => {
    const customers = await ctx.db.query("customers").collect();

    const contactCounts = new Map<string, number>();
    const contactLast = new Map<string, number>();
    const contacts = await ctx.db.query("contacts").collect();
    for (const c of contacts) {
      if (!c.customerId) continue;
      const k = c.customerId as string;
      contactCounts.set(k, (contactCounts.get(k) ?? 0) + 1);
      const ts = Math.max(c.updatedAt, c.createdAt);
      const prev = contactLast.get(k) ?? 0;
      if (ts > prev) contactLast.set(k, ts);
    }

    const callCounts = new Map<string, number>();
    const callLast = new Map<string, number>();
    const calls = await ctx.db.query("callLogs").collect();
    for (const cl of calls) {
      if (!cl.customerId) continue;
      const k = cl.customerId as string;
      callCounts.set(k, (callCounts.get(k) ?? 0) + 1);
      const ts = cl.endedAt ?? cl.startedAt ?? cl.createdAt;
      const prev = callLast.get(k) ?? 0;
      if (ts > prev) callLast.set(k, ts);
    }

    const capturedCounts = new Map<string, number>();
    const capturedLast = new Map<string, number>();
    const capturedRows = await ctx.db.query("capturedData").collect();
    for (const row of capturedRows) {
      if (!row.customerId) continue;
      const k = row.customerId as string;
      capturedCounts.set(k, (capturedCounts.get(k) ?? 0) + 1);
      const prev = capturedLast.get(k) ?? 0;
      if (row.capturedAt > prev) capturedLast.set(k, row.capturedAt);
    }

    const openExceptions = new Map<string, number>();
    const exceptionLast = new Map<string, number>();
    const exceptions = await ctx.db.query("exceptions").collect();
    for (const ex of exceptions) {
      if (!ex.customerId) continue;
      const k = ex.customerId as string;
      if (isOpenExceptionStatus(ex.status)) {
        openExceptions.set(k, (openExceptions.get(k) ?? 0) + 1);
      }
      const prev = exceptionLast.get(k) ?? 0;
      if (ex.createdAt > prev) exceptionLast.set(k, ex.createdAt);
    }

    const rows: CustomerTableRow[] = customers.map((cust) => {
      const idKey = cust._id as string;
      const activityTs = Math.max(
        contactLast.get(idKey) ?? 0,
        callLast.get(idKey) ?? 0,
        capturedLast.get(idKey) ?? 0,
        exceptionLast.get(idKey) ?? 0,
      );

      return {
        _id: cust._id,
        name: cust.name,
        domain: cust.domain ?? null,
        industry: cust.industry ?? null,
        status: cust.status,
        planTier: cust.planTier ?? null,
        contactCount: contactCounts.get(idKey) ?? 0,
        callCount: callCounts.get(idKey) ?? 0,
        capturedCount: capturedCounts.get(idKey) ?? 0,
        openExceptions: openExceptions.get(idKey) ?? 0,
        lastActivityAt: activityTs > 0 ? activityTs : null,
        createdAt: cust.createdAt,
      };
    });

    rows.sort((a, b) => {
      const sortA = a.lastActivityAt ?? a.createdAt;
      const sortB = b.lastActivityAt ?? b.createdAt;
      if (sortB !== sortA) return sortB - sortA;
      return b.createdAt - a.createdAt;
    });

    return rows;
  },
});

/** Minimal rows for pickers / filters — alphabetical by name. */
export const listForPicker = query({
  args: {},
  handler: async (ctx) => {
    const customers = await ctx.db.query("customers").collect();
    const rows = customers.map((c) => ({ _id: c._id, name: c.name }));
    rows.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
    return rows;
  },
});

type ActivityItem =
  | {
      kind: "call";
      at: number;
      id: Id<"callLogs">;
      direction: "inbound" | "outbound";
      fromNumber: string;
      toNumber: string;
      disposition: string;
      summary: string | null;
      workerName: string | null;
    }
  | {
      kind: "capture";
      at: number;
      id: Id<"capturedData">;
      captureKind: string;
      label: string | null;
      workerName: string | null;
    }
  | {
      kind: "exception";
      at: number;
      id: Id<"exceptions">;
      title: string;
      severity: "low" | "medium" | "high" | "critical";
      status: string;
      workerName: string | null;
    };

const ACTIVITY_CAP = 200;

/** Single-customer view: profile, aggregates, linked contacts, merged activity timeline. */
export const detail = query({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const customer = await ctx.db.get(customerId);
    if (!customer) {
      return null;
    }

    const linkedContacts = await ctx.db
      .query("contacts")
      .withIndex("by_customerId", (q) => q.eq("customerId", customerId))
      .collect();

    const callRows = await ctx.db
      .query("callLogs")
      .withIndex("by_customerId_startedAt", (q) =>
        q.eq("customerId", customerId),
      )
      .collect();

    const captureRows = await ctx.db
      .query("capturedData")
      .withIndex("by_customerId_capturedAt", (q) =>
        q.eq("customerId", customerId),
      )
      .collect();

    const exceptionRows = await ctx.db
      .query("exceptions")
      .withIndex("by_customerId", (q) => q.eq("customerId", customerId))
      .collect();

    const workerIds = new Set<Id<"workers">>();
    for (const c of callRows) {
      if (c.workerId) workerIds.add(c.workerId);
    }
    for (const row of captureRows) {
      if (row.workerId) workerIds.add(row.workerId);
    }
    for (const ex of exceptionRows) {
      if (ex.workerId) workerIds.add(ex.workerId);
    }

    const workerNames = new Map<Id<"workers">, string>();
    for (const wid of workerIds) {
      const w = await ctx.db.get(wid);
      workerNames.set(wid, w?.name ?? "Unknown worker");
    }

    const workerLabel = (id: Id<"workers"> | undefined) =>
      id ? (workerNames.get(id) ?? "Unknown worker") : null;

    const stats = {
      contactCount: linkedContacts.length,
      callCount: callRows.length,
      capturedCount: captureRows.length,
      openExceptions: exceptionRows.filter((ex) =>
        isOpenExceptionStatus(ex.status),
      ).length,
      activityTotalCount:
        callRows.length + captureRows.length + exceptionRows.length,
    };

    const activity: ActivityItem[] = [];

    for (const c of callRows) {
      activity.push({
        kind: "call",
        at: c.endedAt ?? c.startedAt ?? c.createdAt,
        id: c._id,
        direction: c.direction,
        fromNumber: c.fromNumber,
        toNumber: c.toNumber,
        disposition: c.disposition,
        summary: c.summary ?? null,
        workerName: workerLabel(c.workerId ?? undefined),
      });
    }

    for (const row of captureRows) {
      activity.push({
        kind: "capture",
        at: row.capturedAt,
        id: row._id,
        captureKind: row.kind,
        label: row.label ?? null,
        workerName: workerLabel(row.workerId ?? undefined),
      });
    }

    for (const ex of exceptionRows) {
      activity.push({
        kind: "exception",
        at: ex.createdAt,
        id: ex._id,
        title: ex.title,
        severity: ex.severity,
        status: ex.status,
        workerName: workerLabel(ex.workerId ?? undefined),
      });
    }

    activity.sort((a, b) => b.at - a.at);
    const activityCapped = activity.slice(0, ACTIVITY_CAP);

    return {
      customer,
      stats,
      contacts: linkedContacts,
      activity: activityCapped,
    };
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    domain: v.optional(v.string()),
    industry: v.optional(v.string()),
    status: v.optional(v.string()),
    planTier: v.optional(v.string()),
    notes: v.optional(v.string()),
    externalId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) {
      throw new Error("Name is required");
    }
    const now = Date.now();
    return await ctx.db.insert("customers", {
      name,
      domain: args.domain?.trim() || undefined,
      industry: args.industry?.trim() || undefined,
      status: (args.status?.trim() || "prospect").toLowerCase(),
      planTier: args.planTier?.trim() || undefined,
      notes: args.notes?.trim() || undefined,
      externalId: args.externalId?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    customerId: v.id("customers"),
    name: v.optional(v.string()),
    domain: v.optional(v.string()),
    industry: v.optional(v.string()),
    status: v.optional(v.string()),
    planTier: v.optional(v.string()),
    notes: v.optional(v.string()),
    externalId: v.optional(v.string()),
  },
  handler: async (ctx, { customerId, ...fields }) => {
    const cur = await ctx.db.get(customerId);
    if (!cur) {
      throw new Error("Customer not found");
    }
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (fields.name !== undefined) {
      const n = fields.name.trim();
      if (!n) {
        throw new Error("Name cannot be empty");
      }
      patch.name = n;
    }
    if (fields.domain !== undefined) {
      patch.domain = fields.domain.trim() || undefined;
    }
    if (fields.industry !== undefined) {
      patch.industry = fields.industry.trim() || undefined;
    }
    if (fields.status !== undefined) {
      patch.status = fields.status.trim().toLowerCase();
    }
    if (fields.planTier !== undefined) {
      patch.planTier = fields.planTier.trim() || undefined;
    }
    if (fields.notes !== undefined) {
      patch.notes = fields.notes.trim() || undefined;
    }
    if (fields.externalId !== undefined) {
      patch.externalId = fields.externalId.trim() || undefined;
    }
    await ctx.db.patch(customerId, patch);
  },
});

export const archive = mutation({
  args: { customerId: v.id("customers") },
  handler: async (ctx, { customerId }) => {
    const cur = await ctx.db.get(customerId);
    if (!cur) {
      throw new Error("Customer not found");
    }
    await ctx.db.patch(customerId, {
      status: "archived",
      updatedAt: Date.now(),
    });
  },
});

export const linkContact = mutation({
  args: {
    contactId: v.id("contacts"),
    customerId: v.union(v.id("customers"), v.null()),
  },
  handler: async (ctx, { contactId, customerId }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) {
      throw new Error("Contact not found");
    }
    if (customerId !== null) {
      const cust = await ctx.db.get(customerId);
      if (!cust) {
        throw new Error("Customer not found");
      }
    }
    const now = Date.now();
    await ctx.db.patch(contactId, {
      customerId: customerId ?? undefined,
      updatedAt: now,
    });
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/dashboard.ts
````````````````````````````````````````````````````````````````````````

```
import { query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";

function startOfUtcDay(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function isInUtcDay(ts: number, dayStart: number): boolean {
  const dayEnd = dayStart + 86400000;
  return ts >= dayStart && ts < dayEnd;
}

function utcDayLabel(ts: number): string {
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
  const d = new Date(ts);
  return `${wd[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/**
 * Daily task volume (UTC) for the trailing 7 days and status mix for today.
 */
export const chartData = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const todayStart = startOfUtcDay(now);
    const rangeStart = todayStart - 6 * 86400000;
    const tomorrowStart = todayStart + 86400000;

    const volume = [0, 0, 0, 0, 0, 0, 0];
    const statusMap = new Map<string, number>();

    const recent = await ctx.db.query("tasks").order("desc").take(15000);

    for (const t of recent) {
      const started = t.startedAt ?? t._creationTime;
      if (started >= rangeStart && started < tomorrowStart) {
        const idx = Math.floor((started - rangeStart) / 86400000);
        if (idx >= 0 && idx < 7) {
          volume[idx] += 1;
        }
      }
      if (isInUtcDay(started, todayStart)) {
        const s = t.status.trim() || "unknown";
        statusMap.set(s, (statusMap.get(s) ?? 0) + 1);
      }
    }

    const volumeByDay = volume.map((count, i) => ({
      label: utcDayLabel(rangeStart + i * 86400000),
      count,
    }));

    const statusToday = Array.from(statusMap.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    return { volumeByDay, statusToday };
  },
});

/**
 * KPIs for the dashboard home: today's task volume & quality,
 * open exceptions, and operational worker count.
 */
export const summary = query({
  args: {},
  handler: async (ctx) => {
    const dayStart = startOfUtcDay(Date.now());

    const recentTasks = await ctx.db.query("tasks").order("desc").take(5000);

    let tasksToday = 0;
    let completedToday = 0;
    let succeededToday = 0;

    for (const t of recentTasks) {
      const started = t.startedAt ?? t._creationTime;
      if (isInUtcDay(started, dayStart)) {
        tasksToday += 1;
      }
      if (
        t.completedAt !== undefined &&
        isInUtcDay(t.completedAt, dayStart)
      ) {
        completedToday += 1;
        const st = t.status.toLowerCase();
        const isFail =
          st === "failed" ||
          st === "error" ||
          st === "cancelled" ||
          st === "canceled" ||
          Boolean(t.errorMessage);
        if (!isFail) succeededToday += 1;
      }
    }

    const successRateToday =
      completedToday === 0
        ? null
        : Math.round((succeededToday / completedToday) * 100);

    const allExceptions = await ctx.db.query("exceptions").collect();
    let exceptionsNeedingReview = 0;
    for (const e of allExceptions) {
      const s = e.status.toLowerCase();
      if (s !== "resolved" && s !== "dismissed") {
        exceptionsNeedingReview += 1;
      }
    }

    const allWorkers = await ctx.db.query("workers").collect();
    let activeWorkers = 0;
    for (const w of allWorkers) {
      const s = w.status.toLowerCase();
      if (
        s.includes("archiv") ||
        s.includes("disabl") ||
        /\b(fail|failed)\b/.test(s)
      ) {
        continue;
      }
      activeWorkers += 1;
    }

    return {
      tasksToday,
      successRateToday,
      exceptionsNeedingReview,
      activeWorkers,
    };
  },
});

type ActivityTone = "neutral" | "success" | "warning";

function callLogAction(log: Doc<"callLogs">): {
  action: string;
  tone: ActivityTone;
} {
  const disp = log.disposition.toLowerCase().replace(/\s+/g, "_");
  const dir = log.direction === "inbound" ? "inbound" : "outbound";
  if (disp === "completed") {
    if (log.summary && /\bintake\b/i.test(log.summary)) {
      return { action: "completed an intake call", tone: "success" };
    }
    return { action: `completed a ${dir} call`, tone: "success" };
  }
  if (disp === "no_answer") {
    return { action: `had no answer on a ${dir} call`, tone: "neutral" };
  }
  if (disp === "voicemail") {
    return { action: `reached voicemail on a ${dir} call`, tone: "neutral" };
  }
  if (disp === "failed") {
    return { action: `${dir} call failed`, tone: "warning" };
  }
  return {
    action: `updated a ${dir} call (${log.disposition})`,
    tone: "neutral",
  };
}

function taskCompletedAction(task: Doc<"tasks">): {
  action: string;
  tone: ActivityTone;
} {
  const st = task.status.toLowerCase();
  const isFail =
    st === "failed" ||
    st === "error" ||
    st === "cancelled" ||
    st === "canceled" ||
    Boolean(task.errorMessage);
  if (task.taskType === "browser") {
    if (isFail) {
      return { action: "had a browser run fail", tone: "warning" };
    }
    return { action: "completed a browser run", tone: "success" };
  }
  if (isFail) {
    return { action: "had a voice task fail", tone: "warning" };
  }
  return { action: "completed a voice task", tone: "success" };
}

/**
 * Recent activity from call logs and completed tasks, merged by time.
 * Subscribers (useQuery) receive updates when `tasks` or `callLogs` change.
 */
export const activityFeed = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit: limitArg }) => {
    const limit = Math.min(Math.max(limitArg ?? 24, 1), 48);

    const recentCalls = await ctx.db.query("callLogs").order("desc").take(45);
    const taskIdsWithCall = new Set<string>();
    for (const c of recentCalls) {
      if (c.taskId) {
        taskIdsWithCall.add(c.taskId);
      }
    }

    const recentTasks = await ctx.db.query("tasks").order("desc").take(80);
    const completedTasks = recentTasks.filter((t) => t.completedAt !== undefined);

    const workerNames = new Map<Id<"workers">, string>();
    const workerName = async (id: Id<"workers"> | undefined) => {
      if (!id) {
        return "A worker";
      }
      const hit = workerNames.get(id);
      if (hit !== undefined) {
        return hit;
      }
      const w = await ctx.db.get(id);
      const n = w?.name ?? "Unknown worker";
      workerNames.set(id, n);
      return n;
    };

    type Row = {
      key: string;
      at: number;
      workerId: Id<"workers"> | null;
      workerName: string;
      action: string;
      tone: ActivityTone;
    };

    const rows: Row[] = [];

    for (const log of recentCalls) {
      const at = log.endedAt ?? log.startedAt ?? log.createdAt;
      const wid = log.workerId ?? null;
      const name = await workerName(wid ?? undefined);
      const { action, tone } = callLogAction(log);
      rows.push({
        key: `call:${log._id}`,
        at,
        workerId: wid,
        workerName: name,
        action,
        tone,
      });
    }

    for (const task of completedTasks) {
      if (task.taskType === "voice" && taskIdsWithCall.has(task._id)) {
        continue;
      }
      const at = task.completedAt!;
      const { action, tone } = taskCompletedAction(task);
      rows.push({
        key: `task:${task._id}`,
        at,
        workerId: task.workerId,
        workerName: await workerName(task.workerId),
        action,
        tone,
      });
    }

    rows.sort((a, b) => b.at - a.at || b.key.localeCompare(a.key));
    const sliced = rows.slice(0, limit);

    return sliced.map(({ key, at, workerId, workerName: wn, action, tone }) => ({
      key,
      at,
      workerId,
      workerName: wn,
      action,
      tone,
    }));
  },
});

function previewPayload(payload: unknown): string {
  try {
    const s = JSON.stringify(payload);
    if (s.length <= 140) return s;
    return `${s.slice(0, 137)}…`;
  } catch {
    return "";
  }
}

/** Latest captured rows across all workers (by `capturedAt`). */
export const recentCapturedData = query({
  args: {},
  handler: async (ctx) => {
    const batch = await ctx.db.query("capturedData").order("desc").take(60);
    const sorted = [...batch].sort((a, b) => b.capturedAt - a.capturedAt);
    const top = sorted.slice(0, 5);

    const workerNames = new Map<Id<"workers">, string>();
    const resolveName = async (id: Id<"workers"> | undefined) => {
      if (!id) {
        return "Unknown worker";
      }
      const hit = workerNames.get(id);
      if (hit !== undefined) {
        return hit;
      }
      const w = await ctx.db.get(id);
      const n = w?.name ?? "Unknown worker";
      workerNames.set(id, n);
      return n;
    };

    return await Promise.all(
      top.map(async (row) => ({
        id: row._id,
        kind: row.kind,
        label: row.label ?? null,
        capturedAt: row.capturedAt,
        workerId: row.workerId ?? null,
        taskId: row.taskId ?? null,
        workerName: await resolveName(row.workerId),
        payloadPreview: previewPayload(row.payload),
      })),
    );
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/demoBrowserFlows.ts
````````````````````````````````````````````````````````````````````````

```
/**
 * Scripted steps for the browser demo simulation (`startSimulatedRun`).
 * Lives under `convex/` so the Convex bundler always includes it.
 */

export type SimulatedBrowserStep = {
  phase: string;
  url: string;
  title: string;
  actionLine: string;
  screenshotSeed: string;
  delayMs: number;
  agentThinking: string;
  agentEvalPreviousGoal: string;
  agentMemory: string;
  agentNextGoal: string;
  interactionSummary: string;
};

const SCHEDULER_ORIGIN = "https://portal-demo.actualizer.local";

function schedulingAssistantFlow(): SimulatedBrowserStep[] {
  return [
    {
      phase: "navigating",
      url: `${SCHEDULER_ORIGIN}/login`,
      title: "CareConnect Scheduler — Sign in",
      actionLine: "Opened SSO-gated scheduler staging tenant",
      screenshotSeed: "sched-login",
      delayMs: 900,
      agentThinking:
        "I need an authenticated session before any PHI-adjacent search. Staging uses mock SSO—I'll complete the provider login banner then continue.",
      agentEvalPreviousGoal: "N/A (run start)",
      agentMemory:
        "Tenant: Northwell Demo · Locale: America/Chicago · Patient MRN (test): 998877.",
      agentNextGoal:
        "Dismiss the maintenance banner and land on the scheduling hub.",
      interactionSummary: `{"tool":"observe","target":"#maintenance-banner","note":"Read-only; staging notice through Apr 2026"}`,
    },
    {
      phase: "acting",
      url: `${SCHEDULER_ORIGIN}/hub`,
      title: "Scheduling hub",
      actionLine: "Launched multi-facility appointment search",
      screenshotSeed: "sched-hub",
      delayMs: 780,
      agentThinking:
        "Default facility was wrong (inpatient). Switch to 'Ambulatory — River East' so slot grids match the intake form.",
      agentEvalPreviousGoal: "Login state stable; idle on dashboard cards.",
      agentMemory:
        "Constraints from NL task: modality outpt, Dr. Patel or equipotent, patient prefers Tue/Thu PM.",
      agentNextGoal:
        "Open patient context tray and verify MRN matches demo profile.",
      interactionSummary: `{"sequence":[
  {"action":"click","selector":"[data-test=facility-switcher]","value":"Ambulatory — River East"},
  {"action":"click","selector":"a[href*='appointment-search']"}
]}`,
    },
    {
      phase: "acting",
      url: `${SCHEDULER_ORIGIN}/patients/998877`,
      title: "Patient chart — Demographics",
      actionLine: "Verified demographics & coverage snapshot",
      screenshotSeed: "sched-patient",
      delayMs: 820,
      agentThinking:
        "Flag: subscriber id ends in 01—likely stale. I'll still proceed but attach a note for billing to refresh eligibility.",
      agentEvalPreviousGoal: "Facility and search module loaded without errors.",
      agentMemory:
        "Active problems: HTN (controlled). No infection control flags. Language: English.",
      agentNextGoal:
        "Pivot to slot search with visit type 'New patient — specialty follow-up'.",
      interactionSummary: `{"tool":"read_panel","panel":"coverage","extracted":{"plan":"PPO Silver","pcp_required":false}}`,
    },
    {
      phase: "acting",
      url: `${SCHEDULER_ORIGIN}/search`,
      title: "Appointment search — Filters",
      actionLine: "Applied provider, modality, and date-window filters",
      screenshotSeed: "sched-filters",
      delayMs: 850,
      agentThinking:
        "Patel's column is near capacity. Widening to 'any cardiology NP' within 10 mi keeps SLAs while respecting triage.",
      agentEvalPreviousGoal: "Patient context confirmed; navigation to search succeeded.",
      agentMemory:
        "Original ask: Dr. Patel. Fallback chain: Patel → Chen NP → open pool.",
      agentNextGoal:
        "Execute search; rank first three viable openings by travel time proxy.",
      interactionSummary: `{"filters_applied":{
  "visit_type":"NEW_SPEC_FU",
  "provider_scope":["Patel MD","Chen NP"],
  "window":"next_14d",
  "sessions":"in_person_only"
}}`,
    },
    {
      phase: "observing",
      url: `${SCHEDULER_ORIGIN}/search/results`,
      title: "Slot results (18 matches)",
      actionLine: "Ranked slots; flagged conflicts with existing hold",
      screenshotSeed: "sched-results",
      delayMs: 900,
      agentThinking:
        "Row 4 overlaps an anesthesia hold on the same limb—skip. Top pick: Thu 3:20p meets preference and room resource rules.",
      agentEvalPreviousGoal:
        "Filter query returned unblocked grid except noted hold.",
      agentMemory:
        "Selected candidate id SLOT-44F9A. Backup: Wed 8:10a (earlier but farther site).",
      agentNextGoal:
        "Open book dialog and attach reason for visit + intake packet flags.",
      interactionSummary: `{"ranked":[{"slot_id":"SLOT-44F9A","start":"2026-05-01T20:20:00Z","score":0.92},{"slot_id":"SLOT-51B2","start":"2026-04-30T13:10:00Z","score":0.81}]}`,
    },
    {
      phase: "acting",
      url: `${SCHEDULER_ORIGIN}/book`,
      title: "Book visit — Confirmation draft",
      actionLine: "Prefilled reason for visit; confirmed tele-nurse prereqs",
      screenshotSeed: "sched-book",
      delayMs: 880,
      agentThinking:
        "Consent teleforms are current (signed 12d ago). I'll complete booking without duplicating questionnaires.",
      agentEvalPreviousGoal: "Slot hold acquired (TTL 120s).",
      agentMemory:
        "Visit length 40m per template; buffer 10m before for vitals queue.",
      agentNextGoal:
        "Submit book; capture confirmation artifact IDs for CRM sync.",
      interactionSummary: `{"action":"fill_form","fields":{
  "reason":"Cardiology f/u — palpitations, Holter pending",
  "interpreter":false,
  "transport":null
}}`,
    },
    {
      phase: "extracting",
      url: `${SCHEDULER_ORIGIN}/confirmation`,
      title: "Appointment confirmed",
      actionLine: "Persisted confirmation JSON + ICS handoff token",
      screenshotSeed: "sched-confirmed",
      delayMs: 760,
      agentThinking:
        "All required fields present. I'll normalize timestamps to ISO-8601 UTC for the webhook payload your CRM expects.",
      agentEvalPreviousGoal: "Booking API returned 201 with confirmation bundle.",
      agentMemory:
        "confirmationId: CC-7Q8M-992 · checkout token valid 15m for portal deep-link.",
      agentNextGoal:
        "Emit structured capture rows and close the automation run cleanly.",
      interactionSummary: `{"emit_capture":{
  "confirmationId":"CC-7Q8M-992",
  "startIso":"2026-05-01T20:20:00.000Z",
  "endIso":"2026-05-01T21:00:00.000Z",
  "location":"River East — Cardiology Suite 3",
  "providerName":"Dr. Anika Patel",
  "copayNotes":"$40 specialist — collected at check-in per plan"
}}`,
    },
  ];
}

function genericBrowserFlow(workerLabel: string): SimulatedBrowserStep[] {
  const seed = encodeURIComponent(workerLabel.slice(0, 24) || "demo");
  return [
    {
      phase: "navigating",
      url: "https://ops-portal.example.internal/pipelines",
      title: "Ops portal — Pipelines",
      actionLine: "Authenticated into read-only ops workspace",
      screenshotSeed: `ops-${seed}-1`,
      delayMs: 720,
      agentThinking: `Starting simulated walkthrough for "${workerLabel}". Establishing session and workspace context.`,
      agentEvalPreviousGoal: "N/A (run start)",
      agentMemory: "Mode: simulation · No outbound mutations to production systems.",
      agentNextGoal: "Load the workload queue and classify top items by SLA risk.",
      interactionSummary: `{"tool":"session","workspace":"read_only_demo","trace_id":"sim-${seed}"}`,
    },
    {
      phase: "observing",
      url: "https://ops-portal.example.internal/pipelines/queue",
      title: "Queue — SLA view",
      actionLine: "Scored queue by deadline proximity and owner availability",
      screenshotSeed: `ops-${seed}-2`,
      delayMs: 800,
      agentThinking:
        "Two items breach in <45m. I'll drill into the riskiest without reassigning yet—need evidence from activity log.",
      agentEvalPreviousGoal: "Queue snapshot fetched; 14 open, 3 warming.",
      agentMemory: "Riskiest: TASK-7781 (vendor callback outstanding).",
      agentNextGoal: "Open TASK-7781 detail drawer and extract blocker summary.",
      interactionSummary: `{"ordered":[{"id":"TASK-7781","risk":"high"},{"id":"TASK-6610","risk":"medium"}]}`,
    },
    {
      phase: "acting",
      url: "https://ops-portal.example.internal/tasks/TASK-7781",
      title: "Task detail — TASK-7781",
      actionLine: "Parsed activity timeline; drafted stakeholder note",
      screenshotSeed: `ops-${seed}-3`,
      delayMs: 880,
      agentThinking:
        "Root cause is missing API callback signature—not people capacity. Note will suggest rotating webhook secret and replaying last payload.",
      agentEvalPreviousGoal: "Detail view interactive; comments stream loaded.",
      agentMemory: "Vendor: LarkSP · Last ping 22m ago · Owner: on-call SRE.",
      agentNextGoal: "Attach structured summary block for dashboard consumers.",
      interactionSummary: `{"comment_draft":"Blocked on 401 from LarkSP callback — rotate signing key per runbook 4.2; replay event evt_19aac."}`,
    },
    {
      phase: "acting",
      url: "https://ops-portal.example.internal/tasks/TASK-7781/automation",
      title: "Lightweight automation — Safe mode",
      actionLine: "Ran guarded checklist (no side effects) and captured deltas",
      screenshotSeed: `ops-${seed}-4`,
      delayMs: 840,
      agentThinking:
        "Safe mode prevents POST. I'll snapshot field diffs the human approver can apply in one click later.",
      agentEvalPreviousGoal: "Automation sandbox healthy; diff engine returned 6 lines.",
      agentMemory: "Diff highlights: priority bumped P2→P1; tag 'vendor' added.",
      agentNextGoal: "Package capture payload for handoff.",
      interactionSummary: `{"safe_mode":true,"diff_lines":6,"would_apply":["set_priority:P1","add_tags:[vendor]"]}`,
    },
    {
      phase: "extracting",
      url: "https://ops-portal.example.internal/handoff",
      title: "Handoff summary",
      actionLine: "Emitted JSON handoff + audit trail hash",
      screenshotSeed: `ops-${seed}-5`,
      delayMs: 700,
      agentThinking:
        "Run complete. Hashing transcript for audit—downstream BI can join on task id + hash.",
      agentEvalPreviousGoal: "All steps executed without sandbox violations.",
      agentMemory: "audit_hash: sim_demo_7f3a…",
      agentNextGoal: "Finalize task row and release UI lease.",
      interactionSummary: `{"handoff":{"taskId":"TASK-7781","summary":"Vendor callback auth failure; recommend key rotation + replay","audit_hash":"sim_demo_7f3a91"}}`,
    },
  ];
}

export function buildSimulatedStepsFromWorker(worker: {
  name: string;
  configuration: Record<string, unknown>;
}): SimulatedBrowserStep[] {
  const cfg =
    worker.configuration && typeof worker.configuration === "object"
      ? (worker.configuration as Record<string, unknown>)
      : {};
  const templateId =
    typeof cfg.templateId === "string" ? cfg.templateId : undefined;
  const role = typeof cfg.role === "string" ? cfg.role : undefined;

  if (
    templateId === "scheduling_assistant" ||
    role === "scheduling_assistant"
  ) {
    return schedulingAssistantFlow();
  }

  return genericBrowserFlow(worker.name);
}

type LegacySimStep = {
  url: string;
  title: string;
  actionLine: string;
  screenshotSeed: string;
};

export function enrichLegacyCompiledSteps(
  steps: LegacySimStep[],
): SimulatedBrowserStep[] {
  const n = steps.length;
  return steps.map((s, i) => {
    const phase =
      i === 0 ? "navigating" : i === n - 1 ? "extracting" : "acting";
    return {
      phase,
      url: s.url,
      title: s.title,
      actionLine: s.actionLine,
      screenshotSeed: s.screenshotSeed,
      delayMs: 820,
      agentThinking: `Step ${i + 1} of ${n}: interpreting viewport and choosing the next safe action.`,
      agentEvalPreviousGoal:
        i === 0
          ? "N/A (run start)"
          : `Prior step completed: ${steps[i - 1]!.actionLine}`,
      agentMemory: `Compiled scenario index ${i + 1}.`,
      agentNextGoal:
        i === n - 1
          ? "Finalize captures and close the browser session."
          : `Advance toward: ${steps[i + 1]!.title}`,
      interactionSummary: JSON.stringify(
        { step: i + 1, total: n, focus: s.actionLine },
        null,
        0,
      ),
    };
  });
}
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/demoSessions.ts
````````````````````````````````````````````````````````````````````````

```
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const create = mutation({
  args: {
    kind: v.union(v.literal("template"), v.literal("custom")),
    templateId: v.optional(v.string()),
    visitorPhone: v.optional(v.string()),
    scenarioText: v.optional(v.string()),
    status: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("demoSessions", {
      kind: args.kind,
      templateId: args.templateId,
      visitorPhone: args.visitorPhone,
      scenarioText: args.scenarioText,
      status: args.status,
      createdAt: Date.now(),
    });
  },
});

export const linkWorkerAndTask = mutation({
  args: {
    sessionId: v.id("demoSessions"),
    workerId: v.id("workers"),
    taskId: v.optional(v.id("tasks")),
    retellCallId: v.optional(v.string()),
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const patch: Record<string, unknown> = {
      workerId: args.workerId,
    };
    if (args.taskId !== undefined) {
      patch.taskId = args.taskId;
    }
    if (args.retellCallId !== undefined) {
      patch.retellCallId = args.retellCallId;
    }
    if (args.status !== undefined) {
      patch.status = args.status;
    }
    await ctx.db.patch(args.sessionId, patch);
  },
});

export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 100, 500);
    const rows = await ctx.db
      .query("demoSessions")
      .withIndex("by_createdAt")
      .order("desc")
      .take(take);
    return await Promise.all(
      rows.map(async (r) => {
        let workerName: string | null = null;
        if (r.workerId) {
          const w = await ctx.db.get(r.workerId);
          workerName = w?.name ?? null;
        }
        return { ...r, workerName };
      }),
    );
  },
});

function payloadPreview(payload: unknown, maxLen: number): string {
  try {
    const s = JSON.stringify(payload, null, 0);
    if (s.length <= maxLen) return s;
    return `${s.slice(0, maxLen)}…`;
  } catch {
    return "[payload]";
  }
}

/** Demo sessions + task + captures for the admin / prospect activity view. */
export const listRecentForAdmin = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 80, 200);
    const rows = await ctx.db
      .query("demoSessions")
      .withIndex("by_createdAt")
      .order("desc")
      .take(take);

    return await Promise.all(
      rows.map(async (r) => {
        let workerName: string | null = null;
        if (r.workerId) {
          const w = await ctx.db.get(r.workerId);
          workerName = w?.name ?? null;
        }

        let task: {
          _id: string;
          status: string;
          taskType: string;
          triggerSource: string;
          transcriptExcerpt: string | null;
        } | null = null;
        let captured: Array<{
          kind: string;
          label: string | null;
          extractionSummary: string | null;
          payloadPreview: string;
          capturedAt: number;
        }> = [];
        let exceptions: Array<{
          title: string;
          severity: string;
          status: string;
        }> = [];

        if (r.taskId) {
          const t = await ctx.db.get(r.taskId);
          if (t) {
            const tr = t.transcript?.trim();
            task = {
              _id: t._id,
              status: t.status,
              taskType: t.taskType,
              triggerSource: t.triggerSource,
              transcriptExcerpt:
                tr && tr.length > 0
                  ? tr.length > 400
                    ? `${tr.slice(0, 400)}…`
                    : tr
                  : null,
            };
          }

          const capRows = await ctx.db
            .query("capturedData")
            .withIndex("by_taskId", (q) => q.eq("taskId", r.taskId!))
            .collect();

          capRows.sort((a, b) => b.capturedAt - a.capturedAt);

          captured = capRows.map((c) => ({
            kind: c.kind,
            label: c.label ?? null,
            extractionSummary: c.extractionSummary ?? null,
            payloadPreview: payloadPreview(c.payload, 500),
            capturedAt: c.capturedAt,
          }));

          const exRows = await ctx.db
            .query("exceptions")
            .withIndex("by_taskId", (q) => q.eq("taskId", r.taskId!))
            .collect();

          exRows.sort((a, b) => b.createdAt - a.createdAt);

          exceptions = exRows.map((e) => ({
            title: e.title,
            severity: e.severity,
            status: e.status,
          }));
        }

        return {
          ...r,
          workerName,
          task,
          captured,
          exceptions,
        };
      }),
    );
  },
});

export const get = query({
  args: { sessionId: v.id("demoSessions") },
  handler: async (ctx, { sessionId }) => {
    return await ctx.db.get(sessionId);
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/exceptions.ts
````````````````````````````````````````````````````````````````````````

```
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

export const getById = query({
  args: { id: v.id("exceptions") },
  handler: async (ctx, { id }) => {
    return await ctx.db.get(id);
  },
});

/**
 * Exceptions linked to a task, with worker name and task start time for the table.
 */
export const listWithTasks = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("exceptions").collect();
    const withTask = all.filter(
      (e): e is typeof e & { taskId: Id<"tasks"> } =>
        e.taskId !== undefined,
    );

    const rows = await Promise.all(
      withTask.map(async (ex) => {
        const task = await ctx.db.get(ex.taskId);
        const workerId = ex.workerId ?? task?.workerId;
        let workerName = "—";
        if (workerId) {
          const w = await ctx.db.get(workerId);
          workerName = w?.name ?? "Unknown worker";
        }
        const startedAt = task
          ? (task.startedAt ?? task._creationTime)
          : ex.createdAt;

        return {
          _id: ex._id,
          taskId: ex.taskId,
          workerId: workerId ?? null,
          workerName,
          issueType: ex.category,
          severity: ex.severity,
          startedAt,
          status: ex.status,
          title: ex.title,
        };
      }),
    );

    rows.sort((a, b) => b.startedAt - a.startedAt);
    return rows;
  },
});

export const detail = query({
  args: { exceptionId: v.id("exceptions") },
  handler: async (ctx, { exceptionId }) => {
    const ex = await ctx.db.get(exceptionId);
    if (!ex) {
      return null;
    }

    const task = ex.taskId ? await ctx.db.get(ex.taskId) : null;
    const workerId = ex.workerId ?? task?.workerId ?? null;
    let workerName = "—";
    if (workerId) {
      const w = await ctx.db.get(workerId);
      workerName = w?.name ?? "Unknown worker";
    }

    return {
      exception: {
        _id: ex._id,
        taskId: ex.taskId ?? null,
        workerId,
        workerName,
        category: ex.category,
        severity: ex.severity,
        status: ex.status,
        title: ex.title,
        detail: ex.detail ?? null,
        errorMessage: ex.errorMessage ?? null,
        context: ex.context ?? null,
        createdAt: ex.createdAt,
        resolvedAt: ex.resolvedAt ?? null,
        resolvedBy: ex.resolvedBy ?? null,
        resolutionNotes: ex.resolutionNotes ?? null,
      },
      task: task
        ? {
            _id: task._id,
            taskType: task.taskType,
            status: task.status,
            transcript: task.transcript ?? null,
            startedAt: task.startedAt ?? null,
            completedAt: task.completedAt ?? null,
          }
        : null,
    };
  },
});

export const resolve = mutation({
  args: {
    exceptionId: v.id("exceptions"),
    resolutionNotes: v.optional(v.string()),
  },
  handler: async (ctx, { exceptionId, resolutionNotes }) => {
    const ex = await ctx.db.get(exceptionId);
    if (!ex) {
      throw new Error("Exception not found");
    }
    const s = ex.status.toLowerCase().trim();
    if (s === "resolved" || s === "dismissed") {
      return;
    }
    if (resolutionNotes !== undefined) {
      await ctx.db.patch(exceptionId, {
        status: "resolved",
        resolvedAt: Date.now(),
        resolvedBy: "dashboard",
        resolutionNotes,
      });
      return;
    }
    await ctx.db.patch(exceptionId, {
      status: "resolved",
      resolvedAt: Date.now(),
      resolvedBy: "dashboard",
    });
  },
});

export const saveResolutionNotes = mutation({
  args: {
    exceptionId: v.id("exceptions"),
    notes: v.string(),
  },
  handler: async (ctx, { exceptionId, notes }) => {
    const ex = await ctx.db.get(exceptionId);
    if (!ex) {
      throw new Error("Exception not found");
    }
    await ctx.db.patch(exceptionId, { resolutionNotes: notes });
  },
});

/** Recent exceptions for dashboard toast notifications. */
export const watchListForToasts = query({
  args: {},
  handler: async (ctx) => {
    const items = await ctx.db.query("exceptions").order("desc").take(25);
    return items.map((e) => ({
      _id: e._id,
      title: e.title,
      severity: e.severity,
      category: e.category,
      taskId: e.taskId,
    }));
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/http.ts
````````````````````````````````````````````````````````````````````````

```
import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { verify } from "retell-sdk";
import { mapRetellToLiveUiPhase } from "./retellCallUi";
import { normalizedRetellTranscriptFromPayload } from "./retellTranscript";
import type { Id } from "./_generated/dataModel";

const http = httpRouter();

function parseConvexIds(metadata: unknown): {
  taskId?: Id<"tasks">;
  workerId?: Id<"workers">;
} {
  if (!metadata || typeof metadata !== "object") {
    return {};
  }
  const m = metadata as Record<string, unknown>;
  const taskId = m.convex_task_id;
  const workerId = m.convex_worker_id;
  return {
    taskId: typeof taskId === "string" ? (taskId as Id<"tasks">) : undefined,
    workerId:
      typeof workerId === "string" ? (workerId as Id<"workers">) : undefined,
  };
}

http.route({
  path: "/retell-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const apiKey = process.env.RETELL_API_KEY?.trim();
    const sig = request.headers.get("x-retell-signature");
    if (!apiKey || !sig) {
      return new Response("Unauthorized", { status: 401 });
    }
    const valid = await verify(rawBody, apiKey, sig);
    if (!valid) {
      return new Response("Invalid signature", { status: 401 });
    }

    let body: { event?: string; call?: Record<string, unknown> };
    try {
      body = JSON.parse(rawBody) as {
        event?: string;
        call?: Record<string, unknown>;
      };
    } catch {
      return new Response(null, { status: 204 });
    }

    const call = body.call;
    if (!call || typeof call.call_id !== "string") {
      return new Response(null, { status: 204 });
    }

    const callId = call.call_id;
    const transcript = normalizedRetellTranscriptFromPayload(call);
    const callStatus =
      typeof call.call_status === "string" ? call.call_status : "registered";
    const uiPhase = mapRetellToLiveUiPhase(callStatus, transcript);

    const fromMeta = parseConvexIds(call.metadata);
    const session = await ctx.runQuery(api.liveVoiceCall.getByRetellCallId, {
      retellCallId: callId,
    });
    const taskId = session?.taskId ?? fromMeta.taskId;
    const workerId = session?.workerId ?? fromMeta.workerId;
    if (!taskId || !workerId) {
      return new Response(null, { status: 204 });
    }

    await ctx.runMutation(internal.liveVoiceCall.ingestRetellSnapshot, {
      retellCallId: callId,
      taskId,
      workerId,
      uiPhase,
      transcript,
      retellCallStatus: callStatus,
      disconnectionReason:
        typeof call.disconnection_reason === "string"
          ? call.disconnection_reason
          : undefined,
      startTimestamp:
        typeof call.start_timestamp === "number"
          ? call.start_timestamp
          : undefined,
      endTimestamp:
        typeof call.end_timestamp === "number" ? call.end_timestamp : undefined,
    });

    return new Response(null, { status: 204 });
  }),
});

http.route({
  path: "/browser-live-step",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.BROWSER_USE_RUNNER_SECRET?.trim();
    if (!secret || request.headers.get("x-browser-live-secret") !== secret) {
      return new Response("Unauthorized", { status: 401 });
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return new Response("Bad JSON", { status: 400 });
    }

    const taskId = body.taskId;
    if (typeof taskId !== "string") {
      return new Response("taskId required", { status: 400 });
    }

    const stepRaw = body.stepNumber ?? body.step;
    const stepNumber =
      typeof stepRaw === "number"
        ? stepRaw
        : typeof stepRaw === "string"
          ? Number(stepRaw)
          : NaN;
    if (!Number.isFinite(stepNumber)) {
      return new Response("step required", { status: 400 });
    }

    const asStr = (k: string) =>
      typeof body[k] === "string" ? (body[k] as string) : undefined;

    let newScreenshotStorageId: Id<"_storage"> | undefined;
    const raw = asStr("screenshotBase64")?.trim();
    if (raw && raw.length > 0) {
      let b64 = raw;
      const m = /^data:image\/[^;]+;base64,(.+)$/i.exec(b64);
      if (m) {
        b64 = m[1]!;
      }
      try {
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: "image/png" });
        newScreenshotStorageId = await ctx.storage.store(blob);
      } catch {
        // ignore invalid screenshot payload
      }
    }

    await ctx.runMutation(internal.browserRuns.ingestBrowserLiveStep, {
      taskId: taskId as Id<"tasks">,
      stepNumber,
      phase: typeof body.phase === "string" ? body.phase : "acting",
      currentUrl: asStr("url") ?? asStr("currentUrl"),
      currentTitle: asStr("title") ?? asStr("currentTitle"),
      agentThinking: asStr("thinking") ?? asStr("agentThinking"),
      agentEvalPreviousGoal:
        asStr("evaluationPreviousGoal") ?? asStr("agentEvalPreviousGoal"),
      agentMemory: asStr("memory") ?? asStr("agentMemory"),
      agentNextGoal: asStr("nextGoal") ?? asStr("agentNextGoal"),
      interactionSummary: asStr("interactionSummary"),
      actionLine: asStr("actionLine"),
      newScreenshotStorageId,
      appendLog:
        typeof body.appendLog === "string" ? body.appendLog : undefined,
    });

    return new Response(null, { status: 204 });
  }),
});

export default http;
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/integrationWebhooks.ts
````````````````````````````````````````````````````````````````````````

```
"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { api, internal } from "./_generated/api";

/**
 * POST JSON to the workspace webhook when tasks finish (success or failure).
 * Scheduled from mutations so HTTP happens outside the transaction.
 */
export const deliverTaskEvent = internalAction({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const url = await ctx.runQuery(internal.settings.getOutboundWebhookUrlInternal, {});
    if (!url) {
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return;
    }

    const task = await ctx.runQuery(api.tasks.get, { id: taskId });
    if (!task) {
      return;
    }

    const worker = await ctx.runQuery(api.workers.get, {
      id: task.workerId,
    });

    const captured = await ctx.runQuery(api.tasks.expansionData, { taskId });

    const event =
      task.status === "failed" || task.errorMessage ? "task.failed" : "task.completed";

    const body = {
      event,
      task: {
        id: taskId,
        workerId: task.workerId,
        workerName: worker?.name ?? null,
        taskType: task.taskType,
        status: task.status,
        triggerSource: task.triggerSource,
        startedAt: task.startedAt ?? null,
        completedAt: task.completedAt ?? null,
        duration: task.duration ?? null,
        cost: task.cost ?? null,
        transcript: task.transcript ?? null,
        errorMessage: task.errorMessage ?? null,
      },
      capturedData: captured.captured.map((c) => ({
        id: c._id,
        kind: c.kind,
        label: c.label ?? null,
        payload: c.payload,
        capturedAt: c.capturedAt,
      })),
      exceptions: captured.exceptions.map((ex) => ({
        id: ex._id,
        severity: ex.severity,
        category: ex.category,
        status: ex.status,
        title: ex.title,
        detail: ex.detail ?? null,
        errorMessage: ex.errorMessage ?? null,
        createdAt: ex.createdAt,
      })),
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        console.warn("Webhook returned", res.status, await res.text());
      }
    } catch (e) {
      console.warn("Webhook delivery failed", e);
    }
  },
});

/**
 * POST JSON when a new exception row is created (automation failure, etc.).
 * Fires in addition to task.completed / task.failed if both occur for the same run.
 */
export const deliverExceptionEvent = internalAction({
  args: { exceptionId: v.id("exceptions") },
  handler: async (ctx, { exceptionId }) => {
    const url = await ctx.runQuery(internal.settings.getOutboundWebhookUrlInternal, {});
    if (!url) {
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return;
    }

    const ex = await ctx.runQuery(api.exceptions.getById, {
      id: exceptionId,
    });
    if (!ex) {
      return;
    }

    const task = ex.taskId ? await ctx.runQuery(api.tasks.get, { id: ex.taskId }) : null;
    const workerId = ex.workerId ?? task?.workerId;
    const worker = workerId
      ? await ctx.runQuery(api.workers.get, { id: workerId })
      : null;

    const body = {
      event: "exception.created",
      exception: {
        id: exceptionId,
        workerId: ex.workerId ?? null,
        taskId: ex.taskId ?? null,
        severity: ex.severity,
        category: ex.category,
        status: ex.status,
        title: ex.title,
        detail: ex.detail ?? null,
        errorMessage: ex.errorMessage ?? null,
        context: ex.context ?? null,
        createdAt: ex.createdAt,
      },
      task: task
        ? {
            id: task._id,
            workerId: task.workerId,
            taskType: task.taskType,
            status: task.status,
            triggerSource: task.triggerSource,
            startedAt: task.startedAt ?? null,
            completedAt: task.completedAt ?? null,
            errorMessage: task.errorMessage ?? null,
          }
        : null,
      workerName: worker?.name ?? null,
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        console.warn("Exception webhook returned", res.status, await res.text());
      }
    } catch (e) {
      console.warn("Exception webhook delivery failed", e);
    }
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/leads.ts
````````````````````````````````````````````````````````````````````````

```
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

export const create = mutation({
  args: {
    email: v.string(),
    name: v.string(),
    company: v.optional(v.string()),
    intent: v.optional(v.string()),
    notes: v.optional(v.string()),
    source: v.string(),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("Valid email is required.");
    }
    const name = args.name?.trim() ?? "";
    if (!name) {
      throw new Error("Name is required.");
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("leads")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        name,
        company: args.company ?? existing.company,
        intent: args.intent ?? existing.intent,
        notes: args.notes ?? existing.notes,
      });
      return existing._id;
    }
    return await ctx.db.insert("leads", {
      email,
      name,
      company: args.company,
      intent: args.intent,
      notes: args.notes,
      source: args.source,
      createdAt: now,
    });
  },
});

export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 100, 500);
    return await ctx.db
      .query("leads")
      .withIndex("by_createdAt")
      .order("desc")
      .take(take);
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/liveVoiceCall.ts
````````````````````````````````````````````````````````````````````````

```
import { internalMutation, query } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { linkOutboundVoiceTaskToContact } from "./voiceCrmLink";
import { mergeRetellTranscriptChunks } from "./retellTranscript";

const uiPhaseValidator = v.union(
  v.literal("dialing"),
  v.literal("connected"),
  v.literal("talking"),
  v.literal("completed"),
);

/** Dashboard: subscribe to live call row by Retell `call_id`. */
export const getByRetellCallId = query({
  args: { retellCallId: v.string() },
  handler: async (ctx, { retellCallId }) => {
    return await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_retellCallId", (q) => q.eq("retellCallId", retellCallId))
      .unique();
  },
});

/** Latest live row for a voice task (one outbound call per task in normal flows). */
export const getByTaskId = query({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    return await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .order("desc")
      .first();
  },
});

/** @internal Seed live-call row when an outbound dial is created. */
export const createLiveSession = internalMutation({
  args: {
    retellCallId: v.string(),
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
  },
  handler: async (ctx, { retellCallId, taskId, workerId }) => {
    const existing = await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_retellCallId", (q) => q.eq("retellCallId", retellCallId))
      .unique();
    const now = Date.now();
    if (existing) {
      return existing._id;
    }
    return await ctx.db.insert("voiceLiveCalls", {
      retellCallId,
      taskId,
      workerId,
      uiPhase: "dialing",
      transcript: "",
      retellCallStatus: "registered",
      updatedAt: now,
      createdAt: now,
    });
  },
});

type IngestArgs = {
  retellCallId: string;
  taskId: Id<"tasks">;
  workerId: Id<"workers">;
  uiPhase: "dialing" | "connected" | "talking" | "completed";
  transcript: string;
  retellCallStatus: string;
  disconnectionReason?: string;
  startTimestamp?: number;
  endTimestamp?: number;
};

async function syncLinkedTask(
  ctx: {
    db: {
      get: (id: Id<"tasks">) => Promise<{
        startedAt?: number;
        status: string;
      } | null>;
      patch: (
        id: Id<"tasks">,
        patch: Record<string, unknown>,
      ) => Promise<void>;
    };
  },
  args: IngestArgs,
): Promise<void> {
  const task = await ctx.db.get(args.taskId);
  if (!task) {
    return;
  }
  const now = Date.now();

  if (args.uiPhase === "completed") {
    const failed = args.retellCallStatus === "error";
    await ctx.db.patch(args.taskId, {
      status: failed ? "failed" : "completed",
      transcript: args.transcript.trim() ? args.transcript : undefined,
      startedAt: args.startTimestamp ?? task.startedAt ?? now,
      completedAt: args.endTimestamp ?? now,
      errorMessage: failed
        ? (args.disconnectionReason ?? "Call ended with error")
        : undefined,
    });
    return;
  }

  if (args.uiPhase === "dialing") {
    return;
  }

  if (task.status === "queued") {
    await ctx.db.patch(args.taskId, {
      status: "in_progress",
      startedAt: args.startTimestamp ?? task.startedAt ?? now,
    });
  }
}

/** @internal Apply Retell call snapshot (from API poll or webhook). */
export const ingestRetellSnapshot = internalMutation({
  args: {
    retellCallId: v.string(),
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    uiPhase: uiPhaseValidator,
    transcript: v.string(),
    retellCallStatus: v.string(),
    disconnectionReason: v.optional(v.string()),
    startTimestamp: v.optional(v.number()),
    endTimestamp: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("voiceLiveCalls")
      .withIndex("by_retellCallId", (q) => q.eq("retellCallId", args.retellCallId))
      .unique();

    const transcriptMerged = mergeRetellTranscriptChunks(
      existing?.transcript,
      args.transcript,
    );
    const ingest = { ...args, transcript: transcriptMerged };

    if (existing) {
      await ctx.db.patch(existing._id, {
        taskId: ingest.taskId,
        workerId: ingest.workerId,
        uiPhase: ingest.uiPhase,
        transcript: ingest.transcript,
        retellCallStatus: ingest.retellCallStatus,
        disconnectionReason: ingest.disconnectionReason,
        startTimestamp: ingest.startTimestamp,
        endTimestamp: ingest.endTimestamp,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("voiceLiveCalls", {
        retellCallId: ingest.retellCallId,
        taskId: ingest.taskId,
        workerId: ingest.workerId,
        uiPhase: ingest.uiPhase,
        transcript: ingest.transcript,
        retellCallStatus: ingest.retellCallStatus,
        disconnectionReason: ingest.disconnectionReason,
        startTimestamp: ingest.startTimestamp,
        endTimestamp: ingest.endTimestamp,
        createdAt: now,
        updatedAt: now,
      });
    }

    await syncLinkedTask(ctx, ingest);

    if (ingest.uiPhase === "completed") {
      let contactId: Id<"contacts"> | null = null;
      try {
        contactId = await linkOutboundVoiceTaskToContact(ctx, {
          taskId: ingest.taskId,
          workerId: ingest.workerId,
        });
      } catch {
        /* still complete call flow if CRM link fails */
      }

      const task = await ctx.db.get(ingest.taskId);
      if (task) {
        if (task.status === "failed") {
          const existingEx = await ctx.db
            .query("exceptions")
            .withIndex("by_taskId", (q) => q.eq("taskId", ingest.taskId))
            .first();
          let newExceptionId: Id<"exceptions"> | null = null;
          if (!existingEx) {
            newExceptionId = await ctx.db.insert("exceptions", {
              workerId: ingest.workerId,
              taskId: ingest.taskId,
              severity: "medium",
              category: "automation_failure",
              status: "open",
              title: "Voice task failed",
              errorMessage: task.errorMessage,
              detail: ingest.disconnectionReason,
              createdAt: Date.now(),
            });
          }
          if (newExceptionId) {
            await ctx.scheduler.runAfter(
              0,
              internal.integrationWebhooks.deliverExceptionEvent,
              { exceptionId: newExceptionId },
            );
          }
        } else if (task.transcript?.trim()) {
          const taskCaps = await ctx.db
            .query("capturedData")
            .withIndex("by_taskId", (q) => q.eq("taskId", ingest.taskId))
            .collect();
          const hasVoiceTranscript = taskCaps.some(
            (c) => c.kind === "voice_transcript",
          );
          if (!hasVoiceTranscript) {
            await ctx.db.insert("capturedData", {
              taskId: ingest.taskId,
              workerId: ingest.workerId,
              contactId: contactId ?? undefined,
              kind: "voice_transcript",
              label: "Transcript excerpt",
              payload: { text: task.transcript.slice(0, 4000) },
              capturedAt: Date.now(),
            });
          }
        }
      }

      await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
        taskId: ingest.taskId,
      });
      await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
        taskId: ingest.taskId,
      });
    }
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/liveVoiceCallActions.ts
````````````````````````````````````````````````````````````````````````

```
"use node";

import Retell from "retell-sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { mapRetellToLiveUiPhase } from "./retellCallUi";
import { normalizedRetellTranscriptFromPayload } from "./retellTranscript";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set in the Convex deployment environment.`);
  }
  return value;
}

async function pullRetellIntoConvex(
  ctx: ActionCtx,
  retellCallId: string,
): Promise<{ uiPhase: string; retellCallStatus: string }> {
  const session = await ctx.runQuery(api.liveVoiceCall.getByRetellCallId, {
    retellCallId,
  });
  if (!session) {
    throw new Error("Live call session not found.");
  }

  const retell = new Retell({ apiKey: requireEnv("RETELL_API_KEY") });
  const call = await retell.call.retrieve(retellCallId);
  const transcript = normalizedRetellTranscriptFromPayload(
    call as unknown as {
      transcript?: unknown;
      transcript_object?: unknown;
    },
  );
  const uiPhase = mapRetellToLiveUiPhase(call.call_status, transcript);

  await ctx.runMutation(internal.liveVoiceCall.ingestRetellSnapshot, {
    retellCallId,
    taskId: session.taskId,
    workerId: session.workerId,
    uiPhase,
    transcript,
    retellCallStatus: call.call_status,
    disconnectionReason: call.disconnection_reason ?? undefined,
    startTimestamp: call.start_timestamp ?? undefined,
    endTimestamp: call.end_timestamp ?? undefined,
  });

  return { uiPhase, retellCallStatus: call.call_status };
}

/** Poll Retell REST `get-call` and push transcript + status into `voiceLiveCalls`. */
export const syncRetellCallForLiveView = action({
  args: { retellCallId: v.string() },
  handler: async (ctx, { retellCallId }) => {
    return await pullRetellIntoConvex(ctx, retellCallId);
  },
});

/** End the call in Retell, then ingest the latest snapshot. */
export const hangUpRetellCall = action({
  args: { retellCallId: v.string() },
  handler: async (ctx, { retellCallId }) => {
    const retell = new Retell({ apiKey: requireEnv("RETELL_API_KEY") });
    try {
      await retell.call.stop(retellCallId);
    } catch {
      /* already ended or stop failed — still try to sync */
    }
    return await pullRetellIntoConvex(ctx, retellCallId);
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/outboundCalls.ts
````````````````````````````````````````````````````````````````````````

```
"use node";

import Retell from "retell-sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const E164 = /^\+\d{10,15}$/;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set in the Convex deployment environment.`);
  }
  return value;
}

function normalizeToE164(raw: string): string {
  const trimmed = raw.trim();
  if (E164.test(trimmed)) {
    return trimmed;
  }
  throw new Error(
    "Phone number must be in E.164 format (e.g. +14155552671).",
  );
}

type StartOutboundResult = {
  taskId: Id<"tasks">;
  retellCallId: string;
  callStatus: string;
};

/**
 * Starts an outbound Retell phone call for a worker’s agent and inserts a **voice** task with status `queued`.
 * On Retell API failure, the task is patched to `failed` with `errorMessage`.
 *
 * Env: `RETELL_API_KEY`, `RETELL_OUTBOUND_FROM_NUMBER` (E.164 caller id in your Retell account), optional `fromNumber` arg to override.
 * Worker must have `retellAgentId` (see `workerVoiceAgent.createAgentFromWorkerDescription`).
 */
export const startOutboundRetellCall = action({
  args: {
    workerId: v.id("workers"),
    /** Callee in E.164 (e.g. +14155552671). */
    toNumber: v.string(),
    /** Caller id override; defaults to `RETELL_OUTBOUND_FROM_NUMBER`. */
    fromNumber: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { workerId, toNumber, fromNumber },
  ): Promise<StartOutboundResult> => {
    const worker = await ctx.runQuery(api.workers.get, { id: workerId });
    if (!worker) {
      throw new Error("Worker not found");
    }
    if (!worker.retellAgentId?.trim()) {
      throw new Error(
        "Worker has no Retell agent id. Create one before placing calls.",
      );
    }

    const from =
      fromNumber?.trim() ||
      process.env.RETELL_OUTBOUND_FROM_NUMBER?.trim();
    if (!from) {
      throw new Error(
        "No caller number: pass fromNumber or set RETELL_OUTBOUND_FROM_NUMBER in Convex.",
      );
    }
    if (!E164.test(from)) {
      throw new Error(
        "from_number must be E.164 (e.g. +14155552671). Check RETELL_OUTBOUND_FROM_NUMBER.",
      );
    }

    const to = normalizeToE164(toNumber);

    const taskId: Id<"tasks"> = await ctx.runMutation(
      internal.tasks.insertQueuedVoiceTask,
      {
        workerId,
        triggerSource: "outbound_retell",
      },
    );

    try {
      const retell = new Retell({ apiKey: requireEnv("RETELL_API_KEY") });
      const call = await retell.call.createPhoneCall({
        from_number: from,
        to_number: to,
        override_agent_id: worker.retellAgentId,
        metadata: {
          convex_task_id: taskId,
          convex_worker_id: workerId,
        },
      });

      await ctx.runMutation(internal.callLogs.createOutboundInitiated, {
        workerId,
        taskId,
        fromNumber: from,
        toNumber: to,
        retellCallId: call.call_id,
      });

      await ctx.runMutation(internal.liveVoiceCall.createLiveSession, {
        workerId,
        taskId,
        retellCallId: call.call_id,
      });

      return {
        taskId,
        retellCallId: call.call_id,
        callStatus: call.call_status,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await ctx.runMutation(internal.tasks.markVoiceTaskDispatchFailed, {
        taskId,
        errorMessage: message,
      });
      throw err;
    }
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/retellCallUi.ts
````````````````````````````````````````````````````````````````````````

```
/**
 * UI phases for the live call dashboard (not Retell API enums).
 */
export type LiveCallUiPhase = "dialing" | "connected" | "talking" | "completed";

/** Map Retell `call_status` + transcript to a user-facing phase. */
export function mapRetellToLiveUiPhase(
  callStatus: string,
  transcript: string | null | undefined,
): LiveCallUiPhase {
  if (callStatus === "ended" || callStatus === "error") {
    return "completed";
  }
  if (callStatus === "registered" || callStatus === "not_connected") {
    return "dialing";
  }
  if (callStatus === "ongoing") {
    return (transcript ?? "").trim().length > 0 ? "talking" : "connected";
  }
  return "dialing";
}
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/retellTranscript.ts
````````````````````````````````````````````````````````````````````````

```
/**
 * Retell calls expose `transcript` (string, often only after the call ends) and/or
 * `transcript_object` (utterances during/after the call). We normalize so Convex
 * always stores a single plain-text transcript for CRM + extraction.
 */

function labelForRole(role: string | undefined): string {
  switch (role) {
    case "user":
      return "User";
    case "agent":
      return "Agent";
    case "transfer_target":
      return "Transfer";
    default:
      return "Speaker";
  }
}

/** Build "User: … / Agent: …" text from Retell `transcript_object` items. */
export function normalizedRetellTranscriptFromPayload(call: {
  transcript?: unknown;
  transcript_object?: unknown;
}): string {
  const raw = call.transcript;
  if (typeof raw === "string" && raw.trim()) {
    return raw.trim();
  }
  const obj = call.transcript_object;
  if (!Array.isArray(obj) || obj.length === 0) {
    return "";
  }
  const lines: string[] = [];
  for (const item of obj) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const u = item as { role?: string; content?: unknown };
    const content =
      typeof u.content === "string" ? u.content.trim() : "";
    if (!content) {
      continue;
    }
    lines.push(`${labelForRole(u.role)}: ${content}`);
  }
  return lines.join("\n\n");
}

/** Keep the longer transcript so a late empty API payload does not wipe streaming text. */
export function mergeRetellTranscriptChunks(
  previous: string | undefined,
  incoming: string | undefined,
): string {
  const a = (previous ?? "").trim();
  const b = (incoming ?? "").trim();
  if (!b) {
    return a;
  }
  if (!a) {
    return b;
  }
  return b.length >= a.length ? b : a;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/schema.ts
````````````````````````````````````````````````````````````````````````

```
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** JSON-style object map (string keys, arbitrary nested JSON via Convex validators). */
const jsonObject = v.record(v.string(), v.any());

const taskType = v.union(v.literal("voice"), v.literal("browser"));

const callDirection = v.union(v.literal("inbound"), v.literal("outbound"));

const exceptionSeverity = v.union(
  v.literal("low"),
  v.literal("medium"),
  v.literal("high"),
  v.literal("critical"),
);

export default defineSchema({
  workers: defineTable({
    name: v.string(),
    type: v.string(),
    status: v.string(),
    description: v.string(),
    /** Worker-specific settings (JSON object). */
    configuration: jsonObject,
    /** Retell AI voice agent id when this worker handles phone calls. */
    retellAgentId: v.optional(v.string()),
    /** Browser Use / browser automation settings (JSON object). */
    browserUseConfig: v.optional(jsonObject),
    /** Unix ms when the worker record was created. */
    createdAt: v.number(),
    /** Unix ms of last run; omitted if never run. */
    lastRun: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_type", ["type"])
    .index("by_createdAt", ["createdAt"]),

  tasks: defineTable({
    workerId: v.id("workers"),
    taskType: taskType,
    status: v.string(),
    /** What initiated the run (e.g. "schedule", "api", "manual"). */
    triggerSource: v.string(),
    /** Unix ms when execution began; omit if queued / not yet started. */
    startedAt: v.optional(v.number()),
    /** Unix ms when execution finished successfully or with error. */
    completedAt: v.optional(v.number()),
    /** Wall-clock duration in ms (often completedAt - startedAt). */
    duration: v.optional(v.number()),
    /** Estimated or billed cost in your billing currency (e.g. USD). */
    cost: v.optional(v.number()),
    /** Call / voice transcript when taskType is voice. */
    transcript: v.optional(v.string()),
    /** Failure details when status indicates error. */
    errorMessage: v.optional(v.string()),
  })
    .index("by_workerId", ["workerId"])
    .index("by_workerId_startedAt", ["workerId", "startedAt"])
    .index("by_status", ["status"])
    .index("by_taskType", ["taskType"]),

  /** Companies / accounts your workers engage with. */
  customers: defineTable({
    name: v.string(),
    domain: v.optional(v.string()),
    industry: v.optional(v.string()),
    /** e.g. prospect, active, churned */
    status: v.string(),
    planTier: v.optional(v.string()),
    notes: v.optional(v.string()),
    /** Id in external CRM if synced */
    externalId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"])
    .index("by_domain", ["domain"]),

  /** People associated with customers (leads, buyers, ops contacts). */
  contacts: defineTable({
    customerId: v.optional(v.id("customers")),
    /** Primary label in UI (often "First Last" or role). */
    displayName: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    jobTitle: v.optional(v.string()),
    /** e.g. new, qualified, meeting_set, customer */
    leadStage: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    notes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_customerId", ["customerId"])
    .index("by_email", ["email"])
    .index("by_phone", ["phone"])
    .index("by_createdAt", ["createdAt"]),

  /** One row per phone conversation tied to workers / tasks / CRM records. */
  callLogs: defineTable({
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    direction: callDirection,
    fromNumber: v.string(),
    toNumber: v.string(),
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    durationMs: v.optional(v.number()),
    /** e.g. completed, no_answer, voicemail, failed */
    disposition: v.string(),
    summary: v.optional(v.string()),
    retellCallId: v.optional(v.string()),
    recordingUrl: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_customerId_startedAt", ["customerId", "startedAt"])
    .index("by_contactId_startedAt", ["contactId", "startedAt"])
    .index("by_workerId_startedAt", ["workerId", "startedAt"])
    .index("by_taskId", ["taskId"])
    .index("by_retellCallId", ["retellCallId"]),

  /**
   * Realtime-ish view of an active Retell phone call (updated via webhooks + client poll).
   * Rows are created when an outbound test call starts; `transcript` streams from Retell.
   */
  voiceLiveCalls: defineTable({
    retellCallId: v.string(),
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    /** dialing | connected | talking | completed */
    uiPhase: v.string(),
    transcript: v.string(),
    retellCallStatus: v.string(),
    disconnectionReason: v.optional(v.string()),
    startTimestamp: v.optional(v.number()),
    endTimestamp: v.optional(v.number()),
    updatedAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_retellCallId", ["retellCallId"])
    .index("by_taskId", ["taskId"]),

  /** Structured payloads extracted during voice or browser runs (forms, APIs, parsers). */
  capturedData: defineTable({
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    /** e.g. form_fields, pricing_table, retell_tool_result, task_structured_extract */
    kind: v.string(),
    label: v.optional(v.string()),
    sourceUrl: v.optional(v.string()),
    /** LLM-extracted key facts for dashboards (plain strings). */
    structuredFields: v.optional(v.record(v.string(), v.string())),
    /** One-line outcome from structured extraction. */
    extractionSummary: v.optional(v.string()),
    payload: jsonObject,
    capturedAt: v.number(),
  })
    .index("by_taskId", ["taskId"])
    .index("by_workerId_capturedAt", ["workerId", "capturedAt"])
    .index("by_customerId_capturedAt", ["customerId", "capturedAt"])
    .index("by_contactId_capturedAt", ["contactId", "capturedAt"])
    .index("by_kind", ["kind"]),

  /** Ops issues: automation failures, escalations, data problems. */
  exceptions: defineTable({
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    contactId: v.optional(v.id("contacts")),
    customerId: v.optional(v.id("customers")),
    severity: exceptionSeverity,
    /** e.g. automation_failure, compliance, escalation, data_quality */
    category: v.string(),
    /** open, acknowledged, resolved, dismissed */
    status: v.string(),
    title: v.string(),
    detail: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
    context: v.optional(jsonObject),
    createdAt: v.number(),
    resolvedAt: v.optional(v.number()),
    resolvedBy: v.optional(v.string()),
    /** Ops: how this was handled (editable on the exception detail screen). */
    resolutionNotes: v.optional(v.string()),
  })
    .index("by_status", ["status"])
    .index("by_status_severity", ["status", "severity"])
    .index("by_workerId", ["workerId"])
    .index("by_taskId", ["taskId"])
    .index("by_customerId", ["customerId"])
    .index("by_createdAt", ["createdAt"]),

  /** Key-value workspace settings (e.g. outbound webhook URL). */
  settingsKV: defineTable({
    key: v.string(),
    value: v.string(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  /** Public-site demo runs (templates + custom scenarios). */
  demoSessions: defineTable({
    kind: v.union(v.literal("template"), v.literal("custom")),
    templateId: v.optional(v.string()),
    visitorPhone: v.optional(v.string()),
    scenarioText: v.optional(v.string()),
    workerId: v.optional(v.id("workers")),
    taskId: v.optional(v.id("tasks")),
    retellCallId: v.optional(v.string()),
    status: v.string(),
    createdAt: v.number(),
  }).index("by_createdAt", ["createdAt"]),

  /** Chatbot and marketing leads. */
  leads: defineTable({
    name: v.optional(v.string()),
    email: v.string(),
    company: v.optional(v.string()),
    intent: v.optional(v.string()),
    notes: v.optional(v.string()),
    source: v.string(),
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_email", ["email"]),

  /**
   * Streaming UI state for simulated (or future SDK) browser automation.
   * Updated stepwise while a browser task runs.
   */
  browserLiveSessions: defineTable({
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    phase: v.string(),
    currentUrl: v.optional(v.string()),
    currentTitle: v.optional(v.string()),
    /** Placeholder or CDN URL for demo screenshot frames. */
    screenshotUrl: v.optional(v.string()),
    /** Latest frame from Browser Use (preferred over screenshotUrl when set). */
    screenshotStorageId: v.optional(v.id("_storage")),
    stepNumber: v.optional(v.number()),
    agentThinking: v.optional(v.string()),
    agentEvalPreviousGoal: v.optional(v.string()),
    agentMemory: v.optional(v.string()),
    agentNextGoal: v.optional(v.string()),
    interactionSummary: v.optional(v.string()),
    /** Short human-readable line: what the browser is doing now. */
    actionLine: v.optional(v.string()),
    log: v.string(),
    updatedAt: v.number(),
    createdAt: v.number(),
  }).index("by_taskId", ["taskId"]),
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/settings.ts
````````````````````````````````````````````````````````````````````````

```
import { internalQuery, mutation, query } from "./_generated/server";
import { v } from "convex/values";

const WEBHOOK_KEY = "outbound_webhook_url";

export const getOutboundWebhookUrl = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_KEY))
      .unique();
    return row?.value ?? "";
  },
});

export const getOutboundWebhookUrlInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_KEY))
      .unique();
    return row?.value?.trim() || null;
  },
});

export const setOutboundWebhookUrl = mutation({
  args: { url: v.string() },
  handler: async (ctx, { url }) => {
    const trimmed = url.trim();
    const now = Date.now();
    const existing = await ctx.db
      .query("settingsKV")
      .withIndex("by_key", (q) => q.eq("key", WEBHOOK_KEY))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { value: trimmed, updatedAt: now });
      return;
    }
    await ctx.db.insert("settingsKV", {
      key: WEBHOOK_KEY,
      value: trimmed,
      updatedAt: now,
    });
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/tasks.ts
````````````````````````````````````````````````````````````````````````

```
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

const taskTypeValidator = v.union(v.literal("voice"), v.literal("browser"));

/** Single task by id. */
export const get = query({
  args: { id: v.id("tasks") },
  handler: async (ctx, { id }) => {
    return await ctx.db.get(id);
  },
});

/** Tasks for one worker, newest by startedAt when present (desc). */
export const listByWorker = query({
  args: { workerId: v.id("workers") },
  handler: async (ctx, { workerId }) => {
    return await ctx.db
      .query("tasks")
      .withIndex("by_workerId_startedAt", (q) => q.eq("workerId", workerId))
      .order("desc")
      .collect();
  },
});

/** Recent tasks across all workers (for dashboard). */
export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 50, 200);
    return await ctx.db.query("tasks").order("desc").take(take);
  },
});

/** Tasks with resolved worker name for dashboard tables (optional filters). */
export const listWithWorkers = query({
  args: {
    limit: v.optional(v.number()),
    workerId: v.optional(v.id("workers")),
    /** Case-insensitive substring match on `status`. */
    statusContains: v.optional(v.string()),
    /** Inclusive start of range (ms) on effective start time. */
    dateFrom: v.optional(v.number()),
    /** Inclusive end of range (ms) on effective start time. */
    dateTo: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const maxResults = Math.min(args.limit ?? 200, 400);
    const poolSize = Math.min(maxResults * 10, 2500);

    let tasks =
      args.workerId !== undefined
        ? await ctx.db
            .query("tasks")
            .withIndex("by_workerId", (q) => q.eq("workerId", args.workerId!))
            .order("desc")
            .take(poolSize)
        : await ctx.db.query("tasks").order("desc").take(poolSize);

    let dateFrom = args.dateFrom;
    let dateTo = args.dateTo;
    if (
      dateFrom !== undefined &&
      dateTo !== undefined &&
      dateFrom > dateTo
    ) {
      const swap = dateFrom;
      dateFrom = dateTo;
      dateTo = swap;
    }

    const statusNeedle = args.statusContains?.trim().toLowerCase();

    const filtered = tasks.filter((t) => {
      if (statusNeedle && !t.status.toLowerCase().includes(statusNeedle)) {
        return false;
      }
      const started = t.startedAt ?? t._creationTime;
      if (dateFrom !== undefined && started < dateFrom) {
        return false;
      }
      if (dateTo !== undefined && started > dateTo) {
        return false;
      }
      return true;
    });

    const slice = filtered.slice(0, maxResults);

    return await Promise.all(
      slice.map(async (task) => {
        const worker = await ctx.db.get(task.workerId);
        return {
          ...task,
          workerName: worker?.name ?? "Unknown worker",
        };
      }),
    );
  },
});

/** Captured rows + exceptions for expandable task row UI. */
export const expansionData = query({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const captured = await ctx.db
      .query("capturedData")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .collect();

    const exceptions = await ctx.db
      .query("exceptions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .collect();

    return { captured, exceptions };
  },
});

/** @internal Voice task in "queued" state before Retell accepts the outbound call. */
export const insertQueuedVoiceTask = internalMutation({
  args: {
    workerId: v.id("workers"),
    triggerSource: v.string(),
  },
  handler: async (ctx, { workerId, triggerSource }) => {
    const worker = await ctx.db.get(workerId);
    if (!worker) {
      throw new Error("Worker not found");
    }
    return await ctx.db.insert("tasks", {
      workerId,
      taskType: "voice",
      status: "queued",
      triggerSource,
    });
  },
});

/** @internal If Retell rejects the call request, mark the task failed so it does not stay orphaned as queued. */
export const markVoiceTaskDispatchFailed = internalMutation({
  args: {
    taskId: v.id("tasks"),
    errorMessage: v.string(),
  },
  handler: async (ctx, { taskId, errorMessage }) => {
    const task = await ctx.db.get(taskId);
    if (!task) {
      return;
    }
    await ctx.db.patch(taskId, {
      status: "failed",
      errorMessage,
      completedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
      taskId,
    });
    await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
      taskId,
    });
  },
});

/** @internal Browser automation task (Browser Use) — created in `in_progress`. */
export const insertBrowserRunTask = internalMutation({
  args: {
    workerId: v.id("workers"),
    triggerSource: v.string(),
  },
  handler: async (ctx, { workerId, triggerSource }) => {
    const worker = await ctx.db.get(workerId);
    if (!worker) {
      throw new Error("Worker not found");
    }
    const now = Date.now();
    return await ctx.db.insert("tasks", {
      workerId,
      taskType: "browser",
      status: "in_progress",
      triggerSource,
      startedAt: now,
    });
  },
});

/** @internal Finalize browser task after Browser Use returns. */
export const finishBrowserRunTask = internalMutation({
  args: {
    taskId: v.id("tasks"),
    status: v.string(),
    errorMessage: v.optional(v.string()),
    transcript: v.optional(v.string()),
  },
  handler: async (ctx, { taskId, status, errorMessage, transcript }) => {
    const task = await ctx.db.get(taskId);
    if (!task) {
      return;
    }
    const now = Date.now();
    await ctx.db.patch(taskId, {
      status,
      completedAt: now,
      duration:
        task.startedAt !== undefined ? now - task.startedAt : undefined,
      errorMessage,
      transcript,
    });
    if (status === "completed" || status === "failed") {
      await ctx.db.patch(task.workerId, { lastRun: now });
      await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
        taskId,
      });
    }
  },
});

export const create = mutation({
  args: {
    workerId: v.id("workers"),
    taskType: taskTypeValidator,
    status: v.string(),
    triggerSource: v.string(),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    duration: v.optional(v.number()),
    cost: v.optional(v.number()),
    transcript: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const worker = await ctx.db.get(args.workerId);
    if (!worker) {
      throw new Error("Worker not found");
    }
    return await ctx.db.insert("tasks", args);
  },
});

/** Minimal task rows for dashboard toast notifications (live subscription). */
export const watchListForToasts = query({
  args: {},
  handler: async (ctx) => {
    const tasks = await ctx.db.query("tasks").order("desc").take(50);
    return await Promise.all(
      tasks.map(async (t) => {
        const worker = await ctx.db.get(t.workerId);
        return {
          _id: t._id,
          status: t.status,
          taskType: t.taskType,
          startedAt: t.startedAt,
          completedAt: t.completedAt,
          errorMessage: t.errorMessage,
          workerName: worker?.name ?? "Unknown worker",
        };
      }),
    );
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/taskStructuredExtract.ts
````````````````````````````````````````````````````````````````````````

```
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
    const voiceLive = await ctx.runQuery(api.liveVoiceCall.getByTaskId, {
      taskId,
    });
    const expansion = await ctx.runQuery(api.tasks.expansionData, { taskId });
    const captured = expansion.captured.filter(
      (c) => c.kind !== "task_structured_extract",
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
- Do NOT copy bracketed placeholders from a worker prompt (e.g. [Patient's Full Name]); only use text the user or agent actually said in the transcript.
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
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/tsconfig.json
````````````````````````````````````````````````````````````````````````

```
{
  "extends": "../tsconfig.json",
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "noEmit": true,
    "strict": true,
    "skipLibCheck": true,
    "isolatedModules": true
  },
  "include": ["./**/*"]
}
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/voiceCrmLink.ts
````````````````````````````````````````````````````````````````````````

```
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/**
 * When an outbound voice call completes, ensure a Contact exists for the callee
 * (`toNumber`), link the call log, and attach all `capturedData` for the task
 * so /crm and contacts views reflect "after the call" state.
 */
export async function linkOutboundVoiceTaskToContact(
  ctx: MutationCtx,
  args: {
    taskId: Id<"tasks">;
    workerId: Id<"workers">;
  },
): Promise<Id<"contacts"> | null> {
  const log = await ctx.db
    .query("callLogs")
    .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
    .first();

  if (!log || log.direction !== "outbound") {
    return null;
  }

  const phone = log.toNumber.trim();
  if (!phone) {
    return null;
  }

  const worker = await ctx.db.get(args.workerId);
  const cfg =
    worker?.configuration && typeof worker.configuration === "object"
      ? (worker.configuration as Record<string, unknown>)
      : {};
  const isDemo = cfg.demo === true;

  let contact = await ctx.db
    .query("contacts")
    .withIndex("by_phone", (q) => q.eq("phone", phone))
    .first();

  const now = Date.now();
  if (!contact) {
    const displayName = isDemo
      ? `Demo · ${phone}`
      : `Caller ${phone}`;
    const id = await ctx.db.insert("contacts", {
      displayName,
      phone,
      leadStage: "reached",
      notes: isDemo
        ? "Created from Actualizer voice demo; captures sync after the call ends."
        : "Created automatically from an outbound voice task.",
      tags: isDemo ? ["actualizer_demo"] : undefined,
      createdAt: now,
      updatedAt: now,
    });
    contact = await ctx.db.get(id);
  } else {
    await ctx.db.patch(contact._id, { updatedAt: now });
  }

  if (!contact) {
    return null;
  }

  if (log.contactId !== contact._id) {
    await ctx.db.patch(log._id, {
      contactId: contact._id,
      workerId: args.workerId,
    });
  }

  const captures = await ctx.db
    .query("capturedData")
    .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
    .collect();
  for (const c of captures) {
    if (!c.contactId) {
      await ctx.db.patch(c._id, { contactId: contact._id });
    }
  }

  return contact._id;
}
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/workerBrowserAgent.ts
````````````````````````````````````````````````````````````````````````

```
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
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/workers.ts
````````````````````````````````````````````````````````````````````````

```
import { internalMutation, mutation, query } from "./_generated/server";
import { v } from "convex/values";

const jsonObject = v.record(v.string(), v.any());

function startOfUtcDay(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function isInUtcDay(ts: number, dayStart: number): boolean {
  const dayEnd = dayStart + 86400000;
  return ts >= dayStart && ts < dayEnd;
}

/** List workers (most recently created first). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("workers")
      .withIndex("by_createdAt")
      .order("desc")
      .collect();
  },
});

/** Single worker by id; `null` if missing. */
export const get = query({
  args: { id: v.id("workers") },
  handler: async (ctx, { id }) => {
    return await ctx.db.get(id);
  },
});

/** Workers with task counts today and same-day success rate (finished tasks only). */
export const listWithStats = query({
  args: {},
  handler: async (ctx) => {
    const dayStart = startOfUtcDay(Date.now());
    const workerDocs = await ctx.db
      .query("workers")
      .withIndex("by_createdAt")
      .order("desc")
      .collect();

    const out: Array<{
      worker: (typeof workerDocs)[number];
      tasksToday: number;
      successRatePercent: number | null;
    }> = [];

    for (const worker of workerDocs) {
      const tasks = await ctx.db
        .query("tasks")
        .withIndex("by_workerId", (q) => q.eq("workerId", worker._id))
        .collect();

      let tasksToday = 0;
      for (const t of tasks) {
        const t0 = t.startedAt ?? t._creationTime;
        if (isInUtcDay(t0, dayStart)) tasksToday += 1;
      }

      let finishedToday = 0;
      let succeededToday = 0;
      for (const t of tasks) {
        if (
          t.completedAt === undefined ||
          !isInUtcDay(t.completedAt, dayStart)
        ) {
          continue;
        }
        finishedToday += 1;
        const st = t.status.toLowerCase();
        const isFail =
          st === "failed" ||
          st === "error" ||
          st === "cancelled" ||
          st === "canceled" ||
          Boolean(t.errorMessage);
        if (!isFail) succeededToday += 1;
      }

      const successRatePercent =
        finishedToday === 0
          ? null
          : Math.round((succeededToday / finishedToday) * 100);

      out.push({ worker, tasksToday, successRatePercent });
    }

    return out;
  },
});

/** Set Retell voice agent id after provisioning (internal — use `workerVoiceAgent` action). */
export const setRetellAgentId = internalMutation({
  args: {
    workerId: v.id("workers"),
    retellAgentId: v.string(),
  },
  handler: async (ctx, { workerId, retellAgentId }) => {
    const worker = await ctx.db.get(workerId);
    if (!worker) {
      throw new Error("Worker not found");
    }
    await ctx.db.patch(workerId, { retellAgentId });
  },
});

export const setBrowserCompiledSteps = internalMutation({
  args: {
    workerId: v.id("workers"),
    compiledSteps: v.any(),
  },
  handler: async (ctx, { workerId, compiledSteps }) => {
    const w = await ctx.db.get(workerId);
    if (!w) {
      throw new Error("Worker not found");
    }
    const prev = w.browserUseConfig ?? {};
    await ctx.db.patch(workerId, {
      browserUseConfig: {
        ...prev,
        compiledSteps,
        compiledAt: Date.now(),
      },
    });
  },
});

/** Create a worker row (e.g. from dashboard onboarding). */
export const create = mutation({
  args: {
    name: v.string(),
    type: v.string(),
    status: v.string(),
    description: v.string(),
    configuration: jsonObject,
    retellAgentId: v.optional(v.string()),
    browserUseConfig: v.optional(jsonObject),
  },
  handler: async (ctx, args) => {
    const createdAt = Date.now();
    return await ctx.db.insert("workers", {
      ...args,
      createdAt,
    });
  },
});

/** Update browser worker natural-language task brief (Configuration tab). */
export const updateBrowserTaskBrief = mutation({
  args: {
    id: v.id("workers"),
    naturalLanguageTask: v.string(),
  },
  handler: async (ctx, { id, naturalLanguageTask }) => {
    const w = await ctx.db.get(id);
    if (!w) {
      throw new Error("Worker not found");
    }
    const prev = w.browserUseConfig ?? {};
    await ctx.db.patch(id, {
      browserUseConfig: {
        ...prev,
        naturalLanguageTask: naturalLanguageTask.trim(),
      },
    });
  },
});
```


````````````````````````````````````````````````````````````````````````
## FILE: convex/workerVoiceAgent.ts
````````````````````````````````````````````````````````````````````````

```
"use node";

import Anthropic from "@anthropic-ai/sdk";
import Retell from "retell-sdk";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";

const DEFAULT_RETELL_VOICE = "retell-Cimo";
const DEFAULT_CLAUDE_MODEL = "claude-sonnet-4-20250514";

const CLAUDE_SYSTEM = `You are assisting an ops platform that builds Retell AI phone agents.
Given a worker's plain-English job description, produce configuration for Retell's "Retell LLM" response engine.

Return ONLY a single JSON object (no markdown fences, no commentary) with:
- "general_prompt" (string, required): the full system prompt Retell will use for the voice agent. Include role, goals, tone, what to collect or explain, compliance-safe behavior, and when to end or escalate. Be specific and actionable.
- "begin_message" (string, optional): one short opening line the agent should speak first (under ~200 characters). Omit if the description says the agent should wait for the caller.`;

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
    const model =
      process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_CLAUDE_MODEL;
    const voiceId =
      process.env.RETELL_DEFAULT_VOICE_ID?.trim() || DEFAULT_RETELL_VOICE;

    const anthropic = new Anthropic({ apiKey: anthropicKey });
    const userPayload = {
      workerName: worker.name,
      workerType: worker.type,
      description,
    };

    const msg = await anthropic.messages.create({
      model,
      max_tokens: 4096,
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
```


````````````````````````````````````````````````````````````````````````
## FILE: lib/browser-automation-task.ts
````````````````````````````````````````````````````````````````````````

```
import type { Doc } from "@/convex/_generated/dataModel";

/** Task string for Browser Use: compiled `agentTask` when present, else saved plain-English brief. */
export function browserAutomationTaskDescription(
  worker: Doc<"workers"> | null | undefined,
): string {
  if (!worker) return "";
  const cfg = worker.browserUseConfig;
  const compiled = cfg?.compiledSteps;
  if (compiled && typeof compiled === "object" && compiled !== null) {
    const at = (compiled as { agentTask?: unknown }).agentTask;
    if (typeof at === "string" && at.trim()) {
      return at.trim();
    }
  }
  const brief = cfg?.naturalLanguageTask;
  if (typeof brief === "string" && brief.trim()) {
    return brief.trim();
  }
  return "";
}

/**
 * For on-demand runs (e.g. workers grid): use saved browser config, else a short smoke task
 * derived from the worker description.
 */
export function browserQuickRunTaskDescription(
  worker: Doc<"workers"> | null | undefined,
): string {
  const saved = browserAutomationTaskDescription(worker);
  if (saved) return saved;
  const desc = worker?.description?.trim();
  if (desc) {
    return [
      "Smoke test: open a public page relevant to the worker's purpose, confirm it loads, return the page title and URL as JSON {\"title\",\"url\"}.",
      "",
      `Worker purpose: ${desc.slice(0, 1500)}`,
    ].join("\n");
  }
  return "";
}
```


````````````````````````````````````````````````````````````````````````
## FILE: lib/convex-server.ts
````````````````````````````````````````````````````````````````````````

```
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";

export function convexServer(): ConvexHttpClient {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url?.trim()) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL is not configured.");
  }
  return new ConvexHttpClient(url);
}
```


````````````````````````````````````````````````````````````````````````
## FILE: lib/page-metadata.ts
````````````````````````````````````````````````````````````````````````

```
import type { Metadata } from "next";

import {
  DEFAULT_DESCRIPTION,
  DEFAULT_KEYWORDS,
  getSiteOrigin,
  SITE_NAME,
  TAGLINE,
} from "@/lib/site-config";

type PublicPageMetaOptions = {
  /** Short title segment (becomes `Title · Actualizer` when root template applies). */
  title: string;
  description?: string;
  /** Path only, e.g. `/pricing` */
  path: string;
  noIndex?: boolean;
};

/** Home uses an absolute title so the root `%s · …` template does not double the product name. */
export function homePageMetadata(): Metadata {
  const title = `${SITE_NAME} — ${TAGLINE}`;
  const url = `${getSiteOrigin()}/`;
  return {
    title: { absolute: title },
    description: DEFAULT_DESCRIPTION,
    keywords: DEFAULT_KEYWORDS,
    openGraph: {
      title,
      description: DEFAULT_DESCRIPTION,
      url,
      siteName: SITE_NAME,
      locale: "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: DEFAULT_DESCRIPTION,
    },
  };
}

export function publicPageMeta({
  title,
  description = DEFAULT_DESCRIPTION,
  path,
  noIndex = false,
}: PublicPageMetaOptions): Metadata {
  const origin = getSiteOrigin();
  const url = `${origin}${path}`;
  return {
    title,
    description,
    keywords: [...new Set([...DEFAULT_KEYWORDS, title, SITE_NAME])],
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true },
    openGraph: {
      title: `${title} · ${SITE_NAME}`,
      description,
      url,
      siteName: SITE_NAME,
      locale: "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} · ${SITE_NAME}`,
      description,
    },
  };
}
```


````````````````````````````````````````````````````````````````````````
## FILE: lib/retell.ts
````````````````````````````````````````````````````````````````````````

```
import Retell from "retell-sdk";

/**
 * Returns a configured Retell API client.
 * Use only from server-side code (Route Handlers, Server Actions, Convex `action`s).
 * Do not import from client components — the API key must never ship to the browser.
 */
export function getRetellClient(): Retell {
  const apiKey = process.env.RETELL_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "RETELL_API_KEY is not set. Add it to .env.local for Next.js and set the same variable in the Convex dashboard for Node actions.",
    );
  }
  return new Retell({ apiKey });
}
```


````````````````````````````````````````````````````````````````````````
## FILE: lib/site-config.ts
````````````````````````````````````````````````````````````````````````

```
/** Canonical marketing URL (no trailing slash). */
export function getSiteOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ?? "https://actualizer.app"
  ).replace(/\/$/, "");
}

export const SITE_NAME = "Actualizer";

export const TAGLINE = "Hire Virtual Workers";

export const DEFAULT_DESCRIPTION =
  "AI workers that place calls and run browser tasks—with transcripts, captured data, and integrations your ops team can trust.";

export const DEFAULT_KEYWORDS = [
  "AI voice agents",
  "phone automation",
  "browser automation",
  "virtual workers",
  "Retell",
  "healthcare intake",
  "operations automation",
  "Actualizer",
];
```


````````````````````````````````````````````````````````````````````````
## FILE: lib/status-badge.ts
````````````````````````````````````````````````````````````````````````

```
import { cn } from "@/lib/utils";

export type StatusTone =
  | "completed"
  | "in_progress"
  | "failed"
  | "queued"
  | "neutral";

/** Map free-form status strings to a display tone. */
export function resolveStatusTone(status: string): StatusTone {
  const s = status.toLowerCase().trim();

  if (
    /\b(fail|failed|failure|error|errored)\b/.test(s) ||
    s === "error"
  ) {
    return "failed";
  }

  if (
    /\b(completed?|succeeded|success|done)\b/.test(s) ||
    s === "ok"
  ) {
    return "completed";
  }

  if (
    /\b(queued|queue|pending|scheduled|waiting|idle|draft)\b/.test(s) ||
    s === "paused" ||
    s === "pause" ||
    s === "stopped" ||
    s === "cancelled" ||
    s === "canceled"
  ) {
    return "queued";
  }

  if (
    /\b(running|in_progress|active|busy|processing|live)\b/.test(s) ||
    s.includes("in progress") ||
    /\bprogress\b/.test(s)
  ) {
    return "in_progress";
  }

  return "neutral";
}

/** True when status should show as actively running (e.g. Live indicator on tasks). */
export function isInProgressStatus(status: string): boolean {
  return resolveStatusTone(status) === "in_progress";
}

/** Background / border / text only (no layout). */
export function statusBadgeSurfaceClass(tone: StatusTone): string {
  switch (tone) {
    case "completed":
      return "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400";
    case "in_progress":
      return "border-amber-500/40 bg-amber-500/12 text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300";
    case "failed":
      return "border-destructive/35 bg-destructive/12 text-destructive";
    case "queued":
      return "border-border bg-muted text-muted-foreground";
    case "neutral":
    default:
      return "border-border bg-muted/80 text-foreground";
  }
}

export function statusBadgeSurfaceClassFromStatus(status: string): string {
  return statusBadgeSurfaceClass(resolveStatusTone(status));
}

/**
 * Standard status pill (uppercase label). Use everywhere task/worker status is shown.
 */
export function statusBadgeClassName(status: string) {
  return cn(
    "inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide",
    statusBadgeSurfaceClassFromStatus(status),
  );
}
```


````````````````````````````````````````````````````````````````````````
## FILE: lib/utils.ts
````````````````````````````````````````````````````````````````````````

```
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
```


````````````````````````````````````````````````````````````````````````
## FILE: lib/worker-templates.ts
````````````````````````````````````````````````````````````````````````

```
export type WorkerTemplateId =
  | "intake_coordinator"
  | "scheduling_assistant"
  | "insurance_verifier"
  | "quality_assurance_caller"
  | "billing_confirmer";

export type WorkerTemplate = {
  id: WorkerTemplateId;
  name: string;
  type: "voice" | "browser";
  /** Shown in the UI and stored as worker.description */
  description: string;
  /** Deep-merged into worker.configuration after channel defaults */
  starterConfiguration: Record<string, unknown>;
  /** Browser only: merged into browserUseConfig (naturalLanguageTask, hints, etc.) */
  browserUseConfig?: Record<string, unknown>;
  /** Shown on the marketing demo preview for browser templates */
  demoWalkthroughBullets?: string[];
};

export const WORKER_TEMPLATES: WorkerTemplate[] = [
  {
    id: "intake_coordinator",
    name: "Intake Coordinator",
    type: "voice",
    description:
      "Outbound voice agent for new leads (homecare, home health, or similar). Confirms identity and callback number, captures care needs and urgency, notes payer type (insurance/self-pay/LTC), and records preferred visit windows. Closes with a concise verbal summary your team can paste into the EMR intake form.",
    starterConfiguration: {
      role: "intake_coordinator",
      objectives: [
        "Verify name and best callback number",
        "Capture reason for inquiry and care needs",
        "Record payer or funding type if offered",
        "Offer preferred times for a clinician or coordinator follow-up",
      ],
      successCriteria:
        "Caller confirms accuracy of details; any red-flag symptoms routed for urgent escalation per your protocol.",
      handoffFormat:
        "End with: one-sentence chief concern, payer, preferred window, and confirmed phone.",
    },
  },
  {
    id: "scheduling_assistant",
    name: "Scheduling Assistant",
    type: "browser",
    description:
      "Browser automation worker that operates your scheduling or EHR portal: sign in (or use an already-open session), search for slots that match patient and provider constraints, book the appointment, and capture confirmation details for the chart or CRM.",
    starterConfiguration: {
      role: "scheduling_assistant",
      primarySystems: ["scheduling_portal", "ehr_optional"],
      complianceNote:
        "Use only test/staging environments until credentials and BAA are approved for production.",
    },
    browserUseConfig: {
      naturalLanguageTask: [
        "Using the organization's scheduling application (use a staging URL if production access is not configured):",
        "1) Navigate to appointment search for the correct clinic or provider group.",
        "2) Apply filters for modality, provider if specified, and the patient's preferred dates/times.",
        "3) Book the first valid slot that matches constraints; if none, report the next three available alternatives.",
        "4) Capture on-screen: confirmation ID, date/time, location or telehealth link, and any copay or prep instructions.",
        "5) Return a final JSON object: { confirmationId, startIso, endIso, location, providerName, copayNotes, errors? }.",
      ].join("\n"),
    },
    demoWalkthroughBullets: [
      "Multi-step EHR-style flow: SSO tenant, facility context, patient MRN validation",
      "Filter-grade slot search with conflict detection and ranked alternatives",
      "Structured booking artifact (confirmation id, ISO times, copay) pushed to captured data",
      "Agent reasoning + tool JSON stream in the live view (simulated Browser Use telemetry)",
    ],
  },
  {
    id: "insurance_verifier",
    name: "Insurance Verifier",
    type: "voice",
    description:
      "Calls payer lines or uses IVR flows to verify eligibility and benefits for a scheduled or pending service. Collects member ID, group, plan type, copay/deductible where read back, authorization or referral requirements, and payer reference numbers for the billing team.",
    starterConfiguration: {
      role: "insurance_verifier",
      objectives: [
        "Confirm member is active for date of service",
        "Capture copay, deductible remaining, and out-of-pocket when provided",
        "Determine if prior authorization or referral is required",
        "Record payer rep name/id and call reference number when offered",
      ],
      dataToReadBack:
        "Always repeat reference numbers and coverage limits digit-by-digit or clarify spelling when unsure.",
    },
  },
  {
    id: "quality_assurance_caller",
    name: "Quality Assurance Caller",
    type: "voice",
    description:
      "Post-visit or post-delivery satisfaction survey calls. Greets the contact, explains the short survey, collects Likert ratings for key experience questions, invites brief free-text feedback, and flags scores below threshold for supervisor callback.",
    starterConfiguration: {
      role: "quality_assurance_caller",
      surveyDefaults: {
        scale: "1-5",
        themes: ["overall_satisfaction", "staff_communication", "timeliness", "would_recommend"],
      },
      escalationRule:
        "If any score is 2 or below (or equivalent), offer a callback from a human lead and note best callback time.",
      closing:
        "Thank the respondent; confirm whether feedback may be used internally for training (if your policy allows).",
    },
  },
  {
    id: "billing_confirmer",
    name: "Billing Confirmer",
    type: "voice",
    description:
      "Pre-invoice confirmation calls for patients or guarantors. Verifies mailing and email on file, explains upcoming balance or payment plan options, confirms card-on-file or autopay plan appetite, and documents disputes, hardship flags, or requests for itemized bills for AR follow-up.",
    starterConfiguration: {
      role: "billing_confirmer",
      objectives: [
        "Verify identity and relationship to patient if guarantor",
        "Confirm billing address and best email for statements",
        "Present balance or installment plan options per script",
        "Log consent, decline, or dispute with clear next steps",
      ],
      complianceTone:
        "Stay factual and neutral; do not collect full card numbers on an unsecured line—direct to portal or compliant capture per your PCI policy.",
    },
  },
];

export function getTemplateById(id: string): WorkerTemplate | undefined {
  return WORKER_TEMPLATES.find((t) => t.id === id);
}
```


````````````````````````````````````````````````````````````````````````
## FILE: next-env.d.ts
````````````````````````````````````````````````````````````````````````

```
/// <reference types="next" />
/// <reference types="next/image-types/global" />
import "./.next/types/routes.d.ts";

// NOTE: This file should not be edited
// see https://nextjs.org/docs/app/api-reference/config/typescript for more information.
```


````````````````````````````````````````````````````````````````````````
## FILE: next.config.ts
````````````````````````````````````````````````````````````````````````

```
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/workers/:id",
        destination: "/dashboard/workers/:id",
      },
    ];
  },
};

export default nextConfig;
```


````````````````````````````````````````````````````````````````````````
## FILE: package.json
````````````````````````````````````````````````````````````````````````

```
{
  "name": "virtual-worker-platform",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "dev:with-convex": "convex dev --start \"next dev\"",
    "convex:dev": "convex dev",
    "convex:env:push": "node scripts/sync-env-to-convex.mjs",
    "build": "next build",
    "start": "next start",
    "lint": "eslint",
    "review:bundle": "node scripts/build-review-bundle.mjs"
  },
  "dependencies": {
    "@anthropic-ai/sdk": "^0.91.1",
    "@base-ui/react": "^1.4.1",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "convex": "^1.36.1",
    "lucide-react": "^1.14.0",
    "next": "16.2.4",
    "react": "19.2.4",
    "react-dom": "19.2.4",
    "recharts": "^2.15.4",
    "retell-sdk": "^5.18.0",
    "shadcn": "^4.6.0",
    "sonner": "^2.0.7",
    "tailwind-merge": "^3.5.0",
    "tw-animate-css": "^1.4.0"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "^4",
    "@types/node": "^20",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "eslint": "^9",
    "eslint-config-next": "16.2.4",
    "tailwindcss": "^4",
    "typescript": "^5"
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: README.md
````````````````````````````````````````````````````````````````````````

```
# AI Virtual Workers Platform

Product-facing app (**Actualizer**): AI workers that run **voice** calls (Retell) and **browser** automation (Browser Use), with a Convex backend for realtime tasks, transcripts, and captured data.

**Repository:** [github.com/Belchonen123/Ai-Virtual-Workers-Platform](https://github.com/Belchonen123/Ai-Virtual-Workers-Platform)

## Stack

- **Frontend:** Next.js 16 (App Router), React 19, Tailwind CSS
- **Backend:** [Convex](https://convex.dev) (queries, mutations, actions, HTTP routes)
- **Voice:** [Retell AI](https://retellai.com) outbound/inbound agents
- **LLM:** Anthropic (Convex actions + optional Next.js marketing chat)
- **Browser automation:** Self-hosted runner under `services/browser-use-runner` (see that folder’s README)

## Prerequisites

- Node.js 20+
- npm
- Convex account (`npx convex dev` links this project to a dev deployment)
- API keys as described in `.env.example`

## Quick start

```bash
npm install
cp .env.example .env.local
# Edit .env.local: Convex URLs, ANTHROPIC_API_KEY, RETELL_API_KEY,
# RETELL_OUTBOUND_FROM_NUMBER (E.164 caller ID from Retell), etc.

# Push server-side secrets from .env.local to your Convex deployment:
npm run convex:env:push

# Convex + Next together (recommended for local dev):
npm run dev:with-convex
```

Open [http://localhost:3000](http://localhost:3000). The dashboard lives under `/dashboard`; public marketing and demo flows use the main routes (`/demo`, `/pricing`, etc.).

## Scripts

| Command | Purpose |
| -------- | ------- |
| `npm run dev` | Next.js only |
| `npm run convex:dev` | Convex codegen/watch only |
| `npm run dev:with-convex` | Convex + Next in one process |
| `npm run convex:env:push` | Sync selected vars from `.env.local` → Convex |
| `npm run build` | Production build |
| `npm run lint` | ESLint |

## Environment notes

- **Never commit** `.env.local` or `.env.convex.local` — they are gitignored.
- Use **`.env.example`** (and **`.env.convex.example`**) as templates.
- Voice outbound calls require **`RETELL_OUTBOUND_FROM_NUMBER`** on the Convex deployment (not only in Next.js).

## Repo layout (high level)

| Path | Role |
| ---- | ---- |
| `app/` | Next.js routes (marketing, dashboard, API routes) |
| `convex/` | Schema, functions, Retell webhooks, Browser Use hooks |
| `components/` | UI (marketing, dashboard, demo) |
| `lib/` | Shared helpers, site config, templates |
| `services/browser-use-runner/` | Optional Node runner for browser automation |

## Deploy

- **Vercel (monorepo):** Root **`vercel.json`** declares **`experimentalServices`**: Next.js at `/` and **`browser-use-runner`** under **`/_browser-use-runner`**. Redeploy/import after committing that file. Set Convex **`BROWSER_USE_RUNNER_URL`** to the full runner endpoint (include **`/run`**), e.g. `https://<your-deployment>.vercel.app/_browser-use-runner/run`, plus **`BROWSER_USE_RUNNER_SECRET`** on both Convex and the runner. The runner uses Playwright/Chromium; if Vercel’s runner service fails to build or run, host **`services/browser-use-runner`** separately (e.g. Fly.io — see that folder’s README).
- **Next.js:** Any Node host; set `NEXT_PUBLIC_*` and server env vars per `.env.example`.
- **Convex:** `npx convex deploy` for production (after configuring prod deployment and secrets in the Convex dashboard).

## License

Private project unless otherwise noted.
```


````````````````````````````````````````````````````````````````````````
## FILE: services/browser-use-runner/package.json
````````````````````````````````````````````````````````````````````````

```
{
  "name": "browser-use-runner",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "engines": {
    "node": ">=20.10"
  },
  "scripts": {
    "start": "node server.mjs",
    "healthcheck": "node -e \"const p=process.env.PORT||8080;fetch('http://127.0.0.1:'+p+'/healthz').then(r=>r.json()).then(j=>process.exit(j.ok?0:1)).catch(()=>process.exit(1))\"",
    "postinstall": "npx playwright install chromium"
  },
  "dependencies": {
    "browser-use": "0.6.0"
  }
}
```


````````````````````````````````````````````````````````````````````````
## FILE: services/browser-use-runner/README.md
````````````````````````````````````````````````````````````````````````

```
# Browser Use runner (Convex sidecar)

HTTP service wrapping [`browser-use`](https://www.npmjs.com/package/browser-use) **v0.6.0** (TypeScript + Playwright). Convex posts automation jobs to **`POST /run`** using `BROWSER_USE_RUNNER_URL` (must be the **full URL**, including `/run`).

## Routes

- **`GET /healthz`** — `{ "ok": true }`
- **`POST /run`** — JSON body; header **`X-Runner-Secret`** must equal `BROWSER_USE_RUNNER_SECRET`

## Local development

From this directory:

```bash
npm install && npm start
```

Requires **`ANTHROPIC_API_KEY`** and **`BROWSER_USE_RUNNER_SECRET`** in the environment (optional **`PORT`**, default **8080**). The `postinstall` script installs Chromium for local dev; the Docker image skips that via `npm install --ignore-scripts`.

### Smoke tests (`curl`)

**Health:**

```bash
curl -sS http://127.0.0.1:8080/healthz
```

Expect JSON with `"ok": true`.

**Run a short task:**

```bash
curl -sS -X POST http://127.0.0.1:8080/run \
  -H "Content-Type: application/json" \
  -H "X-Runner-Secret: your-long-random-string" \
  -d '{"taskDescription":"Open https://example.com and read the main heading.","maxSteps":8,"headless":true}'
```

Or use **`npm run healthcheck`** (hits `/healthz` on `PORT` or 8080).

## Environment variables

These names show up across **Convex** and the **runner** (e.g. Fly.io):

| Name | Where to set | Purpose |
|------|----------------|---------|
| **`BROWSER_USE_RUNNER_URL`** | Convex dashboard | Public URL of this service, **including path** `/run` (e.g. `https://your-app.fly.dev/run`). |
| **`BROWSER_USE_RUNNER_SECRET`** | Convex **and** runner | Shared HMAC-style shared secret; Convex sends `X-Runner-Secret`, runner validates. |
| **`BROWSER_LIVE_INGEST_URL`** | Convex dashboard | Usually `https://<deployment>.convex.site/browser-live-step` for live step updates (`X-Browser-Live-Secret`). |
| **`ANTHROPIC_API_KEY`** | **Runner only** (Fly secrets) | Claude API key; the agent runs inside this Node process, not in Convex. |

Optional on the runner: **`BROWSER_USE_ANTHROPIC_MODEL`** (default `claude-sonnet-4-20250514`).

## Docker

Build and run locally:

```bash
docker build -t browser-use-runner .
docker run --rm -p 8080:8080 \
  -e ANTHROPIC_API_KEY \
  -e BROWSER_USE_RUNNER_SECRET \
  browser-use-runner
```

The image is based on **`mcr.microsoft.com/playwright:v1.58.2-jammy`** (Chromium and libraries preinstalled). Dependencies install with **`--ignore-scripts`** to avoid a second Playwright browser download. The process runs as **`pwuser`**.

## Deploy on Fly.io

1. Install the [Fly CLI](https://fly.io/docs/hands-on/install-flyctl/) and log in.
2. Copy **`fly.toml`** and set **`app`** to your Fly app name (or run **`fly launch`** from this folder and merge settings).
3. Set runner secrets (at minimum):

   ```bash
   fly secrets set ANTHROPIC_API_KEY=sk-ant-api03-... BROWSER_USE_RUNNER_SECRET=your-long-random-string
   ```

4. Deploy:

   ```bash
   fly deploy
   ```

5. In the **Convex** dashboard, set:

   - `BROWSER_USE_RUNNER_URL` = `https://<your-app>.fly.dev/run` (or your custom domain + `/run`)
   - `BROWSER_USE_RUNNER_SECRET` = same value as on Fly
   - `BROWSER_LIVE_INGEST_URL` = `https://<your-deployment>.convex.site/browser-live-step`

The sample **`fly.toml`** maps **8080**, enables an HTTP health check on **`/healthz`**, and uses a 2&nbsp;GB VM; increase memory if heavy pages fail under load.

## Response shape

Success **200**: `{ success, extractedData, screenshots, errors, stepCount }` with `screenshots` as `{ step, url, imageBase64 }[]`.

Error **500**: `{ "error": "<message>" }`.
```


````````````````````````````````````````````````````````````````````````
## FILE: tsconfig.json
````````````````````````````````````````````````````````````````````````

```
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "incremental": true,
    "plugins": [
      {
        "name": "next"
      }
    ],
    "paths": {
      "@/*": ["./*"]
    }
  },
  "include": [
    "next-env.d.ts",
    "**/*.ts",
    "**/*.tsx",
    ".next/types/**/*.ts",
    ".next/dev/types/**/*.ts",
    "**/*.mts"
  ],
  "exclude": ["node_modules"]
}
```
