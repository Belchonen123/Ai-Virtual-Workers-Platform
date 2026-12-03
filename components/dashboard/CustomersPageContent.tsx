"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";
import { CreateCustomerDialog } from "@/components/dashboard/CreateCustomerDialog";
import { ShowDemoDataToggle } from "@/components/dashboard/ShowDemoDataToggle";
import { useShowDemoDataPreference } from "@/hooks/useShowDemoDataPreference";
import { cn } from "@/lib/utils";

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(ts));
}

const empty = () => <span className="text-muted-foreground">—</span>;

function statusPill(status: string) {
  const s = status.toLowerCase().trim();
  const base =
    "inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize leading-tight";

  if (s === "active") {
    return (
      <span
        className={cn(
          base,
          "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
        )}
      >
        {status}
      </span>
    );
  }
  if (s === "churned") {
    return (
      <span
        className={cn(
          base,
          "bg-amber-500/15 text-amber-900 dark:text-amber-200",
        )}
      >
        {status}
      </span>
    );
  }
  if (s === "archived") {
    return (
      <span
        className={cn(
          base,
          "bg-muted text-muted-foreground ring-1 ring-border/60",
        )}
      >
        {status}
      </span>
    );
  }
  /* prospect and default */
  return (
    <span
      className={cn(
        base,
        "bg-sky-500/15 text-sky-900 dark:text-sky-200",
      )}
    >
      {status}
    </span>
  );
}

export type CustomersTableProps = {
  includeDemo: boolean;
  onRequestNewCustomer?: () => void;
  onShowDemo?: () => void;
};

/** Says so when accounts exist but the demo switch is hiding them. */
function HiddenDemoNote({ onShowDemo }: { onShowDemo?: () => void }) {
  const hidden = useQuery(api.customers.hiddenDemoCount, {});
  if (!hidden) {
    return null;
  }
  return (
    <p className="mb-3 rounded-lg border border-border/60 bg-muted/30 px-4 py-2.5 text-sm text-muted-foreground">
      {hidden === 1
        ? "1 account created from demo calls is hidden."
        : `${hidden} accounts created from demo calls are hidden.`}{" "}
      {onShowDemo ? (
        <button
          type="button"
          className="font-medium text-foreground underline underline-offset-2"
          onClick={onShowDemo}
        >
          Show demo data
        </button>
      ) : null}
    </p>
  );
}

export function CustomersTable({
  includeDemo,
  onRequestNewCustomer,
  onShowDemo,
}: CustomersTableProps) {
  const router = useRouter();
  const rows = useQuery(api.customers.listForTable, { includeDemo });

  if (rows === undefined) {
    return <DashboardTableSkeleton rows={8} />;
  }

  const hiddenNote = includeDemo ? null : <HiddenDemoNote onShowDemo={onShowDemo} />;

  if (rows.length === 0) {
    return (
      <>
      {hiddenNote}
      <DashboardEmptyState
        title="No customers yet"
        description="Create a customer to roll up activity from contacts, call logs, captured data, and exceptions."
        action={
          onRequestNewCustomer ? (
            <button
              type="button"
              className={cn(buttonVariants(), "inline-flex")}
              onClick={onRequestNewCustomer}
            >
              Create your first customer
            </button>
          ) : undefined
        }
      />
      </>
    );
  }

  return (
    <>
    {hiddenNote}
    <div className="overflow-x-auto rounded-lg border border-border/60 motion-safe:transition-shadow motion-safe:duration-200">
      <table className="w-full min-w-[920px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border/60 bg-muted/30">
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Name
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Status
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Industry
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Plan
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Contacts
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Calls
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Open exceptions
            </th>
            <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
              Last activity
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row._id}
              role="link"
              tabIndex={0}
              aria-label={`Open ${row.name}`}
              className={cn(
                "cursor-pointer border-b border-border/40 last:border-b-0",
                dashRow,
                "hover:bg-muted/25 focus-visible:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              )}
              onClick={() => router.push(`/dashboard/customers/${row._id}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(`/dashboard/customers/${row._id}`);
                }
              }}
            >
              <td className="max-w-[240px] px-4 py-3">
                <div className="font-medium text-foreground">{row.name}</div>
                {row.domain ? (
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {row.domain}
                  </div>
                ) : null}
              </td>
              <td className="whitespace-nowrap px-4 py-3 align-middle">
                {statusPill(row.status)}
              </td>
              <td className="max-w-[160px] truncate px-4 py-3 text-muted-foreground">
                {row.industry ?? empty()}
              </td>
              <td className="max-w-[120px] truncate px-4 py-3 text-muted-foreground">
                {row.planTier ?? empty()}
              </td>
              <td className="tabular-nums px-4 py-3 text-muted-foreground">
                {row.contactCount}
              </td>
              <td className="tabular-nums px-4 py-3 text-muted-foreground">
                {row.callCount}
              </td>
              <td className="tabular-nums px-4 py-3">
                {row.openExceptions > 0 ? (
                  <span className="font-medium text-destructive tabular-nums">
                    {row.openExceptions}
                  </span>
                ) : (
                  <span className="text-muted-foreground">0</span>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                {row.lastActivityAt != null
                  ? formatWhen(row.lastActivityAt)
                  : empty()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

/** Header (“Customers”), New customer control, table, and create dialog. */
export function CustomersPageContent() {
  const [createOpen, setCreateOpen] = useState(false);
  const { includeDemo, setIncludeDemo } = useShowDemoDataPreference();

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
            Customers
          </h1>
          <p className="max-w-xl text-sm leading-snug text-muted-foreground">
            Roll up activity from contacts, calls, captured data, and exceptions
            for each account you work.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
          <ShowDemoDataToggle
            includeDemo={includeDemo}
            onIncludeDemoChange={setIncludeDemo}
          />
          <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/v1/export/customers"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "inline-flex",
            )}
          >
            Download CSV
          </a>
          <button
            type="button"
            className={cn(buttonVariants(), "inline-flex")}
            onClick={() => setCreateOpen(true)}
          >
            New customer
          </button>
        </div>
        </div>
      </div>

      <CustomersTable
        includeDemo={includeDemo}
        onRequestNewCustomer={() => setCreateOpen(true)}
        onShowDemo={() => setIncludeDemo(true)}
      />

      <CreateCustomerDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}
