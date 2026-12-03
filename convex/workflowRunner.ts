import { internalAction, internalMutation } from "./_generated/server";
import { query } from "./functions";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  runWorkflowStep,
  type ActionResult,
  type WorkflowRunLike,
  type WorkflowStep,
} from "./workflowActions";

const STALE_PROCESSING_MS = 15 * 60 * 1000;

function parseWorkflowSteps(raw: unknown): WorkflowStep[] {
  if (!Array.isArray(raw)) return [];
  const out: WorkflowStep[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const id = o.id;
    const kind = o.kind;
    if (typeof id !== "string" || typeof kind !== "string") continue;
    const cfg = o.config;
    out.push({
      id,
      kind,
      config:
        cfg && typeof cfg === "object" && !Array.isArray(cfg)
          ? (cfg as Record<string, unknown>)
          : {},
      next: typeof o.next === "string" ? o.next : undefined,
      branches: Array.isArray(o.branches)
        ? (o.branches as WorkflowStep["branches"])
        : undefined,
    });
  }
  return out;
}

function resolveCurrentStep(
  steps: WorkflowStep[],
  currentStepId: string | undefined,
): WorkflowStep | null {
  if (steps.length === 0) return null;
  if (!currentStepId) return steps[0] ?? null;
  return steps.find((s) => s.id === currentStepId) ?? null;
}

function pickNextStepId(step: WorkflowStep, result: ActionResult): string | undefined {
  if (step.kind === "if_condition" && "ok" in result && result.ok) {
    const out = result.output;
    if (out && typeof out === "object" && !Array.isArray(out)) {
      const rec = out as Record<string, unknown>;
      const branchKey = rec.branchKey === "false" ? "false" : rec.branchKey === "true" ? "true" : null;
      if (branchKey && step.branches?.length) {
        const br = step.branches.find(
          (b) => (b as { key?: string }).key === branchKey,
        );
        if (br?.nextId) {
          return br.nextId;
        }
      }
      const nextId = rec.nextId;
      if (typeof nextId === "string" && nextId.length > 0) {
        return nextId;
      }
      const matched = rec.branchMatched === true;
      if (step.branches?.length) {
        const branch = step.branches.find((b) =>
          matched ? Boolean(b.condition) : false,
        );
        if (branch?.nextId) {
          return branch.nextId;
        }
        if (!matched) {
          const fBranch = step.branches.find(
            (b) => b.condition === false || (b as { key?: string }).key === "false",
          );
          if (fBranch?.nextId) {
            return fBranch.nextId;
          }
        }
      }
    }
  }
  const n = step.next;
  return typeof n === "string" && n.length > 0 ? n : undefined;
}

export const tryAdvanceAcquire = internalMutation({
  args: { runId: v.id("workflowRuns") },
  handler: async (ctx, { runId }) => {
    const now = Date.now();
    const run = await ctx.db.get(runId);
    if (!run) {
      return { kind: "noop" };
    }

    if (
      run.processingStepId &&
      run.processingStartedAt != null &&
      now - run.processingStartedAt > STALE_PROCESSING_MS
    ) {
      await ctx.db.patch(runId, {
        processingStepId: undefined,
        processingStartedAt: undefined,
        status: "failed",
        error: "Workflow step timed out (no completion).",
        completedAt: now,
      });
      return { kind: "noop" };
    }

    if (run.status !== "running") {
      return { kind: "noop" };
    }

    if (run.processingStepId) {
      return { kind: "busy" };
    }

    const wf = await ctx.db.get(run.workflowId);
    if (!wf) {
      await ctx.db.patch(runId, {
        status: "failed",
        error: "Workflow definition not found.",
        completedAt: now,
      });
      return { kind: "noop" };
    }

    const steps = parseWorkflowSteps(wf.steps);
    const step = resolveCurrentStep(steps, run.currentStepId);
    if (!step) {
      await ctx.db.patch(runId, {
        status: "failed",
        error: run.currentStepId
          ? `Unknown workflow step id: ${run.currentStepId}`
          : "Workflow has no steps.",
        completedAt: now,
      });
      return { kind: "noop" };
    }

    await ctx.db.patch(runId, {
      processingStepId: step.id,
      processingStartedAt: now,
    });

    const contact = run.contactId
      ? await ctx.db.get(run.contactId)
      : null;
    const workspace = await ctx.db.get(run.workspaceId);

    return {
      kind: "acquired",
      step,
      run: {
        workspaceId: run.workspaceId,
        workflowId: run.workflowId,
        ...(run.contactId ? { contactId: run.contactId } : {}),
        triggerEvent: run.triggerEvent as Record<string, unknown>,
        status: run.status,
        ...(run.currentStepId != null && run.currentStepId !== ""
          ? { currentStepId: run.currentStepId }
          : {}),
        stepHistory: run.stepHistory as Record<string, unknown>[],
        startedAt: run.startedAt,
      },
      contact,
      workspace,
      startedAt: now,
    };
  },
});

