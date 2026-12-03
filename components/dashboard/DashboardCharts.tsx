"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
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

const STACK_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--muted-foreground)",
];

const CALL_METRICS_LS_KEY = "dashboard-call-metrics-range";

type StoredRange =
  | { kind: "preset"; days: 7 | 30 | 90 }
  | { kind: "custom"; from: string; to: string };

const DEFAULT_RANGE: StoredRange = { kind: "preset", days: 30 };

function readStoredRange(): StoredRange {
  if (typeof window === "undefined") return DEFAULT_RANGE;
  try {
    const raw = localStorage.getItem(CALL_METRICS_LS_KEY);
    if (!raw) return DEFAULT_RANGE;
    const p = JSON.parse(raw) as StoredRange;
    if (p?.kind === "preset" && [7, 30, 90].includes(p.days)) {
      return { kind: "preset", days: p.days as 7 | 30 | 90 };
    }
    if (
      p?.kind === "custom" &&
      typeof p.from === "string" &&
      typeof p.to === "string" &&
      p.from.length >= 8 &&
      p.to.length >= 8
    ) {
      return { kind: "custom", from: p.from, to: p.to };
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_RANGE;
}

function persistRange(r: StoredRange) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CALL_METRICS_LS_KEY, JSON.stringify(r));
  } catch {
    /* ignore */
  }
}

