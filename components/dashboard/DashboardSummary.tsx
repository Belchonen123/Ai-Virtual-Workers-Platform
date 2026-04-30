"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

import { dashSurface } from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

function SummaryCard({
  title,
  value,
  hint,
  href,
}: {
  title: string;
  value: ReactNode;
  hint?: string;
  href?: string;
}) {
  const inner = (
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight text-foreground">
        {value}
      </p>
      {hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </>
  );

  const className = cn(
    "rounded-lg border border-border bg-card p-4 shadow-xs",
    dashSurface,
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(className, "block hover:border-border hover:bg-muted/25")}
      >
        {inner}
      </Link>
    );
  }

  return <div className={className}>{inner}</div>;
}

export function DashboardSummary() {
  const data = useQuery(api.dashboard.summary, {});

  if (data === undefined) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-lg border border-border bg-muted/35"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 motion-safe:transition-opacity motion-safe:duration-200">
      <SummaryCard
        title="Total Tasks Today"
        value={data.tasksToday}
        hint="Started today (UTC)"
      />
      <SummaryCard
        title="Success Rate"
        value={
          data.successRateToday === null ? "—" : `${data.successRateToday}%`
        }
        hint={
          data.successRateToday === null
            ? "No completions today (UTC)"
            : "Completed today (UTC)"
        }
      />
      <SummaryCard
        title="Exceptions Needing Review"
        value={data.exceptionsNeedingReview}
        hint="Open / not dismissed"
        href="/dashboard/exceptions"
      />
      <SummaryCard
        title="Active Workers"
        value={data.activeWorkers}
        hint="Not archived or disabled"
      />
    </div>
  );
}
