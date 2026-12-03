import { action, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  buildSimulatedStepsFromWorker,
  enrichLegacyCompiledSteps,
} from "./demoBrowserFlows";
import { browserQuickRunTaskDescription } from "./browserTaskDescription";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

/** @internal Seed a browser task in queued state. */
export const createQueuedBrowserTask = internalMutation({
  args: {
    workerId: v.id("workers"),
    triggerSource: v.string(),
  },
  handler: async (ctx, { workerId, triggerSource }) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, await ctx.db.get(workerId));
    return await ctx.db.insert("tasks", {
      workerId,
      taskType: "browser",
      status: "queued",
      triggerSource,
      workspaceId,
    });
  },
});

/** @internal Create / replace live session row for UI streaming. */
export const createBrowserLiveSession = internalMutation({
  args: { taskId: v.id("tasks"), workerId: v.id("workers") },
  handler: async (ctx, { taskId, workerId }) => {
    const now = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, await ctx.db.get(taskId));
    const existing = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        phase: "loading",
        log: "",
        updatedAt: now,
      });
      return existing._id;
    }
    return await ctx.db.insert("browserLiveSessions", {
      taskId,
      workerId,
      phase: "loading",
      log: "",
      updatedAt: now,
      createdAt: now,
      workspaceId,
    });
  },
});

/** @internal Patch streaming fields while the run progresses. */
export const patchBrowserLiveSession = internalMutation({
  args: {
    taskId: v.id("tasks"),
    phase: v.string(),
    currentUrl: v.optional(v.string()),
    currentTitle: v.optional(v.string()),
    screenshotUrl: v.optional(v.string()),
    actionLine: v.optional(v.string()),
    appendLog: v.optional(v.string()),
    stepNumber: v.optional(v.number()),
    agentThinking: v.optional(v.string()),
    agentEvalPreviousGoal: v.optional(v.string()),
    agentMemory: v.optional(v.string()),
    agentNextGoal: v.optional(v.string()),
    interactionSummary: v.optional(v.string()),
    cloudRunId: v.optional(v.string()),
    liveViewUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .unique();
    if (!row) {
      return;
    }
    const now = Date.now();
    const ended = args.phase === "completed" || args.phase === "failed";
    const log =
      args.appendLog !== undefined
        ? `${row.log}${args.appendLog}`.slice(-12000)
        : row.log;
    await ctx.db.patch(row._id, {
      phase: args.phase,
      currentUrl: args.currentUrl ?? row.currentUrl,
      currentTitle: args.currentTitle ?? row.currentTitle,
      screenshotUrl: args.screenshotUrl ?? row.screenshotUrl,
      actionLine: args.actionLine ?? row.actionLine,
      cloudRunId: args.cloudRunId ?? row.cloudRunId,
      // The live link stops working when the run ends, so do not keep it around.
      liveViewUrl: ended ? undefined : (args.liveViewUrl ?? row.liveViewUrl),
      log,
      updatedAt: now,
      stepNumber: args.stepNumber ?? row.stepNumber,
      agentThinking: args.agentThinking ?? row.agentThinking,
      agentEvalPreviousGoal:
        args.agentEvalPreviousGoal ?? row.agentEvalPreviousGoal,
      agentMemory: args.agentMemory ?? row.agentMemory,
      agentNextGoal: args.agentNextGoal ?? row.agentNextGoal,
      interactionSummary: args.interactionSummary ?? row.interactionSummary,
    });
  },
});