function startOfUtcDayMs(ts: number): number {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function utcDayKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function utcDayLabel(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function boundsFromRange(r: StoredRange): { from: number; to: number } {
  const now = Date.now();
  if (r.kind === "preset") {
    return { from: now - r.days * 86400000, to: now };
  }
  const fromMs = Date.parse(`${r.from}T00:00:00.000Z`);
  const toMs = Date.parse(`${r.to}T23:59:59.999Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs) || fromMs > toMs) {
    return { from: now - 30 * 86400000, to: now };
  }
  return { from: fromMs, to: toMs };
}

function formatTalk(ms: number): string {
  if (!ms || ms <= 0) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${m}m ${s % 60}s`;
}

export function DashboardCharts() {
  const [callRange, setCallRange] = useState<StoredRange>(DEFAULT_RANGE);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setCallRange(readStoredRange());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    persistRange(callRange);
  }, [callRange, hydrated]);

  const callBounds = useMemo(() => boundsFromRange(callRange), [callRange]);

  const callMetrics = useQuery(api.dashboard.callMetrics, callBounds);
  const data = useQuery(api.dashboard.chartData, {});

  const setPreset = useCallback((days: 7 | 30 | 90) => {
    setCallRange({ kind: "preset", days });
  }, []);

  const onCustomApply = useCallback((from: string, to: string) => {
    if (!from || !to) return;
    setCallRange({ kind: "custom", from, to });
  }, []);

  const stackKeys = useMemo(() => {
    if (!callMetrics?.byDay.length) return [] as string[];
    const keys = new Set<string>();
    for (const row of callMetrics.byDay) {
      for (const k of Object.keys(row)) {
        if (
          k !== "date" &&
          k !== "label" &&
          k !== "total" &&
          k !== "booked"
        ) {
          keys.add(k);
        }
      }
    }
    return [...keys].sort((a, b) => a.localeCompare(b));
  }, [callMetrics?.byDay]);

  const stackedChartData = useMemo(() => {
    if (!callMetrics) return [];
    const rowMap = new Map(
      callMetrics.byDay.map((r) => [r.date, { ...r }]),
    );
    const out: Record<string, string | number>[] = [];
    const start = startOfUtcDayMs(callBounds.from);
    const endDay = startOfUtcDayMs(callBounds.to);
    for (let t = start; t <= endDay; t += 86400000) {
      const key = utcDayKey(t);
      const base = rowMap.get(key) ?? {
        date: key,
        label: utcDayLabel(t),
        total: 0,
        booked: 0,
      };
      const row: Record<string, string | number> = {
        date: base.date,
        label: "label" in base && typeof base.label === "string" ? base.label : utcDayLabel(t),
        total: typeof base.total === "number" ? base.total : 0,
        booked: typeof base.booked === "number" ? base.booked : 0,
      };
      for (const k of stackKeys) {
        const v = (base as Record<string, unknown>)[k];
        row[k] = typeof v === "number" ? v : 0;
      }
      out.push(row);
    }
    return out;
  }, [callMetrics, callBounds.from, callBounds.to, stackKeys]);

  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  useEffect(() => {
    if (callRange.kind === "custom") {
      setCustomFrom(callRange.from);
      setCustomTo(callRange.to);
    }
  }, [callRange]);

  return (
    <div className="space-y-6 motion-safe:transition-opacity motion-safe:duration-200">
      <section
        className={cn(
          "rounded-lg border border-border bg-card p-3.5 shadow-xs",
          dashSurface,
        )}
      >
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Call analytics
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Window uses each call&apos;s end / start / created time (UTC). One
              query per range change.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setPreset(d)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors",
                  callRange.kind === "preset" && callRange.days === d
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/40",
                )}
              >
                {d}d
              </button>
            ))}
            <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1">
              <input
                type="date"
                className="h-8 rounded border border-border/60 bg-background px-2 text-[12px] text-foreground"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="Custom range start"
              />
              <span className="text-muted-foreground">–</span>
              <input
                type="date"
                className="h-8 rounded border border-border/60 bg-background px-2 text-[12px] text-foreground"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="Custom range end"
              />
              <button
                type="button"
                onClick={() => onCustomApply(customFrom, customTo)}
                className={cn(
                  "rounded-md border border-border px-2 py-1 text-[12px] font-medium",
                  callRange.kind === "custom"
                    ? "border-primary/50 bg-primary/5"
                    : "hover:bg-muted/30",
                )}
              >
                Apply
              </button>
            </div>
          </div>
        </div>

        {callMetrics === undefined ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-lg bg-muted/40"
              />
            ))}
            <div className="h-[260px] animate-pulse rounded-lg bg-muted/30 sm:col-span-2 lg:col-span-4" />
          </div>
        ) : (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border/60 bg-muted/10 px-3 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Total calls
                </p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                  {callMetrics.totalCalls}
                </p>
              </div>
              <div className="rounded-lg border border-border/60 bg-muted/10 px-3 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Booking rate
                </p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                  {callMetrics.completedCalls === 0
                    ? "—"
                    : `${(callMetrics.bookingRate * 100).toFixed(1)}%`}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  booked ÷ completed (non-failed)
                </p>
              </div>
              <div className="rounded-lg border border-border/60 bg-muted/10 px-3 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Avg talk time
                </p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                  {formatTalk(callMetrics.avgTalkTimeMs)}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  p50 {formatTalk(callMetrics.p50TalkTimeMs)}
                </p>
              </div>
              <div className="rounded-lg border border-border/60 bg-muted/10 px-3 py-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  p95 talk time
                </p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                  {formatTalk(callMetrics.p95TalkTimeMs)}
                </p>
              </div>
            </div>

            <div className="mb-6 h-[280px] w-full min-w-0">
              {stackedChartData.length === 0 ||
              stackedChartData.every((r) => Number(r.total) === 0) ? (
                <DashboardEmptyState
                  className="border-none bg-transparent py-12"
                  title="No calls in range"
                  description="Change the date range or complete a few calls to see disposition mix by day."
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stackedChartData}
                    margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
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
                      width={36}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "var(--foreground)",
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: "11px" }}
                      formatter={(value) =>
                        String(value)
                          .replace(/_/g, " ")
                          .replace(/\b\w/g, (c: string) => c.toUpperCase())
                      }
                    />
                    {stackKeys.map((key, i) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        stackId="disp"
                        fill={STACK_COLORS[i % STACK_COLORS.length]}
                        radius={[0, 0, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            <div>
              <h4 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Workers
              </h4>
              {callMetrics.byWorker.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No worker-attributed calls in this range.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border/60">
                  <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-border/60 bg-muted/30">
                        <th className="px-3 py-2 font-medium text-muted-foreground">
                          Worker
                        </th>
                        <th className="px-3 py-2 font-medium text-muted-foreground">
                          Total
                        </th>
                        <th className="px-3 py-2 font-medium text-muted-foreground">
                          Booked
                        </th>
                        <th className="px-3 py-2 font-medium text-muted-foreground">
                          Rate
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {callMetrics.byWorker.map((w) => (
                        <tr
                          key={w.workerId || w.workerName}
                          className={cn(
                            "border-b border-border/40 last:border-b-0",
                            dashRow,
                          )}
                        >
                          <td className="px-3 py-2 font-medium text-foreground">
                            {w.workerName}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">
                            {w.total}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">
                            {w.booked}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">
                            {(w.bookingRate * 100).toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {data === undefined ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-[220px] animate-pulse rounded-lg border border-border bg-muted/30"
            />
          ))}
        </div>
      ) : (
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
            {(() => {
              const pieRows = data.statusToday.map((r) => ({
                name: r.status,
                value: r.count,
              }));
              const totalToday = data.statusToday.reduce((s, r) => s + r.count, 0);
              return totalToday === 0 ? (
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
              );
            })()}
          </section>
        </div>
      )}
    </div>
  );
}
