"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { TasksTable } from "@/components/dashboard/TasksTable";
import { buttonVariants } from "@/components/ui/button";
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
            Tasks
          </h1>
          <p className="max-w-xl text-sm leading-snug text-muted-foreground">
            Recent task runs across all workers: type, status, timing, and cost.
          </p>
        </div>
        <a
          href="/api/v1/export/calls"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "inline-flex shrink-0",
          )}
        >
          Download CSV
        </a>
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
