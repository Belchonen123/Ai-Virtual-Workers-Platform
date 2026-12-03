/**
 * P8.3 — Drip sequences: workflows with `trigger.kind === "contact.tagged"` + `sequence: true`.
 * Runner: existing workflow engine (P6). Enrollment: tagging a contact (bulk tag / setTags).
 */

import { query, internalMutation } from "./_generated/server";
import { v } from "convex/values";

const DEFAULT_SLUG = "default";

export const listForDefaultWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_SLUG))
      .unique();
    if (!ws) {
      return [];
    }
    const rows = await ctx.db
      .query("workflows")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", ws._id))
      .collect();
    const sequences = rows.filter((w) => {
      const t = w.trigger as Record<string, unknown>;
      return t.sequence === true && t.kind === "contact.tagged";
    });
    sequences.sort((a, b) => b.updatedAt - a.updatedAt);
    return sequences;
  },
});

/**
 * When a contact sends an inbound message, stop their active sequence runs
 * (workflows whose trigger has cancel_on_reply: true).
 */
export const cancelRunsOnInboundReply = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
  },
  handler: async (ctx, { workspaceId, contactId }) => {
    const runs = await ctx.db
      .query("workflowRuns")
      .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
      .collect();
    const now = Date.now();
    for (const run of runs) {
      if (run.workspaceId !== workspaceId) {
        continue;
      }
      if (run.status !== "running" && run.status !== "waiting") {
        continue;
      }
      const wf = await ctx.db.get(run.workflowId);
      if (!wf) {
        continue;
      }
      const trig = wf.trigger as Record<string, unknown>;
      if (trig.cancel_on_reply !== true) {
        continue;
      }
      await ctx.db.patch(run._id, {
        status: "canceled",
        completedAt: now,
        waitingUntil: undefined,
        processingStepId: undefined,
        processingStartedAt: undefined,
        error: "canceled_on_reply",
      });
    }
  },
});
