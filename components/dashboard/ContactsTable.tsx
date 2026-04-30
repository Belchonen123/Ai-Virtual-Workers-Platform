"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

function formatLastContacted(ts: number | null): string {
  if (ts == null) return "Never";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

const empty = () => (
  <span className="text-muted-foreground">—</span>
);

export function ContactsTable() {
  const router = useRouter();
  const rows = useQuery(api.contacts.listForTable, {});

  if (rows === undefined) {
    return <DashboardTableSkeleton rows={6} />;
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        title="No contacts yet"
        description="Add people in Convex or sync from your CRM. Link call logs and captured data to contacts to populate interactions automatically."
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border/60 motion-safe:transition-shadow motion-safe:duration-200">
      <table className="w-full min-w-[860px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border/60 bg-muted/30">
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Name
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Phone
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Email
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Last Contacted
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Total Interactions
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Source
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row._id}
              role="link"
              tabIndex={0}
              aria-label={`Open ${row.displayName}`}
              className={cn(
                "cursor-pointer border-b border-border/40 last:border-b-0",
                dashRow,
                "hover:bg-muted/25 focus-visible:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              )}
              onClick={() => router.push(`/dashboard/contacts/${row._id}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(`/dashboard/contacts/${row._id}`);
                }
              }}
            >
              <td className="max-w-[220px] truncate px-4 py-3 font-medium text-foreground">
                {row.displayName}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                {row.phone ? (
                  <a
                    href={`tel:${row.phone.replace(/\s+/g, "")}`}
                    className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {row.phone}
                  </a>
                ) : (
                  empty()
                )}
              </td>
              <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground">
                {row.email ? (
                  <a
                    href={`mailto:${row.email}`}
                    className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                    title={row.email}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {row.email}
                  </a>
                ) : (
                  empty()
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                {formatLastContacted(row.lastContactedAt)}
              </td>
              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                {row.totalInteractions}
              </td>
              <td className="max-w-[160px] truncate px-4 py-3 text-muted-foreground">
                {row.source ? (
                  <span title={row.source}>{row.source}</span>
                ) : (
                  empty()
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
