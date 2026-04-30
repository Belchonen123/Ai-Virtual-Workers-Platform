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
