"use node";

import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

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
 * Runs Browser Use (open-source TypeScript port + Playwright) **via your self-hosted runner**.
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

    return await callRunner({
      taskDescription: trimmed,
      maxSteps,
      headless,
    });
  },
});
