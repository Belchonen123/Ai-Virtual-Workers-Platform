"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

type WorkflowRunDetailPageProps = {
  runId: string;
};

function formatWhen(ts: number | undefined): string {
  if (ts === undefined) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(ts));
}

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-64 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function statusStyles(status: string) {
  const s = status.toLowerCase();
  if (s === "completed") return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";
  if (s === "running") return "bg-sky-500/15 text-sky-700 dark:text-sky-400";
  if (s === "waiting") return "bg-amber-500/15 text-amber-800 dark:text-amber-300";
  if (s === "failed") return "bg-destructive/15 text-destructive";
  return "bg-muted text-muted-foreground";
}

export function WorkflowRunDetailPage({ runId }: WorkflowRunDetailPageProps) {
  const data = useQuery(api.workflowRunner.getRun, {
    runId: runId as Id<"workflowRuns">,
  });

  if (data === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (data === null) {
    return (
      <DashboardEmptyState
        title="Run not found"
        description="This workflow run does not exist or was removed."
        className="max-w-lg"
      />
    );
  }

  const { run, workflow, contact } = data;
  const history = (run.stepHistory ?? []) as Record<string, unknown>[];

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Workflow run
          </p>
          <h1 className="mt-1 font-semibold text-2xl tracking-tight text-foreground">
            {workflow?.name ?? "Workflow"}
          </h1>
          <p className="mt-1 font-mono text-xs text-muted-foreground">{runId}</p>
        </div>
        <span
          className={cn(
            "inline-flex rounded-full px-3 py-1 text-xs font-medium capitalize",
            statusStyles(run.status),
          )}
        >
          {run.status}
        </span>
      </div>

      <div className={cn(dashSurface, "space-y-4 p-5")}>
        <h2 className="text-sm font-semibold text-foreground">Summary</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Started</dt>
            <dd className="font-medium">{formatWhen(run.startedAt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Completed</dt>
            <dd className="font-medium">{formatWhen(run.completedAt)}</dd>
          </div>
          {run.waitingUntil != null ? (
            <div>
              <dt className="text-muted-foreground">Waiting until</dt>
              <dd className="font-medium">{formatWhen(run.waitingUntil)}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-muted-foreground">Current step</dt>
            <dd className="font-mono text-xs">
              {run.currentStepId?.trim() ? run.currentStepId : "—"}
            </dd>
          </div>
          {contact ? (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Contact</dt>
              <dd>
                <Link
                  href={`/dashboard/contacts/${contact._id}`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {contact.displayName}
                </Link>
              </dd>
            </div>
          ) : null}
          {run.error ? (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Error</dt>
              <dd className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-destructive">
                {run.error}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>

      <div className={cn(dashSurface, "space-y-4 p-5")}>
        <h2 className="text-sm font-semibold text-foreground">Trigger payload</h2>
        <JsonBlock value={run.triggerEvent} />
      </div>

      <div className="space-y-4">
        <h2 className="text-sm font-semibold text-foreground">
          Step history ({history.length})
        </h2>
        <ol className="space-y-4">
          {history.map((entry, i) => {
            const stepId = String(entry.stepId ?? `?-${i}`);
            const kind = String(entry.kind ?? "—");
            const startedAt = entry.startedAt as number | undefined;
            const completedAt = entry.completedAt as number | undefined;
            const durationMs = entry.durationMs as number | undefined;
            const awaitingUntil = entry.awaitingUntil as number | undefined;
            return (
              <li
                key={`${stepId}-${i}-${startedAt ?? i}`}
                className={cn(dashSurface, "border border-border/50 p-4")}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs text-muted-foreground">
                      Step {i + 1}
                    </span>
                    <p className="font-semibold text-foreground">
                      <span className="font-mono text-sm">{stepId}</span>
                      <span className="mx-2 text-muted-foreground">·</span>
                      <span className="capitalize">{kind}</span>
                    </p>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <div>Started {formatWhen(startedAt)}</div>
                    {completedAt != null ? (
                      <div>Ended {formatWhen(completedAt)}</div>
                    ) : awaitingUntil != null ? (
                      <div>Awaiting until {formatWhen(awaitingUntil)}</div>
                    ) : null}
                    {durationMs != null ? (
                      <div className="font-mono">Duration {durationMs} ms</div>
                    ) : null}
                  </div>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Input (config)
                    </p>
                    <JsonBlock value={entry.config ?? {}} />
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Output (result)
                    </p>
                    <JsonBlock value={entry.result ?? {}} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No steps recorded yet. The runner will append entries as each step
            finishes.
          </p>
        ) : null}
      </div>

      <p className="text-sm text-muted-foreground">
        <Link
          href="/dashboard/workflows/runs"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          ← All workflow runs
        </Link>
      </p>
    </div>
  );
}