/** @internal Ingest one Browser Use step (HTTP from runner). Screenshot blob must be stored in an action/http handler first (`ctx.storage.store`). */
export const ingestBrowserLiveStep = internalMutation({
  args: {
    taskId: v.id("tasks"),
    stepNumber: v.number(),
    phase: v.string(),
    currentUrl: v.optional(v.string()),
    currentTitle: v.optional(v.string()),
    agentThinking: v.optional(v.string()),
    agentEvalPreviousGoal: v.optional(v.string()),
    agentMemory: v.optional(v.string()),
    agentNextGoal: v.optional(v.string()),
    interactionSummary: v.optional(v.string()),
    actionLine: v.optional(v.string()),
    /** Set when the HTTP action uploaded a new screenshot via `ctx.storage.store`. */
    newScreenshotStorageId: v.optional(v.id("_storage")),
    appendLog: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", args.taskId))
      .unique();
    if (!row) {
      return;
    }

    let screenshotStorageId = row.screenshotStorageId;
    if (args.newScreenshotStorageId !== undefined) {
      if (screenshotStorageId) {
        await ctx.storage.delete(screenshotStorageId);
      }
      screenshotStorageId = args.newScreenshotStorageId;
    }

    const now = Date.now();
    const log =
      args.appendLog !== undefined
        ? `${row.log}${args.appendLog}`.slice(-12000)
        : row.log;

    await ctx.db.patch(row._id, {
      phase: args.phase,
      stepNumber: args.stepNumber,
      currentUrl: args.currentUrl ?? row.currentUrl,
      currentTitle: args.currentTitle ?? row.currentTitle,
      screenshotStorageId,
      agentThinking: args.agentThinking ?? row.agentThinking,
      agentEvalPreviousGoal: args.agentEvalPreviousGoal ?? row.agentEvalPreviousGoal,
      agentMemory: args.agentMemory ?? row.agentMemory,
      agentNextGoal: args.agentNextGoal ?? row.agentNextGoal,
      interactionSummary: args.interactionSummary ?? row.interactionSummary,
      actionLine: args.actionLine ?? row.actionLine,
      log,
      updatedAt: now,
    });
  },
});

/** @internal Mark browser task running / terminal state + optional captured rows + webhook. */
export const finalizeBrowserTask = internalMutation({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    success: v.boolean(),
    runLog: v.string(),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, { taskId, workerId, success, runLog, errorMessage }) => {
    const now = Date.now();
    const task = await ctx.db.get(taskId);
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, task);
    if (!task) {
      return;
    }
    const started = task.startedAt ?? now;
    await ctx.db.patch(taskId, {
      status: success ? "completed" : "failed",
      completedAt: now,
      duration: now - started,
      transcript: runLog.slice(0, 8000),
      errorMessage: success ? undefined : errorMessage,
    });

    await ctx.db.patch(workerId, { lastRun: now });

    const live = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .unique();
    if (live) {
      await ctx.db.patch(live._id, {
        phase: success ? "completed" : "failed",
        actionLine: success ? "Run finished" : "Run failed",
        log: runLog.slice(-12000),
        updatedAt: now,
      });
    }

    if (success) {
      const worker = await ctx.db.get(workerId);
      const cfg =
        worker?.configuration && typeof worker.configuration === "object"
          ? (worker.configuration as Record<string, unknown>)
          : {};
      const templateId =
        typeof cfg.templateId === "string" ? cfg.templateId : undefined;
      const isDemo = cfg.demo === true;

      const captured = await ctx.db
        .query("capturedData")
        .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
        .collect();
      const hasKind = (kind: string) => captured.some((c) => c.kind === kind);

      if (!hasKind("browser_run_summary")) {
        await ctx.db.insert("capturedData", {
          workerId,
          taskId,
          kind: "browser_run_summary",
          label: "Automation log snapshot",
          payload: {
            logPreview: runLog.slice(0, 2500),
            lineCount: runLog.split("\n").length,
          },
          capturedAt: now,
          workspaceId,
        });
      }

      if (isDemo && templateId === "scheduling_assistant") {
        if (!hasKind("appointment_confirmation")) {
          await ctx.db.insert("capturedData", {
            workerId,
            taskId,
            kind: "appointment_confirmation",
            label: "EHR booking — finalized",
            payload: {
              confirmationId: "CC-7Q8M-992",
              startIso: "2026-05-01T20:20:00.000Z",
              endIso: "2026-05-01T21:00:00.000Z",
              location: "River East — Cardiology Suite 3",
              providerName: "Dr. Anika Patel",
              visitType: "New patient — specialty follow-up",
              copayNotes: "$40 specialist — at check-in",
              deepLinkExpiresInMin: 15,
            },
            capturedAt: now,
            workspaceId,
          });
        }
        if (!hasKind("scheduling_slot_analysis")) {
          await ctx.db.insert("capturedData", {
            workerId,
            taskId,
            kind: "scheduling_slot_analysis",
            label: "Slot ranking (demo)",
            payload: {
              selectedSlotId: "SLOT-44F9A",
              score: 0.92,
              alternatives: [
                { slotId: "SLOT-51B2", startIso: "2026-04-30T13:10:00.000Z" },
                { slotId: "SLOT-60C1", startIso: "2026-05-02T16:40:00.000Z" },
              ],
              constraintsNote:
                "Filtered: in-person cardiology, 14d window, avoid anesthesia hold conflict.",
            },
            capturedAt: now,
            workspaceId,
          });
        }
      } else if (isDemo && worker?.type === "browser") {
        if (!hasKind("ops_run_handoff")) {
          await ctx.db.insert("capturedData", {
            workerId,
            taskId,
            kind: "ops_run_handoff",
            label: "Ops queue handoff (demo)",
            payload: {
              taskId: "TASK-7781",
              summary:
                "Vendor callback auth failure — rotate signing key per runbook 4.2; replay evt_19aac.",
              auditHash: "sim_demo_7f3a91",
              safeMode: true,
            },
            capturedAt: now,
            workspaceId,
          });
        }
      }
    } else {
      let newExceptionId: Id<"exceptions"> | null = null;
      const ex = await ctx.db
        .query("exceptions")
        .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
        .first();
      if (!ex) {
        newExceptionId = await ctx.db.insert("exceptions", {
          workerId,
          taskId,
          severity: "medium",
          category: "automation_failure",
          status: "open",
          title: "Browser task failed",
          errorMessage: errorMessage ?? "Unknown error",
          createdAt: now,
          workspaceId,
        });
      }
      if (newExceptionId) {
        await ctx.scheduler.runAfter(
          0,
          internal.integrationWebhooks.deliverExceptionEvent,
          { exceptionId: newExceptionId },
        );
      }
    }

    await ctx.scheduler.runAfter(0, internal.integrationWebhooks.deliverTaskEvent, {
      taskId,
    });
    await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
      taskId,
    });
  },
});

