import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { publicPageMeta } from "@/lib/page-metadata";
import { getSiteOrigin } from "@/lib/site-config";

export const metadata: Metadata = publicPageMeta({
  title: "API reference",
  description:
    "HTTP API for tasks, captured fields, workers, and triggers—documented for engineers wiring Actualizer into your stack.",
  path: "/docs",
});

const base = getSiteOrigin();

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
              This demo&apos;s API is open
            </p>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              On this site the endpoints need no key and work on the{" "}
              <strong className="font-medium text-foreground">shared demo workspace</strong>,
              the same made-up data everyone sees in the dashboard. They do not reach
              private workspaces. If you host your own copy, set{" "}
              <code className={code}>REQUIRE_API_AUTH=1</code> and send a key in an{" "}
              <code className={code}>x-api-key</code> or{" "}
              <code className={code}>Authorization: Bearer</code> header.
            </p>
          </div>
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
            <Link href="/dashboard/settings" className="font-medium text-primary underline-offset-4 hover:underline">
              Dashboard → Settings
            </Link>
            . Actualizer sends HTTP{" "}
            <strong className="font-medium text-foreground">POST</strong> with JSON to that
            URL. Each request carries an <code className={code}>X-Webhook-Signature</code>{" "}
            header: <code className={code}>sha256=</code> followed by the HMAC-SHA256 of the
            raw body, keyed with the signing secret shown in Settings.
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
              <Link href="/dashboard/settings" className="text-primary underline-offset-4 hover:underline">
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
