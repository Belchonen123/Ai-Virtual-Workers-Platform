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
