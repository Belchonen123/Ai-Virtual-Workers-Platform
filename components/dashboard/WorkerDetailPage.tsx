"use client";

import { WorkerKnowledgeCard } from "@/components/dashboard/WorkerKnowledgeCard";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { browserAutomationTaskDescription } from "@/lib/browser-automation-task";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import { CapturedStructuredSection } from "@/components/dashboard/CapturedDataDisplay";
import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { TestRunVoiceDialog } from "@/components/dashboard/TestRunVoiceDialog";

type WorkerDetailPageProps = {
  workerId: string;
};

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "tasks", label: "Task History" },
  { id: "captured", label: "Captured Data" },
  { id: "configuration", label: "Configuration" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function WorkerDetailTabs({
  worker,
}: {
  worker: Doc<"workers">;
}) {
  const baseId = useId();
  const [tab, setTab] = useState<TabId>("overview");
  const tasks = useQuery(api.tasks.listByWorker, { workerId: worker._id });
  const captured = useQuery(api.capturedData.listByWorker, {
    workerId: worker._id,
    limit: 40,
  });

  const [brief, setBrief] = useState(
    () =>
      (typeof worker.browserUseConfig?.naturalLanguageTask === "string"
        ? worker.browserUseConfig.naturalLanguageTask
        : "") || "",
  );
  const [savingBrief, setSavingBrief] = useState(false);
  const updateBrief = useMutation(api.workers.updateBrowserTaskBrief);
  const compileBrowser = useAction(
    api.workerBrowserAgent.compileInstructionsFromDescription,
  );
  const [compiling, setCompiling] = useState(false);

  const isBrowser = worker.type.toLowerCase() === "browser";

  useEffect(() => {
    setBrief(
      (typeof worker.browserUseConfig?.naturalLanguageTask === "string"
        ? worker.browserUseConfig.naturalLanguageTask
        : "") || "",
    );
  }, [worker._id, worker.browserUseConfig?.naturalLanguageTask]);

  async function saveBrief() {
    if (!isBrowser) return;
    setSavingBrief(true);
    try {
      await updateBrief({ id: worker._id, naturalLanguageTask: brief });
      toast.success("Saved task brief");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSavingBrief(false);
    }
  }

  async function compileInstructions() {
    if (!isBrowser) return;
    setCompiling(true);
    try {
      const result = await compileBrowser({ workerId: worker._id, plainEnglish: brief });
      const preview = result.agentTaskPreview?.trim() ?? "";
      toast.success("Compiled Browser Use instructions", {
        description: preview
          ? preview.slice(0, 200) + (preview.length > 200 ? "…" : "")
          : "agentTask and steps are saved on this worker.",
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Compile failed");
    } finally {
      setCompiling(false);
    }
  }

  return (
    <div className="space-y-4 motion-safe:transition-opacity motion-safe:duration-200">
      <div
        role="tablist"
        aria-label="Worker sections"
        className="flex flex-wrap gap-1 border-b border-border/60"
      >
        {TABS.map((t) => {
          const selected = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${baseId}-${t.id}-tab`}
              aria-selected={selected}
              aria-controls={`${baseId}-${t.id}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={cn(
                "relative -mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors duration-200",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                selected
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-overview-panel`}
        aria-labelledby={`${baseId}-overview-tab`}
        hidden={tab !== "overview"}
        className="min-h-[100px]"
      >
        <div className="space-y-2.5">
          {worker.description ? (
            <div
              className={cn(
                "rounded-lg border border-border/60 bg-muted/20 px-3.5 py-2.5",
                dashSurface,
              )}
            >
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Description
              </p>
              <p className="mt-1 text-sm leading-relaxed text-foreground">
                {worker.description}
              </p>
            </div>
          ) : (
            <DashboardEmptyState
              className="py-5"
              title="No description yet"
              description="Add a short description so your team knows what this worker handles."
            />
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-tasks-panel`}
        aria-labelledby={`${baseId}-tasks-tab`}
        hidden={tab !== "tasks"}
        className="min-h-[100px]"
      >
        {tasks === undefined ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-10 animate-pulse rounded-md border border-border/40 bg-muted/30"
              />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <DashboardEmptyState
            className="py-5"
            title="No tasks yet"
            description="Runs for this worker will appear after you start a test call or browser job."
          />
        ) : (
          <ul className="space-y-2">
            {tasks.slice(0, 40).map((t) => (
              <li
                key={t._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-card px-3 py-2 text-[13px]"
              >
                <Link
                  href="/dashboard/tasks"
                  className="font-medium text-foreground hover:text-primary"
                >
                  {t.taskType} · {t.status}
                </Link>
                <span className="tabular-nums text-muted-foreground">
                  {t.startedAt
                    ? new Date(t.startedAt).toLocaleString()
                    : "Not started"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-captured-panel`}
        aria-labelledby={`${baseId}-captured-tab`}
        hidden={tab !== "captured"}
        className="min-h-[100px]"
      >
        {captured === undefined ? (
          <div className="h-24 animate-pulse rounded-lg border border-border/40 bg-muted/30" />
        ) : captured.length === 0 ? (
          <DashboardEmptyState
            className="py-5"
            title="No captured data"
            description="When tasks finish, transcripts and automation output are stored here. Claude also adds a structured summary row (task_structured_extract) when ANTHROPIC_API_KEY is set on Convex."
          />
        ) : (
          <ul className="space-y-2">
            {captured
              .slice()
              .sort((a, b) => {
                const pri = (k: string) => (k === "task_structured_extract" ? 0 : 1);
                const d = pri(a.kind) - pri(b.kind);
                if (d !== 0) return d;
                return b.capturedAt - a.capturedAt;
              })
              .map((row) => (
                <li
                  key={row._id}
                  className="rounded-lg border border-border/50 bg-muted/15 px-3 py-2 text-[13px]"
                >
                  <p className="font-medium text-foreground">
                    {row.label ?? row.kind}
                    <span className="ml-2 font-normal text-muted-foreground">
                      ({row.kind})
                    </span>
                  </p>
                  <div className="mt-2 space-y-2">
                    <CapturedStructuredSection row={row} />
                    <pre className="max-h-32 overflow-auto rounded bg-background/50 p-2 text-[11px] text-muted-foreground whitespace-pre-wrap">
                      {JSON.stringify(row.payload, null, 2)}
                    </pre>
                  </div>
                </li>
              ))}
          </ul>
        )}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-configuration-panel`}
        aria-labelledby={`${baseId}-configuration-tab`}
        hidden={tab !== "configuration"}
        className="min-h-[100px]"
      >
        {isBrowser ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">
                Plain English browser task
              </label>
              <textarea
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                rows={5}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                placeholder="Describe the sites, fields, and success criteria…"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingBrief}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                  onClick={() => void saveBrief()}
                >
                  {savingBrief ? "Saving…" : "Save brief"}
                </button>
                <button
                  type="button"
                  disabled={compiling}
                  className={cn(buttonVariants({ size: "sm" }))}
                  onClick={() => void compileInstructions()}
                >
                  {compiling ? "Compiling…" : "Compile with Claude"}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Save saves your brief. <strong>Compile with Claude</strong> turns it into Browser
                Use instructions (<code className="rounded bg-muted px-1 text-[11px]">agentTask</code>{" "}
                plus a step outline) on this worker. <strong>Test Run</strong> starts automation and
                opens the live view (per-step screenshots and model reasoning when Convex{" "}
                <code className="rounded bg-muted px-1 text-[10px]">BROWSER_LIVE_INGEST_URL</code> is
                set). You can also call{" "}
                <code className="rounded bg-muted px-1 text-[11px]">
                  browserUseAutomation.runPlainEnglishTask
                </code>{" "}
                from the backend.
              </p>
            </div>
            {(() => {
              const cfg = worker.browserUseConfig?.compiledSteps;
              const isObj = cfg !== null && cfg !== undefined && typeof cfg === "object";
              const agentTask = isObj && "agentTask" in cfg && typeof (cfg as { agentTask: unknown }).agentTask === "string"
                ? (cfg as { agentTask: string }).agentTask
                : null;
              const outputFmt =
                isObj &&
                "outputFormat" in cfg &&
                typeof (cfg as { outputFormat: unknown }).outputFormat === "string"
                  ? (cfg as { outputFormat: string }).outputFormat
                  : null;
              if (!cfg) return null;
              return (
                <div className="space-y-3">
                  {agentTask ? (
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Agent task (Browser Use)
                      </p>
                      <pre className="max-h-48 overflow-auto rounded-lg border border-border/50 bg-muted/20 p-3 text-[12px] leading-relaxed whitespace-pre-wrap">
                        {agentTask}
                      </pre>
                    </div>
                  ) : null}
                  {outputFmt ? (
                    <div className="space-y-1">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                        Expected output
                      </p>
                      <p className="text-sm text-foreground">{outputFmt}</p>
                    </div>
                  ) : null}
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Full compiled config (JSON)
                    </p>
                    <pre className="max-h-64 overflow-auto rounded-lg border border-border/50 bg-muted/20 p-3 text-[11px]">
                      {JSON.stringify(cfg, null, 2)}
                    </pre>
                  </div>
                </div>
              );
            })()}
          </div>
        ) : (
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              {worker.retellAgentId?.trim()
                ? "The voice agent for this worker is set up and ready to call."
                : "The voice agent is set up automatically from the description the first time this worker places a call. That first call takes a few seconds longer to start."}
            </p>
            {worker.retellAgentId?.trim() ? (
              <p className="text-xs">
                Agent id:{" "}
                <span className="font-mono text-foreground">
                  {worker.retellAgentId}
                </span>
              </p>
            ) : null}
            <pre className="max-h-48 overflow-auto rounded-lg border border-border/50 bg-muted/20 p-3 text-[11px] text-foreground">
              {JSON.stringify(worker.configuration, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

export function WorkerDetailPage({ workerId }: WorkerDetailPageProps) {
  const router = useRouter();
  const [testRunOpen, setTestRunOpen] = useState(false);
  const [browserStarting, setBrowserStarting] = useState(false);
  const runBrowserAutomation = useAction(api.browserUseAutomation.runPlainEnglishTask);

  const worker = useQuery(
    api.workers.get,
    workerId ? { id: workerId as Id<"workers"> } : "skip",
  );

  if (worker === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (worker === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/dashboard/workers"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Workers
        </Link>
        <DashboardEmptyState
          title="Worker not found"
          description="This worker may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const isVoiceWorker = worker.type.toLowerCase() === "voice";
  const isBrowserWorker = worker.type.toLowerCase() === "browser";
  const hasRetellAgent = Boolean(worker.retellAgentId?.trim());
  const resolvedWorkerId = worker._id;

  async function startBrowserTest() {
    const taskDescription = browserAutomationTaskDescription(worker);
    if (!taskDescription) {
      toast.error("Add a task brief (or compile) before running.");
      return;
    }
    setBrowserStarting(true);
    try {
      const result = await runBrowserAutomation({
        taskDescription,
        workerId: resolvedWorkerId,
      });
      if ("taskId" in result && !("success" in result)) {
        toast.success("Live run started", {
          description: "Streaming Browser Use steps on the next screen.",
        });
        router.push(`/dashboard/browser/live/${result.taskId}`);
        return;
      }
      if ("success" in result && result.success === false) {
        toast.error("Browser run finished without success", {
          description:
            result.errors[0] ??
            result.extractedData?.slice(0, 200) ??
            "Check captured data for details.",
        });
        return;
      }
      if ("success" in result) {
        const raw = result.extractedData?.trim() ?? "";
        const snippet = raw.slice(0, 280);
        toast.success("Browser automation finished", {
          description: snippet
            ? snippet + (raw.length > 280 ? "…" : "")
            : "Done.",
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Browser automation failed");
    } finally {
      setBrowserStarting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <Link
        href="/dashboard/workers"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      >
        ← Workers
      </Link>
      <header className="space-y-2 border-b border-border/60 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
            {worker.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {isVoiceWorker ? (
              <button
                type="button"
                title={
                  hasRetellAgent
                    ? "Place a test outbound call with this worker"
                    : "Sets up the voice agent, then places a test call"
                }
                className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                onClick={() => setTestRunOpen(true)}
              >
                Test Run
              </button>
            ) : null}
            {isBrowserWorker ? (
              <button
                type="button"
                disabled={browserStarting}
                title="Runs Browser Use on your configured runner (compiled agent task if present, otherwise saved brief). May take several minutes."
                className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                onClick={() => void startBrowserTest()}
              >
                {browserStarting ? "Running…" : "Test Run"}
              </button>
            ) : null}
            <span className={statusBadgeClassName(worker.status)}>
              {worker.status}
            </span>
          </div>
        </div>
        <p className="text-sm text-muted-foreground capitalize">{worker.type}</p>
      </header>
      <WorkerKnowledgeCard key={worker._id} worker={worker} />

      <WorkerDetailTabs worker={worker} />
      {isVoiceWorker ? (
        <TestRunVoiceDialog
          open={testRunOpen}
          onOpenChange={setTestRunOpen}
          workerId={worker._id}
          workerName={worker.name}
        />
      ) : null}
    </div>
  );
}
