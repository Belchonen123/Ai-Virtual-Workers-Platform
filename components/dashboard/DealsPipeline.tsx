"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { Button, buttonVariants } from "@/components/ui/button";
import { CreateDealDialog } from "@/components/dashboard/CreateDealDialog";
import { dashSurface, DetailLoadingSkeleton } from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

const STAGE_COLUMNS = [
  { id: "new", label: "New" },
  { id: "qualified", label: "Qualified" },
  { id: "proposal", label: "Proposal" },
  { id: "negotiation", label: "Negotiation" },
  { id: "won", label: "Won" },
  { id: "lost", label: "Lost" },
] as const;

type StageId = (typeof STAGE_COLUMNS)[number]["id"];

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

function formatClose(ts: number | null): string {
  if (ts == null) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(ts));
}

function formatDealValue(value: number | null, currency: string | null): string {
  if (value == null) return "—";
  const cur = (currency?.trim() || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: cur.length === 3 ? cur : "USD",
    }).format(value);
  } catch {
    return `${cur} ${value.toLocaleString()}`;
  }
}

function formatOpenPipelineSum(value: number): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return value.toLocaleString();
  }
}

function normalizeStageId(raw: string): StageId {
  const s = raw.trim().toLowerCase();
  for (const col of STAGE_COLUMNS) {
    if (col.id === s) return col.id;
  }
  return "new";
}

type PipelineDeal = {
  _id: Id<"deals">;
  customerId: Id<"customers">;
  customerName: string;
  title: string;
  stage: string;
  value: number | null;
  currency: string | null;
  expectedCloseAt: number | null;
  closedAt: number | null;
  updatedAt: number;
};

function DealCard({
  deal,
  onMove,
  moving,
}: {
  deal: PipelineDeal;
  onMove: (dealId: Id<"deals">, stage: string) => Promise<void>;
  moving: boolean;
}) {
  const stageKey = normalizeStageId(deal.stage);
  const targets = STAGE_COLUMNS.filter((c) => c.id !== stageKey);

  return (
    <div
      className={cn(
        "rounded-lg border border-border/60 bg-card p-3 shadow-xs",
        dashSurface,
      )}
    >
      <p className="text-sm font-medium leading-snug text-foreground">
        {deal.title}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{deal.customerName}</p>
      <p className="mt-2 text-[13px] tabular-nums text-foreground">
        {formatDealValue(deal.value, deal.currency)}
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Close {formatClose(deal.expectedCloseAt)}
      </p>
      <label className="mt-3 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Move to
        <select
          key={`${deal._id}-${deal.stage}`}
          disabled={moving}
          defaultValue=""
          onChange={async (e) => {
            const next = e.target.value;
            if (!next) return;
            await onMove(deal._id, next);
            e.target.value = "";
          }}
          className={cn(fieldClass, "mt-1 h-8 text-xs")}
        >
          <option value="">Move to ▾</option>
          {targets.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function DealsPipeline() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [movingId, setMovingId] = useState<Id<"deals"> | null>(null);

  const pipeline = useQuery(api.deals.listPipeline, {});
  const setStage = useMutation(api.deals.setStage);

  const grouped = useMemo(() => {
    const g: Record<StageId, PipelineDeal[]> = {
      new: [],
      qualified: [],
      proposal: [],
      negotiation: [],
      won: [],
      lost: [],
    };
    for (const d of pipeline?.deals ?? []) {
      const key = normalizeStageId(d.stage);
      g[key].push(d as PipelineDeal);
    }
    for (const col of STAGE_COLUMNS) {
      g[col.id].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return g;
  }, [pipeline?.deals]);

  async function handleMove(dealId: Id<"deals">, stage: string) {
    setMovingId(dealId);
    try {
      await setStage({ dealId, stage });
    } finally {
      setMovingId(null);
    }
  }

  if (pipeline === undefined) {
    return <DetailLoadingSkeleton />;
  }

  const { stats } = pipeline;
  const conversionPct =
    stats.conversionRate == null
      ? null
      : Math.round(stats.conversionRate * 1000) / 10;

  return (
    <div className="space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <div className="flex flex-col gap-3 border-b border-border/60 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
            Deals pipeline
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track opportunities from first touch to closed-won.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setDialogOpen(true)}
        >
          + New deal
        </Button>
      </div>

      <div
        className={cn(
          "flex flex-wrap gap-4 rounded-xl border border-border/60 bg-card px-4 py-3 shadow-xs",
          dashSurface,
        )}
      >
        <div className="min-w-[10rem] flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Open pipeline value
          </p>
          <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
            {formatOpenPipelineSum(stats.openPipelineValue)}
          </p>
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
            Sum of values excluding won/lost (mixed currencies not converted).
          </p>
        </div>
        <div className="min-w-[8rem]">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Won (this month)
          </p>
          <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
            {stats.wonThisMonth}
          </p>
        </div>
        <div className="min-w-[8rem]">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Conversion rate
          </p>
          <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
            {conversionPct == null ? "—" : `${conversionPct}%`}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Wins / (wins + losses), all time
          </p>
        </div>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2">
        {STAGE_COLUMNS.map((col) => (
          <div
            key={col.id}
            className="flex w-72 shrink-0 flex-col gap-2 rounded-xl border border-border/50 bg-muted/[0.12] p-2 dark:bg-muted/8"
          >
            <div className="flex items-center justify-between px-1 pt-0.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {col.label}
              </h2>
              <span className="tabular-nums text-[11px] text-muted-foreground">
                {grouped[col.id].length}
              </span>
            </div>
            <div className="flex max-h-[min(70vh,560px)] flex-col gap-2 overflow-y-auto pr-0.5">
              {grouped[col.id].length === 0 ? (
                <p className="px-1 py-4 text-center text-[12px] text-muted-foreground">
                  No deals
                </p>
              ) : (
                grouped[col.id].map((deal) => (
                  <DealCard
                    key={deal._id}
                    deal={deal}
                    onMove={handleMove}
                    moving={movingId === deal._id}
                  />
                ))
              )}
            </div>
          </div>
        ))}
      </div>

      <CreateDealDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </div>
  );
}
