"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction, useQuery } from "convex/react";

import { ShowDemoDataToggle } from "@/components/dashboard/ShowDemoDataToggle";
import { useShowDemoDataPreference } from "@/hooks/useShowDemoDataPreference";
import { splitDemoWorkers } from "@/lib/demo-workers";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { browserQuickRunTaskDescription } from "@/lib/browser-automation-task";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import {
  DashboardEmptyState,
  dashSurface,
} from "@/components/dashboard/dashboard-states";

const E164 = /^\+\d{10,15}$/;

/** When set (E.164), voice "Run Task" dials this number without opening the dialog. */
const VOICE_QUICK_PHONE =
  typeof process.env.NEXT_PUBLIC_VOICE_QUICK_RUN_PHONE === "string"
    ? process.env.NEXT_PUBLIC_VOICE_QUICK_RUN_PHONE.trim()
    : "";

type WorkersGridProps = {
  onCreateFirstWorker?: () => void;
  onVoiceQuickRun?: (workerId: Id<"workers">, workerName: string) => void;
};

export function WorkersGrid({
  onCreateFirstWorker,
  onVoiceQuickRun,
}: WorkersGridProps) {
  const router = useRouter();
  const rows = useQuery(api.workers.listWithStats);
  const runBrowserAutomation = useAction(api.browserUseAutomation.runPlainEnglishTask);
  const startOutbound = useAction(api.outboundCalls.startOutboundRetellCall);
  const [runningWorkerId, setRunningWorkerId] = useState<Id<"workers"> | null>(
    null,
  );
  const { includeDemo, setIncludeDemo } = useShowDemoDataPreference();

  if (rows === undefined) {
    return (
      <div
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        role="status"
        aria-busy="true"
        aria-label="Loading workers"
      >
        <span className="sr-only">Loading workers…</span>
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-36 animate-pulse rounded-lg border border-border/50 bg-muted/30"
          />
        ))}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        title="No workers yet"
        description={
          onCreateFirstWorker
            ? "Add a worker to run phone and browser automations from the dashboard."
            : "Add a worker to run phone and browser automations. Use \"Create New Worker\" above."
        }
        action={
          onCreateFirstWorker ? (
            <button
              type="button"
              className={cn(buttonVariants(), "inline-flex")}
              onClick={onCreateFirstWorker}
            >
              Create your first worker
            </button>
          ) : undefined
        }
      />
    );
  }

  async function handleRun(worker: Doc<"workers">) {
    const workerId = worker._id;
    const t = worker.type.toLowerCase();
    const name = worker.name;
    const hasRetell = Boolean(worker.retellAgentId?.trim());

    if (t === "browser") {
      const taskDescription = browserQuickRunTaskDescription(worker);
      if (!taskDescription) {
        toast.error("Add a worker description or browser task on the detail page.");
        return;
      }
      setRunningWorkerId(workerId);
      try {
        const result = await runBrowserAutomation({
          taskDescription,
          workerId,
        });
        if ("taskId" in result && !("success" in result)) {
          toast.success("Browser run started", {
            description: "Opening live view…",
          });
          router.push(`/dashboard/browser/live/${result.taskId}`);
        }
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Could not start browser task",
        );
      } finally {
        setRunningWorkerId(null);
      }
      return;
    }

    if (t === "voice") {
      if (!hasRetell) {
        toast.message("Provision Retell first", {
          description:
            "Create a voice agent for this worker before running a call from the grid.",
        });
        return;
      }
      if (VOICE_QUICK_PHONE && E164.test(VOICE_QUICK_PHONE)) {
        setRunningWorkerId(workerId);
        try {
          const result = await startOutbound({
            workerId,
            toNumber: VOICE_QUICK_PHONE,
          });
          toast.success("Outbound call started", {
            description: `${name} · ${VOICE_QUICK_PHONE}`,
          });
          router.push(
            `/dashboard/calls/live/${encodeURIComponent(result.retellCallId)}`,
          );
        } catch (e) {
          toast.error(
            e instanceof Error ? e.message : "Could not start outbound call",
          );
        } finally {
          setRunningWorkerId(null);
        }
        return;
      }
      onVoiceQuickRun?.(workerId, name);
      return;
    }

    toast.message("Run Task", {
      description: `Worker type "${worker.type}" has no quick run yet. Open the worker to configure it.`,
    });
  }

  const { own, demo } = splitDemoWorkers(rows);
  // With only demo workers there is nothing else to show, so show them.
  const showDemo = includeDemo || own.length === 0;
  const visibleRows = showDemo ? rows : own;

  return (
    <div className="space-y-3">
      {demo.length > 0 && own.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border/60 bg-muted/20 px-3.5 py-2.5">
          <p className="text-sm text-muted-foreground">
            {own.length} {own.length === 1 ? "worker" : "workers"}
            {showDemo
              ? ` and ${demo.length} from demo runs`
              : ` · ${demo.length} from demo runs hidden`}
          </p>
          <ShowDemoDataToggle
            includeDemo={includeDemo}
            onIncludeDemoChange={setIncludeDemo}
          />
        </div>
      ) : null}
    <div className="grid gap-3 motion-safe:transition-opacity motion-safe:duration-200 sm:grid-cols-2 xl:grid-cols-3">
      {visibleRows.map(({ worker, tasksToday, successRatePercent }) => (
        <div
          key={worker._id}
          className={cn(
            "flex flex-col rounded-lg border border-border/60 bg-card",
            dashSurface,
            "hover:border-border hover:bg-muted/15 hover:shadow-xs",
          )}
        >
          <Link
            href={`/dashboard/workers/${worker._id}`}
            className={cn(
              "group flex flex-1 flex-col px-4 py-3.5",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="min-w-0 text-[15px] font-semibold leading-snug tracking-tight text-foreground group-hover:text-primary">
                {worker.name}
              </h2>
              <span className={statusBadgeClassName(worker.status)}>
                {worker.status}
              </span>
            </div>
            <p className="mt-2 text-[13px] text-muted-foreground capitalize">
              {worker.type}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border/50 pt-3">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Tasks today
                </dt>
                <dd className="mt-0.5 tabular-nums text-lg font-semibold text-foreground">
                  {tasksToday}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Success rate
                </dt>
                <dd className="mt-0.5 tabular-nums text-lg font-semibold text-foreground">
                  {successRatePercent === null ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <span
                      className={
                        successRatePercent < 70
                          ? "text-destructive"
                          : "text-foreground"
                      }
                    >
                      {successRatePercent}%
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            <p className="mt-2.5 text-[11px] leading-snug text-muted-foreground">
              Success rate counts tasks finished today (UTC).
            </p>
          </Link>
          <div className="flex justify-end border-t border-border/50 px-3 py-2.5">
            <button
              type="button"
              disabled={runningWorkerId === worker._id}
              title={
                worker.type.toLowerCase() === "voice" &&
                !VOICE_QUICK_PHONE &&
                worker.retellAgentId?.trim()
                  ? "Enter a number in the dialog (set NEXT_PUBLIC_VOICE_QUICK_RUN_PHONE to skip)"
                  : undefined
              }
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void handleRun(worker);
              }}
            >
              {runningWorkerId === worker._id ? "Starting…" : "Run Task"}
            </button>
          </div>
        </div>
      ))}
    </div>
    </div>
  );
}
