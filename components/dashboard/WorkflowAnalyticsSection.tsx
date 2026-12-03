"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { AlertCircle, BarChart3 } from "lucide-react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";
import { dashSurface } from "@/components/dashboard/dashboard-states";
import { formatWorkflowRelative } from "@/lib/workflowFormat";

function formatDurationMs(ms: number): string {
  if (ms < 1000) {
    return `${ms} ms`;
  }
  const s = Math.floor(ms / 1000);
  if (s < 60) {
    return `${s}s`;
  }
  const m = Math.floor(s / 60);
  const rs = s % 60;
  if (m < 60) {
    return `${m}m ${rs}s`;
  }
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h ${rm}m`;
}

function StatCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-card/80 px-3 py-2.5 shadow-xs">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
        {value}
      </p>
      {sub ? (
        <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
      ) : null}
    </div>
  );
}

export function WorkflowAnalyticsSection({
  workflowId,
}: {
  workflowId: Id<"workflows">;
}) {
  const data = useQuery(api.workflows.analytics, { workflowId });

  if (data === undefined) {
    return (
      <div className="h-40 animate-pulse rounded-xl bg-muted/30" aria-busy />
    );
  }

  if (data === null) {
    return null;
  }

  const successPct =
    data.successRate != null
      ? `${Math.round(data.successRate * 1000) / 10}%`
      : "—";
  const successSub =
    data.terminalCompleted + data.terminalFailed + data.terminalCanceled > 0
      ? `${data.terminalCompleted} completed · ${data.terminalFailed} failed · ${data.terminalCanceled} canceled (terminal)`
      : "No finished runs yet";

  const avgSub =
    data.avgCompleteMs != null
      ? `Across ${data.terminalCompleted} completed run${data.terminalCompleted === 1 ? "" : "s"}`
      : undefined;

  return (
    <section
      className={cn(
        dashSurface,
        "space-y-5 rounded-xl border border-border/60 bg-card p-5 shadow-xs",
      )}
      aria-labelledby="wf-analytics-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-muted-foreground" aria-hidden />
          <div>
            <h2
              id="wf-analytics-heading"
              className="text-base font-semibold text-foreground"
            >
              Analytics
            </h2>
            <p className="text-xs text-muted-foreground">
              From workflow runs in this workspace (lifetime and recent windows).
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Total runs (all time)" value={String(data.totalLifetime)} />
        <StatCard label="Last 30 days" value={String(data.totalLast30d)} />
        <StatCard label="Last 7 days" value={String(data.totalLast7d)} />
        <StatCard
          label="Success rate"
          value={successPct}
          sub={successSub}
        />
        <StatCard
          label="Avg time to complete"
          value={
            data.avgCompleteMs != null
              ? formatDurationMs(data.avgCompleteMs)
              : "—"
          }
          sub={avgSub}
        />
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">
          Step funnel
          {data.funnelBase > 0 ? (
            <span className="ml-2 font-normal text-muted-foreground">
              Of {data.funnelBase} run{data.funnelBase === 1 ? "" : "s"}, how
              many reached each step (current definition order).
            </span>
          ) : null}
        </h3>
        {data.funnelSteps.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No steps in this workflow—add steps to see a funnel.
          </p>
        ) : data.funnelBase === 0 ? (
          <p className="text-sm text-muted-foreground">
            No runs yet. Trigger this workflow to populate the funnel.
          </p>
        ) : (
          <ul className="space-y-2">
            {data.funnelSteps.map((row) => {
              const pct =
                data.funnelBase > 0
                  ? Math.min(100, (row.reachedCount / data.funnelBase) * 100)
                  : 0;
              return (
                <li key={row.stepIndex}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-foreground">
                      Step {row.stepIndex}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({row.label})
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {row.reachedCount} / {data.funnelBase} (
                      {Math.round(pct * 10) / 10}%)
                    </span>
                  </div>
                  <div
                    className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
                    role="presentation"
                  >
                    <div
                      className="h-full rounded-full bg-primary/80 transition-[width]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">
          Recent failed runs
        </h3>
        {data.recentFailed.length === 0 ? (
          <p className="text-sm text-muted-foreground">No failed runs.</p>
        ) : (
          <ul className="divide-y divide-border/60 rounded-lg border border-border/60 bg-card/50">
            {data.recentFailed.map((r) => (
              <li key={r._id} className="flex gap-3 p-3">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/dashboard/workflows/runs/${r._id}`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    Run {r._id.slice(-8)}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {formatWorkflowRelative(r.startedAt)}
                  </p>
                  <p className="mt-1 line-clamp-2 break-words font-mono text-xs text-destructive">
                    {r.error}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
