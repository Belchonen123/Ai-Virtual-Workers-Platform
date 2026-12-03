"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

type CrmAuditHistorySectionProps = {
  entity: string;
  entityId: string;
};

export function CrmAuditHistorySection({
  entity,
  entityId,
}: CrmAuditHistorySectionProps) {
  const rows = useQuery(api.audit.listForEntity, {
    entity,
    entityId,
    limit: 75,
  });

  return (
    <details className="group rounded-lg border border-border/60 bg-card shadow-xs">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
        <span className="inline-flex w-full items-center justify-between gap-2">
          <span>History</span>
          <span className="text-xs font-normal text-muted-foreground group-open:hidden">
            Show
          </span>
          <span className="hidden text-xs font-normal text-muted-foreground group-open:inline">
            Hide
          </span>
        </span>
      </summary>
      <div className="border-t border-border/50 px-4 py-3">
        {rows === undefined ? (
          <div className="h-20 animate-pulse rounded-md bg-muted/40" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No recorded changes yet.</p>
        ) : (
          <ul className="max-h-80 space-y-3 overflow-auto pr-1 text-sm">
            {rows.map((row) => (
              <li
                key={row._id}
                className="rounded-md border border-border/50 bg-background/80 px-3 py-2"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                  <span className="font-medium capitalize text-foreground">
                    {row.action}
                  </span>
                  <span className="tabular-nums text-xs text-muted-foreground">
                    {formatWhen(row.createdAt)}
                  </span>
                </div>
                {row.actor ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Actor · {row.actor}
                  </p>
                ) : null}
                {row.changes && typeof row.changes === "object" ? (
                  <pre className="mt-2 max-h-40 overflow-auto rounded border border-border/40 bg-muted/20 p-2 font-mono text-[11px] leading-relaxed text-foreground">
                    {JSON.stringify(row.changes, null, 2)}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
