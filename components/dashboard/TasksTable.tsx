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
