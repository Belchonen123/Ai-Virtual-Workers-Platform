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
