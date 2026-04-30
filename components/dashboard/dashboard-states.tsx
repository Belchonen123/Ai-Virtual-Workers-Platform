import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Row hover / background updates from Convex subscriptions */
export const dashRow =
  "transition-[background-color,color,opacity] duration-200 ease-out";

/** Cards, bordered panels */
export const dashSurface =
  "transition-[background-color,border-color,box-shadow] duration-200 ease-out";

type DashboardEmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
};

export function DashboardEmptyState({
  title,
  description,
  action,
  className,
}: DashboardEmptyStateProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-dashed border-border/80 bg-gradient-to-b from-muted/20 via-muted/5 to-transparent px-5 py-10 text-center shadow-xs",
        dashSurface,
        className,
      )}
    >
      <p className="text-[15px] font-semibold tracking-tight text-foreground">
        {title}
      </p>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action ? (
        <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}

export function DetailLoadingSkeleton() {
  return (
    <div
      className="mx-auto max-w-3xl space-y-3"
      role="status"
      aria-busy="true"
      aria-label="Loading"
    >
      <span className="sr-only">Loading…</span>
      <div className="h-7 w-28 animate-pulse rounded-md bg-muted/50" />
      <div className="h-9 max-w-sm animate-pulse rounded-md bg-muted/45" />
      <div className="h-px w-full bg-border/40" />
      <div className="h-36 w-full animate-pulse rounded-lg border border-border/40 bg-muted/25" />
      <div className="h-16 w-full animate-pulse rounded-md bg-muted/20" />
    </div>
  );
}

type DashboardTableSkeletonProps = {
  rows?: number;
  showHeaderBar?: boolean;
};

export function DashboardTableSkeleton({
  rows = 7,
  showHeaderBar = true,
}: DashboardTableSkeletonProps) {
  return (
    <div
      className="overflow-hidden rounded-lg border border-border/60 shadow-xs"
      role="status"
      aria-busy="true"
      aria-label="Loading table"
    >
      <span className="sr-only">Loading table…</span>
      {showHeaderBar ? (
        <div className="h-10 animate-pulse bg-muted/30" />
      ) : null}
      <div className="divide-y divide-border/35">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 px-4 py-2.5"
          >
            <div className="h-3.5 w-3.5 shrink-0 animate-pulse rounded bg-muted/45" />
            <div className="h-3.5 min-w-0 flex-1 animate-pulse rounded bg-muted/40" />
            <div className="h-3.5 w-14 shrink-0 animate-pulse rounded bg-muted/38" />
            <div className="hidden h-3.5 w-20 shrink-0 animate-pulse rounded bg-muted/35 sm:block" />
            <div className="hidden h-3.5 w-24 shrink-0 animate-pulse rounded bg-muted/30 md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