export const markBrowserTaskInProgress = internalMutation({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }) => {
    const now = Date.now();
    const task = await ctx.db.get(taskId);
    await ctx.db.patch(taskId, {
      status: "in_progress",
      startedAt: task?.startedAt ?? now,
    });
  },
});

type LegacyCompiledStep = {
  url: string;
  title: string;
  actionLine: string;
  screenshotSeed: string;
};

function stepsFromConfig(
  compiled: unknown,
): LegacyCompiledStep[] | null {
  if (!compiled || typeof compiled !== "object") {
    return null;
  }
  const c = compiled as Record<string, unknown>;
  const raw = c.steps;
  if (Array.isArray(raw) && raw.length > 0) {
    const out: LegacyCompiledStep[] = [];
    for (let i = 0; i < raw.length; i++) {
      const s = raw[i];
      if (!s || typeof s !== "object") {
        continue;
      }
      const o = s as Record<string, unknown>;
      out.push({
        url: typeof o.url === "string" ? o.url : "https://example.com",
        title: typeof o.title === "string" ? o.title : "Page",
        actionLine:
          typeof o.action === "string"
            ? o.action
            : typeof o.actionLine === "string"
              ? o.actionLine
              : `Step ${i + 1}`,
        screenshotSeed:
          typeof o.screenshotSeed === "string" ? o.screenshotSeed : `s${i}`,
      });
    }
    return out.length ? out : null;
  }
  if (typeof c.agentTask === "string" && c.agentTask.trim()) {
    return [
      {
        url: "https://example.com",
        title: "Browser Use task",
        actionLine: c.agentTask.trim().slice(0, 220),
        screenshotSeed: "browser-use-task",
      },
    ];
  }
  return null;
}

/**
 * Starts a browser demo or API-triggered run.
 *
 * When **`BROWSER_USE_RUNNER_URL`** and **`BROWSER_USE_RUNNER_SECRET`** are set on the Convex
 * deployment, enqueues the same **Browser Use** job as the dashboard (`runBrowserUseJob`): real
 * Playwright + runner, optional live step ingest via **`BROWSER_LIVE_INGEST_URL`**.
 *
 * Otherwise falls back to the scripted simulation (`browser_simulation` trigger) so the UI still works locally.
 */