const advanceResultValidator = v.union(
  v.object({ ok: v.literal(true), output: v.optional(v.any()) }),
  v.object({ ok: v.literal(false), error: v.string() }),
  v.object({ wait: v.object({ until: v.number() }) }),
);

export const applyAdvanceResult = internalMutation({
  args: {
    runId: v.id("workflowRuns"),
    stepId: v.string(),
    stepKind: v.string(),
    config: v.record(v.string(), v.any()),
    startedAt: v.number(),
    result: advanceResultValidator,
  },
  handler: async (ctx, args) => {
    const { runId, stepId, stepKind, config, startedAt, result } = args;
    const now = Date.now();
    const run = await ctx.db.get(runId);
    if (!run) {
      return;
    }
    if (run.processingStepId !== stepId) {
      return;
    }

    const baseHistory = [...run.stepHistory];

    if ("wait" in result) {
      const entry = {
        stepId,
        kind: stepKind,
        config,
        startedAt,
        awaitingUntil: result.wait.until,
        result,
      };
      await ctx.db.patch(runId, {
        processingStepId: undefined,
        processingStartedAt: undefined,
        status: "waiting",
        waitingUntil: result.wait.until,
        stepHistory: [...baseHistory, entry],
      });
      return;
    }

    if ("ok" in result && result.ok === false) {
      const entry = {
        stepId,
        kind: stepKind,
        config,
        startedAt,
        completedAt: now,
        durationMs: now - startedAt,
        result,
      };
      await ctx.db.patch(runId, {
        processingStepId: undefined,
        processingStartedAt: undefined,
        status: "failed",
        error: result.error,
        stepHistory: [...baseHistory, entry],
        completedAt: now,
      });
      return;
    }

    const entry = {
      stepId,
      kind: stepKind,
      config,
      startedAt,
      completedAt: now,
      durationMs: now - startedAt,
      result,
    };

    const wf = await ctx.db.get(run.workflowId);
    const steps = parseWorkflowSteps(wf?.steps);
    const stepObj = steps.find((s) => s.id === stepId);
    if (!stepObj) {
      await ctx.db.patch(runId, {
        processingStepId: undefined,
        processingStartedAt: undefined,
        status: "failed",
        error: "Step missing from workflow definition.",
        stepHistory: [...baseHistory, entry],
        completedAt: now,
      });
      return;
    }

    const nextId = pickNextStepId(stepObj, result);
    if (nextId && !steps.some((s) => s.id === nextId)) {
      await ctx.db.patch(runId, {
        processingStepId: undefined,
        processingStartedAt: undefined,
        status: "failed",
        error: `Invalid next step id: ${nextId}`,
        stepHistory: [...baseHistory, entry],
        completedAt: now,
      });
      return;
    }

    const hasNext = Boolean(nextId);

    await ctx.db.patch(runId, {
      processingStepId: undefined,
      processingStartedAt: undefined,
      stepHistory: [...baseHistory, entry],
      ...(hasNext
        ? { currentStepId: nextId, status: "running" as const }
        : {
            status: "completed" as const,
            currentStepId: undefined,
            completedAt: now,
          }),
    });

    if (hasNext) {
      await ctx.scheduler.runAfter(0, internal.workflowRunner.advance, {
        runId,
      });
    }
  },
});

