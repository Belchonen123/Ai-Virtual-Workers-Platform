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
                <Link className={jumpLink} href="/dashboard/settings">
                  Dashboard → Settings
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
                  <Link className={jumpLink} href="/dashboard/settings">
                    Dashboard → Settings
                  </Link>
                  . Actualizer{" "}
                  <strong className="text-foreground">POSTs JSON</strong> when tasks
                  complete or fail (
                  <code className="rounded bg-muted px-1 py-px text-xs">task.completed</code> /{" "}
                  <code className="rounded bg-muted px-1 py-px text-xs">task.failed</code>
                  ), including task metadata,{" "}
                  <strong className="text-foreground">capturedData</strong>, and linked{" "}
                  <strong className="text-foreground">exceptions</strong>. A separate{" "}
                  <code className="rounded bg-muted px-1 py-px text-xs">exception.created</code>{" "}
                  event fires when a new exception row is created. Every request is
                  signed with HMAC-SHA256 in an{" "}
                  <code className="rounded bg-muted px-1 py-px text-xs">X-Webhook-Signature</code>{" "}
                  header, and failed deliveries retry; you can replay them from Settings.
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
                  for paths and payloads. On this public demo the API is open and reads
                  the shared demo workspace; a self-hosted copy can require an API key.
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
                href="/dashboard/settings"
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
