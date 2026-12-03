"use client";

import Link from "next/link";
import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
} from "@/components/dashboard/dashboard-states";
import {
  BrowserChromeWithAnimatedCursor,
  BrowserRunCrmPreview,
} from "@/components/dashboard/browser-run-demo-viewport";
import { cn } from "@/lib/utils";

function StopRunButton({ taskId }: { taskId: Id<"tasks"> }) {
  const stop = useAction(api.browserUseAutomation.stopCloudRun);
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-7 text-xs")}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void stop({ taskId }).finally(() => setBusy(false));
      }}
    >
      {busy ? "Stopping…" : "Stop run"}
    </button>
  );
}

function ReasoningBlock({
  label,
  text,
}: {
  label: string;
  text: string | undefined | null;
}) {
  if (!text?.trim()) {
    return null;
  }
  return (
    <div className="space-y-1 rounded-lg border border-border/50 bg-muted/15 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="text-[13px] leading-relaxed text-foreground whitespace-pre-wrap">
        {text.trim()}
      </p>
    </div>
  );
}

export function LiveBrowserSession({ taskId }: { taskId: string }) {
  const session = useQuery(
    api.browserLive.getByTaskId,
    taskId ? { taskId: taskId as Id<"tasks"> } : "skip",
  );
  const task = useQuery(
    api.tasks.get,
    taskId ? { id: taskId as Id<"tasks"> } : "skip",
  );
  const expansion = useQuery(
    api.tasks.expansionData,
    taskId ? { taskId: taskId as Id<"tasks"> } : "skip",
  );

  if (session === undefined || task === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (!task) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <DashboardEmptyState
          title="Task not found"
          description="This task may have been deleted or the id is invalid."
        />
        <Link href="/dashboard/tasks" className={cn(buttonVariants({ variant: "outline" }))}>
          ← Tasks
        </Link>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <DashboardEmptyState
          title="No live session"
          description="This task has no browser live row yet. Start a browser test from the worker page, or the session may still be initializing."
        />
        <Link
          href={`/dashboard/workers/${task.workerId}`}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Worker
        </Link>
      </div>
    );
  }

  const frame =
    session.displayScreenshotUrl?.trim() ||
    session.screenshotUrl?.trim() ||
    null;

  /** Scripted demos use picsum or `browser_simulation`; live runs use real runner screenshots. */
  const usesDemoPlaceholderViewport =
    task.triggerSource === "browser_simulation" ||
    Boolean(
      frame &&
        (frame.includes("picsum.photos") || frame.includes("picsum.")),
    );

  const running =
    session.phase !== "completed" &&
    session.phase !== "failed" &&
    task.status === "in_progress";

  const stepLabel =
    session.stepNumber != null ? `Step ${session.stepNumber}` : null;
  const onCloud = Boolean(session.cloudRunId);

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      {usesDemoPlaceholderViewport ? (
        <div
          role="note"
          className="rounded-lg border border-primary/25 bg-primary/[0.06] px-4 py-3 text-sm text-foreground"
        >
          <p className="font-medium text-foreground">Product demo mode</p>
          <p className="mt-1 text-muted-foreground leading-relaxed">
            The main panel is a live CRM-style view fed by this task (streaming fields
            now, structured captures when the run finishes). On the right, a stylized
            portal with a moving pointer is{" "}
            <strong className="font-medium text-foreground">CSS-only</strong> motion,
            not a recording API. With{" "}
            <span className="font-mono text-foreground/90">BROWSER_USE_API_KEY</span>{" "}
            configured, this page instead shows the{" "}
            <strong className="font-medium text-foreground">real browser</strong>{" "}
            running on Browser Use, live.
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/dashboard/workers/${task.workerId}`}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Worker
        </Link>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {stepLabel ? (
            <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
              {stepLabel}
            </span>
          ) : null}
          {running && onCloud ? <StopRunButton taskId={task._id} /> : null}
          {running ? (
            <span className="inline-flex items-center gap-2 font-medium text-primary">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/40 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-primary" />
              </span>
              Live
            </span>
          ) : (
            <span className="text-muted-foreground capitalize">
              {session.phase.replace(/_/g, " ")}
            </span>
          )}
        </div>
      </div>

      <header className="space-y-1 border-b border-border/60 pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          Browser run
        </h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">
            {session.currentTitle?.trim() || "—"}
          </span>
          {session.currentUrl ? (
            <span className="mt-1 block truncate font-mono text-xs text-foreground/85">
              {session.currentUrl}
            </span>
          ) : null}
        </p>
        {session.actionLine?.trim() ? (
          <p className="text-sm leading-snug text-foreground">
            <span className="text-muted-foreground">Now: </span>
            {session.actionLine.trim()}
          </p>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-5">
        {usesDemoPlaceholderViewport ? (
          <>
            <div className="space-y-4 lg:col-span-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                CRM preview (live fields + captures)
              </p>
              <BrowserRunCrmPreview
                captured={expansion?.captured}
                session={session}
                task={task}
                running={running}
                loading={expansion === undefined}
              />
            </div>
            <div className="space-y-4 lg:col-span-2">
              <BrowserChromeWithAnimatedCursor
                session={session}
                running={running}
              />
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Planned actions
                </p>
                <pre className="mt-2 max-h-[140px] overflow-auto rounded-lg border border-border/60 bg-card p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {session.interactionSummary?.trim() ||
                    "Model actions (click, input_text, etc.) appear here each step."}
                </pre>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Activity log
                </p>
                <pre className="mt-2 max-h-[160px] overflow-auto rounded-lg border border-border/60 bg-card p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {session.log || "—"}
                </pre>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-4 lg:col-span-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {onCloud ? "Live browser" : "Screenshot (per step)"}
              </p>
              <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/20 shadow-sm">
                {running && session.liveViewUrl ? (
                  /* Watch-only: the frame ignores clicks and keys so a viewer cannot drive the browser. */
                  <iframe
                    src={session.liveViewUrl}
                    title="Live view of the browser worker"
                    className="pointer-events-none aspect-video w-full border-0 bg-background"
                    allow="autoplay"
                    tabIndex={-1}
                  />
                ) : frame ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={frame}
                    alt="Latest Browser Use viewport"
                    className="aspect-video w-full bg-background object-contain"
                    width={880}
                    height={520}
                  />
                ) : (
                  <div className="flex aspect-video items-center justify-center px-4 text-center text-sm text-muted-foreground">
                    {running
                      ? onCloud
                        ? "Starting a cloud browser…"
                        : "Waiting for the first screenshot from the runner…"
                      : onCloud
                        ? "The run has ended. What the worker did is in the activity log, and the result is on the task."
                        : "No screenshot for this run."}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Agent reasoning
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <ReasoningBlock label="Thinking" text={session.agentThinking} />
                  <ReasoningBlock
                    label="Previous step"
                    text={session.agentEvalPreviousGoal}
                  />
                  <ReasoningBlock label="Memory" text={session.agentMemory} />
                  <ReasoningBlock label="Next goal" text={session.agentNextGoal} />
                </div>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-2">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Planned actions
                </p>
                <pre className="mt-2 max-h-[220px] overflow-auto rounded-lg border border-border/60 bg-card p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {session.interactionSummary?.trim() ||
                    "Model actions (click, input_text, etc.) appear here each step."}
                </pre>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Activity log
                </p>
                <pre className="mt-2 max-h-[280px] overflow-auto rounded-lg border border-border/60 bg-card p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
                  {session.log || "—"}
                </pre>
              </div>
            </div>
          </>
        )}
      </div>

      {usesDemoPlaceholderViewport ? (
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Agent reasoning
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <ReasoningBlock label="Thinking" text={session.agentThinking} />
            <ReasoningBlock
              label="Previous step"
              text={session.agentEvalPreviousGoal}
            />
            <ReasoningBlock label="Memory" text={session.agentMemory} />
            <ReasoningBlock label="Next goal" text={session.agentNextGoal} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
