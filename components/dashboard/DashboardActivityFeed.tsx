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