export const startSimulatedRun = action({
  args: {
    workerId: v.id("workers"),
    triggerSource: v.optional(v.string()),
  },
  handler: async (ctx, { workerId, triggerSource }) => {
    const worker = await ctx.runQuery(api.workers.get, { id: workerId });
    if (!worker) {
      throw new Error("Worker not found.");
    }
    if (worker.type.toLowerCase() !== "browser") {
      throw new Error("This action is for browser-type workers only.");
    }

    const runnerUrl = process.env.BROWSER_USE_RUNNER_URL?.trim();
    const runnerSecret = process.env.BROWSER_USE_RUNNER_SECRET?.trim();
    // Browser Use Cloud (browser-use.com) is preferred; the self-hosted runner is the fallback.
    const cloudKey = process.env.BROWSER_USE_API_KEY?.trim();
    if (cloudKey || (runnerUrl && runnerSecret)) {
      const taskDescription = browserQuickRunTaskDescription(worker);
      if (!taskDescription.trim()) {
        throw new Error(
          "No browser task text: set naturalLanguageTask or worker description before running.",
        );
      }
      const liveTrigger =
        triggerSource?.trim() && triggerSource !== "browser_simulation"
          ? triggerSource.trim()
          : "browser_use_automation";
      const taskId: Id<"tasks"> = await ctx.runMutation(
        internal.tasks.insertBrowserRunTask,
        {
          workerId,
          triggerSource: liveTrigger,
        },
      );
      await ctx.runMutation(internal.browserRuns.createBrowserLiveSession, {
        taskId,
        workerId,
      });
      await ctx.scheduler.runAfter(
        0,
        internal.browserUseAutomation.runBrowserUseJob,
        {
          taskId,
          workerId,
          taskDescription,
          maxSteps: 25,
          headless: true,
        },
      );
      return { taskId, runnerMode: "live" as const };
    }

    const taskId: Id<"tasks"> = await ctx.runMutation(
      internal.browserRuns.createQueuedBrowserTask,
      {
        workerId,
        triggerSource: triggerSource ?? "browser_simulation",
      },
    );

    await ctx.runMutation(internal.browserRuns.createBrowserLiveSession, {
      taskId,
      workerId,
    });

    await ctx.runMutation(internal.browserRuns.markBrowserTaskInProgress, {
      taskId,
    });

    const compiled = worker.browserUseConfig?.compiledSteps;
    const legacy = stepsFromConfig(compiled);
    const steps =
      legacy && legacy.length > 0
        ? enrichLegacyCompiledSteps(legacy)
        : buildSimulatedStepsFromWorker({
            name: worker.name,
            configuration:
              worker.configuration && typeof worker.configuration === "object"
                ? (worker.configuration as Record<string, unknown>)
                : {},
          });

    let log = `[${new Date().toISOString()}] Started browser run for ${worker.name}\n`;
    await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
      taskId,
      phase: "booting",
      stepNumber: 0,
      actionLine: "Spawning isolated browser context (simulation)",
      agentThinking:
        "Allocating read-only demo profile and attaching policy hints from the worker template.",
      agentEvalPreviousGoal: "N/A (run start)",
      agentMemory: `Worker: ${worker.name}`,
      agentNextGoal:
        "Run scripted navigation loop; stream state to Convex after each beat.",
      interactionSummary: JSON.stringify(
        { mode: "simulation", steps: steps.length },
        null,
        2,
      ),
      appendLog: log,
    });

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      await new Promise((r) => setTimeout(r, step.delayMs));
      const shot = `https://picsum.photos/seed/${encodeURIComponent(step.screenshotSeed)}/880/520`;
      log += `[${new Date().toISOString()}] ${step.actionLine}\n`;
      await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
        taskId,
        phase: step.phase,
        stepNumber: i + 1,
        currentUrl: step.url,
        currentTitle: step.title,
        screenshotUrl: shot,
        actionLine: step.actionLine,
        agentThinking: step.agentThinking,
        agentEvalPreviousGoal: step.agentEvalPreviousGoal,
        agentMemory: step.agentMemory,
        agentNextGoal: step.agentNextGoal,
        interactionSummary: step.interactionSummary,
        appendLog: `[${new Date().toISOString()}] ${step.actionLine}\n`,
      });
    }

    await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
      taskId,
      phase: "wrapping_up",
      stepNumber: steps.length + 1,
      actionLine: "Flushing telemetry and closing browser lease",
      agentThinking:
        "No further DOM actions. Verifying screenshot buffers delivered and preparing structured captures.",
      agentEvalPreviousGoal: `Completed ${steps.length} simulation beats.`,
      agentMemory: "Lease TTL: expired gracefully.",
      agentNextGoal: "Signal task completion to dashboard subscribers.",
      interactionSummary: '{"tool":"finalize","ok":true}',
      appendLog: `[${new Date().toISOString()}] Simulation complete.\n`,
    });

    await ctx.runMutation(internal.browserRuns.finalizeBrowserTask, {
      taskId,
      workerId,
      success: true,
      runLog: log,
    });

    return { taskId, runnerMode: "simulation" as const };
  },
});