export const wakeWaitingRuns = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const candidates = await ctx.db
      .query("workflowRuns")
      .withIndex("by_waitingUntil", (q) => q.lte("waitingUntil", now))
      .collect();

    for (const run of candidates) {
      const fresh = await ctx.db.get(run._id);
      if (
        !fresh ||
        fresh.status !== "waiting" ||
        fresh.waitingUntil == null ||
        fresh.waitingUntil > now
      ) {
        continue;
      }

      const wf = await ctx.db.get(fresh.workflowId);
      if (!wf) {
        await ctx.db.patch(fresh._id, {
          status: "failed",
          error: "Workflow missing when resuming wait.",
          waitingUntil: undefined,
          completedAt: now,
        });
        continue;
      }

      const steps = parseWorkflowSteps(wf.steps);
      const step = resolveCurrentStep(steps, fresh.currentStepId);

      if (!step) {
        await ctx.db.patch(fresh._id, {
          status: "failed",
          error: "Unknown workflow step when resuming wait.",
          waitingUntil: undefined,
          completedAt: now,
        });
        continue;
      }

      const h = [...fresh.stepHistory];
      if (step.kind === "wait") {
        const last = h[h.length - 1] as Record<string, unknown> | undefined;
        if (
          last &&
          last.awaitingUntil != null &&
          last.stepId === step.id
        ) {
          h[h.length - 1] = {
            ...last,
            completedAt: now,
            durationMs: now - Number(last.startedAt ?? now),
            awaitingUntil: undefined,
            result: {
              ok: true,
              output: {
                resumedFromWait: true,
                scheduledUntil: fresh.waitingUntil,
              },
            },
          };
        }
      }

      const nextId =
        step && typeof step.next === "string" ? step.next : undefined;
      const hasNext = Boolean(nextId && steps.some((s) => s.id === nextId));

      if (nextId && !hasNext) {
        await ctx.db.patch(fresh._id, {
          status: "failed",
          error: `Invalid next step after wait: ${nextId}`,
          waitingUntil: undefined,
          stepHistory: h,
          completedAt: now,
        });
        continue;
      }

      await ctx.db.patch(fresh._id, {
        status: hasNext ? "running" : "completed",
        waitingUntil: undefined,
        stepHistory: h,
        ...(hasNext
          ? { currentStepId: nextId }
          : { currentStepId: undefined, completedAt: now }),
      });

      if (hasNext) {
        await ctx.scheduler.runAfter(0, internal.workflowRunner.advance, {
          runId: fresh._id,
        });
      }
    }
  },
});

/**
 * Advance one workflow step (loads graph, runs P6.3 action, persists).
 * Scheduled after dispatch, after each successful step, and after wait wake.
 */
export const advance = internalAction({
  args: { runId: v.id("workflowRuns") },
  handler: async (ctx, { runId }) => {
    const acq = await ctx.runMutation(internal.workflowRunner.tryAdvanceAcquire, {
      runId,
    });
    if (acq.kind !== "acquired") {
      return;
    }
    type Acquired = {
      kind: "acquired";
      step: WorkflowStep;
      run: {
        workspaceId: Id<"workspaces">;
        workflowId: Id<"workflows">;
        contactId?: Id<"contacts">;
        triggerEvent: Record<string, unknown>;
        status: string;
        currentStepId?: string;
        stepHistory: Record<string, unknown>[];
        startedAt: number;
      };
      contact: Doc<"contacts"> | null;
      workspace: Doc<"workspaces"> | null;
      startedAt: number;
    };
    const { step, run: runSnapshot, contact, workspace, startedAt } =
      acq as Acquired;

    const runLike: WorkflowRunLike = {
      _id: runId,
      workspaceId: runSnapshot.workspaceId,
      workflowId: runSnapshot.workflowId,
      ...(runSnapshot.contactId ? { contactId: runSnapshot.contactId } : {}),
      triggerEvent: runSnapshot.triggerEvent,
      status: runSnapshot.status,
      ...(runSnapshot.currentStepId != null &&
      runSnapshot.currentStepId !== ""
        ? { currentStepId: runSnapshot.currentStepId }
        : {}),
      stepHistory: runSnapshot.stepHistory,
      startedAt: runSnapshot.startedAt,
    };

    const result: ActionResult = await runWorkflowStep(ctx, {
      run: runLike,
      step,
      contact: contact ?? null,
      workspace: workspace ?? null,
    });

    await ctx.runMutation(internal.workflowRunner.applyAdvanceResult, {
      runId,
      stepId: step.id,
      stepKind: step.kind,
      config: step.config,
      startedAt,
      result,
    });
  },
});

export const getRun = query({
  args: { runId: v.id("workflowRuns") },
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (!run) {
      return null;
    }
    const workflow = await ctx.db.get(run.workflowId);
    const contact = run.contactId ? await ctx.db.get(run.contactId) : null;
    return { run, workflow, contact };
  },
});

export const listRecentRuns = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const lim = Math.min(Math.max(limit ?? 40, 1), 100);
    return await ctx.db.query("workflowRuns").order("desc").take(lim);
  },
});
