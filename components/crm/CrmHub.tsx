"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { Building2, Contact, Database, ExternalLink } from "lucide-react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";
import { ShowDemoDataToggle } from "@/components/dashboard/ShowDemoDataToggle";
import { useShowDemoDataPreference } from "@/hooks/useShowDemoDataPreference";
import { cn } from "@/lib/utils";

type CrmHubProps = {
  /** When true, shown under public marketing header (slightly more explain copy). */
  variant?: "public" | "dashboard";
};

function formatCaptured(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function CrmHub({ variant = "dashboard" }: CrmHubProps) {
  const router = useRouter();
  const { includeDemo, setIncludeDemo } = useShowDemoDataPreference();
  const includeDemoArg = variant === "public" ? true : includeDemo;
  const contacts = useQuery(api.contacts.listForTable, {
    includeDemo: includeDemoArg,
  });
  const customers = useQuery(api.customers.listForTable, {
    includeDemo: includeDemoArg,
  });
  const captured = useQuery(api.dashboard.recentCapturedData, {});

  const loading =
    contacts === undefined ||
    customers === undefined ||
    captured === undefined;

  const contactPreview = contacts?.slice(0, 8) ?? [];
  const customerPreview = customers?.slice(0, 8) ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-2 border-b border-border/45 pb-6 dark:border-border/35">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          CRM
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground md:text-[0.9375rem]">
          Accounts, contacts, and everything your workers capture—one place to
          see what would sync to Salesforce, HubSpot, or your own API. Data
          comes straight from Convex; integrations map these tables and{" "}
          <code className="rounded bg-muted px-1 py-px text-xs">capturedData</code>{" "}
          rows.
        </p>
        {variant === "public" ? (
          <p className="max-w-3xl text-sm text-muted-foreground">
            Runs <Link className="text-primary underline-offset-4 hover:underline" href="/demo">live demos</Link>{" "}
            write real rows here (for example scheduling confirmations). Use the
            dashboard for full edit workflows.
          </p>
        ) : null}
        {variant === "dashboard" ? (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <ShowDemoDataToggle
              includeDemo={includeDemo}
              onIncludeDemoChange={setIncludeDemo}
            />
          </div>
        ) : null}
      </header>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-border/60 bg-muted/20"
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border/60 bg-card px-5 py-4 shadow-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Building2 className="size-4" strokeWidth={1.75} aria-hidden />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Accounts
              </span>
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {customers.length}
            </p>
            <Link
              href="/dashboard/customers"
              className={cn(
                buttonVariants({ variant: "link" }),
                "mt-1 h-auto p-0 text-xs text-primary",
              )}
            >
              Manage customers
            </Link>
          </div>
          <div className="rounded-xl border border-border/60 bg-card px-5 py-4 shadow-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Contact className="size-4" strokeWidth={1.75} aria-hidden />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Contacts
              </span>
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {contacts.length}
            </p>
            <Link
              href="/dashboard/contacts"
              className={cn(
                buttonVariants({ variant: "link" }),
                "mt-1 h-auto p-0 text-xs text-primary",
              )}
            >
              Manage contacts
            </Link>
          </div>
          <div className="rounded-xl border border-border/60 bg-card px-5 py-4 shadow-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Database className="size-4" strokeWidth={1.75} aria-hidden />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Recent captures
              </span>
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {captured.length}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Newest rows listed in the feed (sample)
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Captured data feed
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/v1/export/captured"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "inline-flex",
                )}
              >
                Download CSV
              </a>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
              >
                Dashboard overview
                <ExternalLink className="size-3 opacity-70" aria-hidden />
              </Link>
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card">
            {captured === undefined ? (
              <ul className="divide-y divide-border p-2">
                {[0, 1, 2, 3].map((i) => (
                  <li key={i} className="px-3 py-3">
                    <div className="h-3 w-28 animate-pulse rounded bg-muted/50" />
                    <div className="mt-2 h-3 w-full animate-pulse rounded bg-muted/40" />
                  </li>
                ))}
              </ul>
            ) : captured.length === 0 ? (
              <DashboardEmptyState
                className="border-none py-10"
                title="No captures yet"
                description="Run a voice or browser demo—or any worker—so structured fields appear here. This feed is the same data your CRM integration consumes."
              />
            ) : (
              <ul className="divide-y divide-border">
                {captured.map((row) => (
                  <li
                    key={row.id}
                    className={cn("px-4 py-3", dashRow, "hover:bg-muted/15")}
                  >
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {row.kind.replace(/_/g, " ")}
                    </p>
                    <p className="mt-1 line-clamp-2 text-sm text-foreground">
                      {row.label ?? row.payloadPreview ?? "—"}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {row.workerId ? (
                        <Link
                          href={`/dashboard/workers/${row.workerId}`}
                          className="font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                        >
                          {row.workerName}
                        </Link>
                      ) : (
                        <span>{row.workerName}</span>
                      )}
                      <span aria-hidden>·</span>
                      <time dateTime={new Date(row.capturedAt).toISOString()}>
                        {formatCaptured(row.capturedAt)}
                      </time>
                      {row.taskId ? (
                        <>
                          <span aria-hidden>·</span>
                          <Link
                            href="/dashboard/tasks"
                            className="text-primary underline-offset-4 hover:underline"
                          >
                            Task in console
                          </Link>
                        </>
                      ) : null}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="space-y-8">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Contacts
            </h2>
            {contacts === undefined ? (
              <DashboardTableSkeleton rows={4} />
            ) : contacts.length === 0 ? (
              <DashboardEmptyState
                title="No contacts"
                description="Add contacts from the dashboard or link them when logging calls."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border/60">
                <table className="w-full min-w-[480px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/30">
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Name
                      </th>
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Phone
                      </th>
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Email
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {contactPreview.map((row) => (
                      <tr
                        key={row._id}
                        role="link"
                        tabIndex={0}
                        className={cn(
                          "cursor-pointer border-b border-border/40 last:border-0",
                          dashRow,
                          "hover:bg-muted/25",
                        )}
                        onClick={() =>
                          router.push(`/dashboard/contacts/${row._id}`)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            router.push(`/dashboard/contacts/${row._id}`);
                          }
                        }}
                      >
                        <td className="max-w-[200px] truncate px-3 py-2.5 font-medium">
                          {row.displayName}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {row.phone ?? "—"}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {row.email ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {contacts && contacts.length > 8 ? (
              <Link
                href="/dashboard/contacts"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                All contacts
              </Link>
            ) : null}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Customers (accounts)
            </h2>
            {customers === undefined ? (
              <DashboardTableSkeleton rows={4} />
            ) : customers.length === 0 ? (
              <DashboardEmptyState
                title="No customers"
                description="Create accounts to roll up contacts, calls, and captures."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border/60">
                <table className="w-full min-w-[480px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/30">
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Name
                      </th>
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Status
                      </th>
                      <th className="px-3 py-2 font-medium text-muted-foreground">
                        Contacts
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerPreview.map((row) => (
                      <tr
                        key={row._id}
                        role="link"
                        tabIndex={0}
                        className={cn(
                          "cursor-pointer border-b border-border/40 last:border-0",
                          dashRow,
                          "hover:bg-muted/25",
                        )}
                        onClick={() =>
                          router.push(`/dashboard/customers/${row._id}`)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            router.push(`/dashboard/customers/${row._id}`);
                          }
                        }}
                      >
                        <td className="max-w-[220px] truncate px-3 py-2.5 font-medium">
                          {row.name}
                        </td>
                        <td className="px-3 py-2.5 capitalize text-muted-foreground">
                          {row.status}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                          {row.contactCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {customers && customers.length > 8 ? (
              <Link
                href="/dashboard/customers"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                All customers
              </Link>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
