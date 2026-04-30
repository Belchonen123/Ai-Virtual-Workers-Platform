import type { Metadata } from "next";

import { DashboardSummary } from "@/components/dashboard/DashboardSummary";
import { DashboardCharts } from "@/components/dashboard/DashboardCharts";
import { DashboardActivityFeed } from "@/components/dashboard/DashboardActivityFeed";
import { DashboardRecentCaptured } from "@/components/dashboard/DashboardRecentCaptured";

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Today's volume, quality, escalations, and workers—your ops command center.",
};

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Dashboard
        </h1>
        <p className="max-w-xl text-sm leading-snug text-muted-foreground">
          At-a-glance metrics for today&apos;s runs, quality, escalations, and
          your worker pool.
        </p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <DashboardSummary />
          <DashboardCharts />
          <DashboardActivityFeed />
        </div>
        <aside className="lg:sticky lg:top-5">
          <DashboardRecentCaptured />
        </aside>
      </div>
    </div>
  );
}
