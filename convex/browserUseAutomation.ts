"use node";

import { v } from "convex/values";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  browserUseCloudKey,
  cancelCloudRun,
  createCloudRun,
  describeRunEvent,
  getCloudRun,
  getCloudRunEvents,
  liveViewUrlFromEvent,
  isTerminalRunStatus,
  type CloudRun,
} from "../lib/browser-use-cloud";

import { BROWSER_REFERENCE_CHARS, withReference } from "../lib/worker-knowledge";

const CLOUD_POLL_MS = 5_000;
const CLOUD_MAX_POLLS = 120; // about 10 minutes

function cloudTask(description: string): string {
  return `${description}\n\nWhen you finish, report what you did and the information you found.`;
}

function cloudExtract(run: CloudRun): string | null {
  if (run.result) return run.result;
  return run.output == null ? null : JSON.stringify(run.output);
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set in the Convex deployment environment.`);
  }
  return value;
}

export type BrowserUseScreenshot = {
  step: number;
  url: string;
  imageBase64: string | null;
};

export type BrowserUseRunResult = {
  success: boolean | null;
  extractedData: string | null;
  screenshots: BrowserUseScreenshot[];
  errors: string[];
  stepCount: number;
  taskId?: Id<"tasks">;
};

/** Returned when `workerId` is set: run continues in the background; open live view with `taskId`. */
export type BrowserUseStartedAsync = { taskId: Id<"tasks"> };

export type RunPlainEnglishTaskResult =
  | BrowserUseStartedAsync
  | BrowserUseRunResult;

type RunnerPayload = {
  success?: boolean | null;
  extractedData?: string | null;
  screenshots?: BrowserUseScreenshot[];
  errors?: string[];
  stepCount?: number;
  error?: string;
};

type LiveIngestPayload = {
  ingestUrl: string;
  secret: string;
  taskId: Id<"tasks">;
};

async function callRunner(body: {
  taskDescription: string;
  maxSteps: number;
  headless: boolean;
  live?: LiveIngestPayload;
}): Promise<Omit<BrowserUseRunResult, "taskId">> {
  const url = requireEnv("BROWSER_USE_RUNNER_URL");
  const secret = requireEnv("BROWSER_USE_RUNNER_SECRET");
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Runner-Secret": secret,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: RunnerPayload;
  try {
    json = JSON.parse(text) as RunnerPayload;
  } catch {
    throw new Error(
      `Browser Use runner returned non-JSON (HTTP ${res.status}): ${text.slice(0, 500)}`,
    );
  }
  if (!res.ok) {
    throw new Error(
      json.error ??
        `Browser Use runner HTTP ${res.status}: ${text.slice(0, 500)}`,
    );
  }
  if (json.error) {
    throw new Error(json.error);
  }
  return {
    success: json.success ?? null,
    extractedData: json.extractedData ?? null,
    screenshots: json.screenshots ?? [],
    errors: json.errors ?? [],
    stepCount: json.stepCount ?? (json.screenshots?.length ?? 0),
  };
}

type BrowserJobOutcome = {
  success: boolean | null;
  extractedData: string | null;
  errors: string[];
  stepCount: number;
  screenshotCount: number;
};

/** Closes out a browser task the same way for the cloud and the self-hosted runner. */
async function finishBrowserJob(
  ctx: ActionCtx,
  taskId: Id<"tasks">,
  workerId: Id<"workers">,
  core: BrowserJobOutcome,
): Promise<void> {
  const failed = core.success === false;
  await ctx.runMutation(internal.tasks.finishBrowserRunTask, {
    taskId,
    status: failed ? "failed" : "completed",
    transcript: core.extractedData ?? undefined,
    errorMessage: failed ? (core.errors[0] ?? "Browser task unsuccessful") : undefined,
  });
  await ctx.runMutation(internal.capturedData.insertBrowserUseCapture, {
    workerId,
    taskId,
    label: "Browser Use extraction",
    payload: core,
  });
  await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
    taskId,
    phase: failed ? "failed" : "completed",
    actionLine: failed ? (core.errors[0] ?? "Run unsuccessful").slice(0, 240) : "Run finished",
    appendLog: failed
      ? `\n[${new Date().toISOString()}] Failed: ${core.errors[0] ?? "unknown"}\n`
      : `\n[${new Date().toISOString()}] Completed\n`,
  });
  await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, { taskId });
}

/** Checks a Browser Use Cloud run and reschedules itself until it ends. */
export const pollCloudRun = internalAction({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    runId: v.string(),
    attempt: v.number(),
    /** Event cursor from the previous poll. */
    after: v.optional(v.number()),
  },
  handler: async (ctx, { taskId, workerId, runId, attempt, after }): Promise<void> => {
    const key = browserUseCloudKey();
    let run: CloudRun = { status: "", result: null, output: null, error: null, liveUrl: null };
    try {
      if (!key) throw new Error("BROWSER_USE_API_KEY was removed while the run was in progress.");
      run = await getCloudRun(key, runId);
    } catch (err) {
      run = { ...run, status: key ? "" : "failed", error: err instanceof Error ? err.message : String(err) };
    }

    // Status is read before events, so the last read happens after the run ends.
    let cursor = after;
    if (key) {
      try {
        let lines = "";
        let lastLine: string | undefined;
        let liveViewUrl: string | undefined;
        for (let pageNo = 0; pageNo < 5; pageNo++) {
          const page = await getCloudRunEvents(key, runId, cursor);
          for (const event of page.events) {
            liveViewUrl = liveViewUrlFromEvent(event) ?? liveViewUrl;
            const line = describeRunEvent(event);
            if (line) {
              lastLine = line;
              lines += `${line}\n`;
            }
          }
          cursor = page.nextAfter ?? cursor;
          if (!page.hasMore) break;
        }
        if (lines || liveViewUrl) {
          await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
            taskId,
            phase: "running",
            actionLine: lastLine?.slice(0, 240),
            appendLog: lines || undefined,
            liveViewUrl,
          });
        }
      } catch {
        /* the event log is a nicety; the run result does not depend on it */
      }
    }

    if (!isTerminalRunStatus(run.status)) {
      if (attempt < CLOUD_MAX_POLLS) {
        await ctx.scheduler.runAfter(CLOUD_POLL_MS, internal.browserUseAutomation.pollCloudRun, {
          taskId,
          workerId,
          runId,
          attempt: attempt + 1,
          after: cursor,
        });
        return;
      }
      run = { ...run, status: "failed", error: "The browser run did not finish in time." };
    }

    const ok = run.status === "completed";
    await finishBrowserJob(ctx, taskId, workerId, {
      success: ok,
      extractedData: cloudExtract(run),
      errors: ok
        ? []
        : [run.status === "cancelled" ? "The run was stopped." : (run.error ?? `Browser run ${run.status}`)],
      stepCount: 0,
      screenshotCount: 0,
    });
  },
});

export const runBrowserUseJob = internalAction({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    taskDescription: v.string(),
    maxSteps: v.number(),
    headless: v.boolean(),
  },
  handler: async (ctx, args): Promise<void> => {
    const liveIngestUrl = process.env.BROWSER_LIVE_INGEST_URL?.trim();
    const liveSecret = process.env.BROWSER_USE_RUNNER_SECRET?.trim();
    const live: LiveIngestPayload | undefined =
      liveIngestUrl && liveSecret
        ? {
            ingestUrl: liveIngestUrl,
            secret: liveSecret,
            taskId: args.taskId,
          }
        : undefined;

    // Preferred path: Browser Use Cloud (browser-use.com). The run is started here
    // and `pollCloudRun` finishes the task, so no action stays open while it works.
    const cloudKey = browserUseCloudKey();
    if (cloudKey) {
      try {
        const reference = await ctx.runQuery(internal.workerKnowledge.referenceForWorker, {
          workerId: args.workerId,
          maxChars: BROWSER_REFERENCE_CHARS,
        });
        const runId = await createCloudRun(cloudKey, {
          task: cloudTask(withReference(args.taskDescription, reference)),
        });
        await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
          taskId: args.taskId,
          phase: "running",
          actionLine: "Starting a cloud browser…",
          cloudRunId: runId,
          appendLog: `[${new Date().toISOString()}] Started on Browser Use Cloud\n`,
        });
        await ctx.scheduler.runAfter(CLOUD_POLL_MS, internal.browserUseAutomation.pollCloudRun, {
          taskId: args.taskId,
          workerId: args.workerId,
          runId,
          attempt: 1,
        });
      } catch (err) {
        await finishBrowserJob(ctx, args.taskId, args.workerId, {
          success: false,
          extractedData: null,
          errors: [err instanceof Error ? err.message : String(err)],
          stepCount: 0,
          screenshotCount: 0,
        });
      }
      return;
    }

    await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
      taskId: args.taskId,
      phase: "running",
      actionLine: "Connecting to Browser Use runner…",
      appendLog: `[${new Date().toISOString()}] Started automation\n`,
    });

    try {
      const core = await callRunner({
        taskDescription: args.taskDescription,
        maxSteps: args.maxSteps,
        headless: args.headless,
        live,
      });

      const failed = core.success === false;
      await ctx.runMutation(internal.tasks.finishBrowserRunTask, {
        taskId: args.taskId,
        status: failed ? "failed" : "completed",
        transcript: core.extractedData ?? undefined,
        errorMessage: failed
          ? (core.errors[0] ?? "Browser task unsuccessful")
          : undefined,
      });
      await ctx.runMutation(internal.capturedData.insertBrowserUseCapture, {
        workerId: args.workerId,
        taskId: args.taskId,
        label: "Browser Use extraction",
        payload: {
          success: core.success,
          extractedData: core.extractedData,
          stepCount: core.stepCount,
          screenshotCount: core.screenshots.length,
          errors: core.errors,
        },
      });
      await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
        taskId: args.taskId,
        phase: failed ? "failed" : "completed",
        actionLine: failed
          ? (core.errors[0] ?? "Run unsuccessful")
          : "Run finished",
        appendLog: failed
          ? `\n[${new Date().toISOString()}] Failed: ${core.errors[0] ?? "unknown"}\n`
          : `\n[${new Date().toISOString()}] Completed\n`,
      });
      await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
        taskId: args.taskId,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await ctx.runMutation(internal.tasks.finishBrowserRunTask, {
        taskId: args.taskId,
        status: "failed",
        errorMessage: msg,
      });
      await ctx.runMutation(internal.browserRuns.patchBrowserLiveSession, {
        taskId: args.taskId,
        phase: "failed",
        actionLine: msg.slice(0, 240),
        appendLog: `\n[${new Date().toISOString()}] Error: ${msg}\n`,
      });
      await ctx.scheduler.runAfter(0, internal.taskStructuredExtract.runForTask, {
        taskId: args.taskId,
      });
    }
  },
});

/**
 * Runs a plain-English browser task. With **`BROWSER_USE_API_KEY`** set it runs on Browser Use Cloud
 * (browser-use.com); otherwise it falls back to the self-hosted runner described below.
 *
 * With **`workerId`**: creates a task + live session, returns `{ taskId }` immediately, and runs the
 * job in the background (subscribe on `/dashboard/browser/live/[taskId]`). Step screenshots and
 * agent reasoning stream when **`BROWSER_LIVE_INGEST_URL`** points at your Convex HTTP route
 * `…/browser-live-step` (same secret as **`BROWSER_USE_RUNNER_SECRET`**).
 *
 * Without **`workerId`**: waits for the runner and returns the full result (no live row).
 */
export const runPlainEnglishTask = action({
  args: {
    taskDescription: v.string(),
    maxSteps: v.optional(v.number()),
    headless: v.optional(v.boolean()),
    workerId: v.optional(v.id("workers")),
  },
  handler: async (ctx, args): Promise<RunPlainEnglishTaskResult> => {
    if (args.workerId && !(await ctx.runQuery(api.workers.get, { id: args.workerId }))) {
      throw new Error("Worker not found");
    }
    const trimmed = args.taskDescription.trim();
    if (!trimmed) {
      throw new Error("taskDescription is empty.");
    }

    const maxSteps = Math.min(Math.max(args.maxSteps ?? 25, 1), 80);
    const headless = args.headless ?? true;

    if (args.workerId) {
      const browserTaskId = await ctx.runMutation(
        internal.tasks.insertBrowserRunTask,
        {
          workerId: args.workerId,
          triggerSource: "browser_use_automation",
        },
      );
      await ctx.runMutation(internal.browserRuns.createBrowserLiveSession, {
        taskId: browserTaskId,
        workerId: args.workerId,
      });
      await ctx.scheduler.runAfter(0, internal.browserUseAutomation.runBrowserUseJob, {
        taskId: browserTaskId,
        workerId: args.workerId,
        taskDescription: trimmed,
        maxSteps,
        headless,
      });
      return { taskId: browserTaskId };
    }

    const cloudKey = browserUseCloudKey();
    if (cloudKey) {
      const runId = await createCloudRun(cloudKey, { task: cloudTask(trimmed) });
      let run = await getCloudRun(cloudKey, runId);
      for (let i = 0; i < CLOUD_MAX_POLLS && !isTerminalRunStatus(run.status); i++) {
        await new Promise((resolve) => setTimeout(resolve, CLOUD_POLL_MS));
        run = await getCloudRun(cloudKey, runId);
      }
      const ok = run.status === "completed";
      return {
        success: ok,
        extractedData: cloudExtract(run),
        screenshots: [],
        errors: ok ? [] : [run.error ?? "The browser run did not finish."],
        stepCount: 0,
      };
    }

    return await callRunner({
      taskDescription: trimmed,
      maxSteps,
      headless,
    });
  },
});

/** Stops a browser run that is in progress on Browser Use Cloud. */
export const stopCloudRun = action({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }): Promise<{ stopped: boolean }> => {
    const session = await ctx.runQuery(api.browserLive.getByTaskId, { taskId });
    const key = browserUseCloudKey();
    const runId = session?.cloudRunId;
    if (!key || !runId) return { stopped: false };
    return { stopped: await cancelCloudRun(key, runId) };
  },
});
