import type { Metadata } from "next";

import { CommandCenter } from "@/components/dashboard/CommandCenter";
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
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="border-b border-border/45 pb-6 dark:border-border/35">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          Overview
        </h1>
        <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground md:text-[0.9375rem]">
          What your workers did today, and anything that needs a person.
        </p>
      </header>
      <CommandCenter />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] lg:items-start lg:gap-8">
        <div className="min-w-0 space-y-6">
          <DashboardSummary />
          <DashboardCharts />
          <DashboardActivityFeed />
        </div>
        <aside className="lg:sticky lg:top-6">
          <DashboardRecentCaptured />
        </aside>
      </div>
    </div>
  );
}
