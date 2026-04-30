"use client";

import { useQuery } from "convex/react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/convex/_generated/api";

import {
  DashboardEmptyState,
  dashRow,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

const PIE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

export function DashboardCharts() {
  const data = useQuery(api.dashboard.chartData, {});

  if (data === undefined) {
    return (
      <div className="grid gap-3 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="h-[220px] animate-pulse rounded-lg border border-border bg-muted/30"
          />
        ))}
      </div>
    );
  }

  const pieRows = data.statusToday.map((r) => ({
    name: r.status,
    value: r.count,
  }));
  const totalToday = data.statusToday.reduce((s, r) => s + r.count, 0);

  return (
    <div className="grid gap-3 motion-safe:transition-opacity motion-safe:duration-200 lg:grid-cols-2">
      <section
        className={cn(
          "rounded-lg border border-border bg-card p-3.5 shadow-xs",
          dashSurface,
        )}
      >
        <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Tasks per day
        </h3>
        <p className="mb-3 text-[11px] text-muted-foreground">
          Last 7 days, start time · UTC
        </p>
        <div className="h-[200px] w-full max-w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data.volumeByDay}
              margin={{ top: 6, right: 8, left: 0, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
                width={32}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "var(--foreground)",
                }}
                formatter={(value) => [
                  typeof value === "number" ? value : Number(value) || 0,
                  "Tasks",
                ]}
              />
              <Line
                type="monotone"
                dataKey="count"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ fill: "var(--primary)", r: 3, strokeWidth: 0 }}
                activeDot={{ r: 5, fill: "var(--primary)" }}
                name="Tasks"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section
        className={cn(
          "rounded-lg border border-border bg-card p-3.5 shadow-xs",
          dashSurface,
        )}
      >
        <h3 className="mb-0.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Tasks by status
        </h3>
        <p className="mb-2.5 text-[11px] text-muted-foreground">
          Started today · UTC
        </p>
        {totalToday === 0 ? (
          <DashboardEmptyState
            className="border-none bg-transparent py-8"
            title="No tasks yet today"
            description="Status mix will appear once tasks start in the current UTC day."
          />
        ) : (
          <div className="flex h-[200px] max-w-full flex-col gap-3 min-[480px]:flex-row min-[480px]:items-center min-[480px]:gap-4">
            <div className="mx-auto h-[180px] w-[180px] shrink-0 min-[480px]:mx-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieRows}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={76}
                    paddingAngle={2}
                  >
                    {pieRows.map((_, i) => (
                      <Cell
                        key={i}
                        fill={PIE_COLORS[i % PIE_COLORS.length]}
                        stroke="var(--card)"
                        strokeWidth={1}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "var(--foreground)",
                    }}
                    formatter={(value, name) => [
                      typeof value === "number" ? value : Number(value) || 0,
                      name,
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="min-h-0 min-w-0 flex-1 space-y-1.5 overflow-y-auto text-xs">
              {data.statusToday.map((row, i) => (
                <li
                  key={row.status}
                  className={cn(
                    "flex items-center gap-2 rounded-md py-0.5",
                    dashRow,
                  )}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                    style={{
                      backgroundColor: PIE_COLORS[i % PIE_COLORS.length],
                    }}
                  />
                  <span
                    className="min-w-0 flex-1 truncate text-foreground"
                    title={row.status}
                  >
                    {row.status}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {row.count}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
