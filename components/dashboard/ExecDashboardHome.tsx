"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  CalendarCheck,
  Clock,
  GitBranch,
  Phone,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";

import { api } from "@/convex/_generated/api";
import { buttonVariants } from "@/components/ui/button";
import { dashSurface } from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

function fmtMoney(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}k`;
  return `$${Math.round(n)}`;
}

function fmtDuration(ms: number | null) {
  if (ms == null || ms <= 0) return "—";
  const d = Math.floor(ms / 86400000);
  if (d > 0) return `${d}d`;
  const h = Math.floor(ms / 3600000);
  if (h > 0) return `${h}h`;
  const m = Math.max(1, Math.round(ms / 60000));
  return `${m}m`;
}

type ExecProps = {
  workspaceSlug?: string;
  /** Sum KPIs across every workspace (agency). */
  allWorkspaces?: boolean;
  className?: string;
};

export function ExecDashboardHome({
  workspaceSlug,
  allWorkspaces = false,
  className,
}: ExecProps) {
  const data = useQuery(api.reports.execDashboard, {
    workspaceSlug: workspaceSlug?.trim() || undefined,
    allWorkspaces: allWorkspaces || undefined,
  });

  const kpis = useMemo(() => {
    if (!data) return null;
    if (data.mode === "agency") {
      return data.aggregate;
    }
    const { mode: _m, workspace: _w, ...rest } = data;
    return rest;
  }, [data]);

  if (data === undefined) {
    return (
      <div className={cn(dashSurface, "p-6", className)}>
        <div className="h-32 animate-pulse rounded-md bg-muted/30" />
      </div>
    );
  }

  if (data === null || !kpis) {
    return (
      <div className={cn(dashSurface, "p-6 text-sm text-muted-foreground", className)}>
        Workspace not found.
      </div>
    );
  }

  const subtitle =
    data.mode === "agency"
      ? "All workspaces — agency health"
      : `${data.workspace.name} (${data.workspace.slug})`;

  const agencyBreakdown =
    data.mode === "agency" ? data.breakdown : undefined;

  const cards = [
    {
      label: "Won revenue (30d)",
      value: fmtMoney(kpis.wonRevenue30d),
      sub: `MRR est. ≈ ${fmtMoney(kpis.mrrProxy)}/mo`,
      icon: TrendingUp,
    },
    {
      label: "New contacts",
      value: `${kpis.newContacts7d} / ${kpis.newContacts30d}`,
      sub: "7d · 30d",
      icon: UserPlus,
    },
    {
      label: "Booked rate",
      value:
        kpis.bookedRatePct != null ? `${kpis.bookedRatePct}%` : "—",
      sub: `${kpis.callsCompleted30d} calls → ${kpis.appointmentsBooked30d} booked (30d)`,
      icon: CalendarCheck,
    },
    {
      label: "Avg time to book",
      value: fmtDuration(kpis.avgTimeToBookMs),
      sub: "Create → first booking",
      icon: Clock,
    },
    {
      label: "Follow-ups overdue",
      value: String(kpis.followUpsOverdue),
      sub: "Open & past due",
      icon: Users,
    },
    {
      label: "Workflows running",
      value: String(kpis.workflowsRunning),
      sub: "Active runs",
      icon: GitBranch,
    },
    {
      label: "Open exceptions",
      value: String(kpis.openExceptions),
      sub: "Needs attention",
      icon: AlertTriangle,
    },
    {
      label: "Calls completed (30d)",
      value: String(kpis.callsCompleted30d),
      sub: "Disposition completed",
      icon: Phone,
    },
  ];

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Executive overview
          </h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <Link
          href="/dashboard/exec"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Full report
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div
            key={c.label}
            className={cn(
              dashSurface,
              "flex gap-3 rounded-xl border border-border/60 p-4",
            )}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted/50">
              <c.icon className="h-4 w-4 text-muted-foreground" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {c.label}
              </p>
              <p className="truncate text-lg font-semibold tabular-nums text-foreground">
                {c.value}
              </p>
              <p className="text-[11px] text-muted-foreground">{c.sub}</p>
            </div>
          </div>
        ))}
      </div>

      {agencyBreakdown && agencyBreakdown.length > 1 ? (
        <div className={cn(dashSurface, "rounded-xl border border-border/60 p-4")}>
          <h3 className="text-xs font-semibold text-foreground">
            Sub-account breakdown
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="border-b border-border/50 text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Workspace</th>
                  <th className="py-2 pr-3 font-medium">New 7d</th>
                  <th className="py-2 pr-3 font-medium">New 30d</th>
                  <th className="py-2 pr-3 font-medium">Won $ 30d</th>
                  <th className="py-2 pr-3 font-medium">Book %</th>
                  <th className="py-2 pr-3 font-medium">Exceptions</th>
                  <th className="py-2 font-medium">Running</th>
                </tr>
              </thead>
              <tbody>
                {agencyBreakdown.map((row) => (
                  <tr
                    key={row.workspaceId}
                    className="border-b border-border/35 last:border-0"
                  >
                    <td className="py-2 pr-3 font-medium text-foreground">
                      {row.name}
                      <span className="ml-1 text-muted-foreground">
                        ({row.slug})
                      </span>
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{row.newContacts7d}</td>
                    <td className="py-2 pr-3 tabular-nums">{row.newContacts30d}</td>
                    <td className="py-2 pr-3 tabular-nums">
                      {fmtMoney(row.wonRevenue30d)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">
                      {row.bookedRatePct != null ? `${row.bookedRatePct}%` : "—"}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">
                      {row.openExceptions}
                    </td>
                    <td className="py-2 tabular-nums">{row.workflowsRunning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
