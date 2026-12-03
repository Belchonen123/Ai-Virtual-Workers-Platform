import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";

const logDispatch =
  typeof process !== "undefined" &&
  process.env?.NODE_ENV !== "production";

function getPayloadContactId(
  payload: Record<string, unknown>,
): Id<"contacts"> | undefined {
  const direct = payload.contactId;
  if (typeof direct === "string" && direct.length > 0) {
    return direct as Id<"contacts">;
  }
  const contact = payload.contact;
  if (
    contact &&
    typeof contact === "object" &&
    contact !== null &&
    "_id" in contact &&
    typeof (contact as { _id: unknown })._id === "string"
  ) {
    return (contact as { _id: Id<"contacts"> })._id;
  }
  return undefined;
}

/** UI stores filters on trigger alongside `kind`; support optional nested `filter` object. */
function workflowTriggerFilter(trigger: Record<string, unknown>): Record<
  string,
  unknown
> | undefined {
  const nested = trigger.filter;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as Record<string, unknown>;
  }
  const filter: Record<string, unknown> = {};
  for (const key of [
    "tagsContains",
    "tagAdded",
    "dispositionEquals",
    "sourceEquals",
  ] as const) {
    const v = trigger[key];
    if (typeof v === "string" && v.trim()) {
      filter[key] = v.trim();
    }
  }
  if (Object.keys(filter).length === 0) {
    return undefined;
  }
  return filter;
}

/**
 * Best-effort trigger filter evaluation (`workflows.trigger.filter` vs emit payload).
 * Supports: empty filter (match all), tagsContains (on payload.contact.tags),
 * tagAdded (for contact.tagged), dispositionEquals (call.* payloads with disposition string).
 */
export function matchesTriggerFilter(
  filter: Record<string, unknown> | undefined,
  kind: string,
  payload: Record<string, unknown>,
): boolean {
  if (!filter || Object.keys(filter).length === 0) {
    return true;
  }

  if (typeof filter.tagsContains === "string") {
    const want = filter.tagsContains.trim().toLowerCase();
    const contact = payload.contact as { tags?: string[] } | undefined;
    const tags = contact?.tags ?? [];
    if (!tags.some((t) => t.toLowerCase() === want)) {
      return false;
    }
  }

  if (typeof filter.tagAdded === "string" && kind === "contact.tagged") {
    const want = filter.tagAdded.trim().toLowerCase();
    const added = payload.addedTags as string[] | undefined;
    const tags = payload.tags as string[] | undefined;
    const pool = added?.length ? added : tags ?? [];
    if (!pool.some((t) => t.toLowerCase() === want)) {
      return false;
    }
  }

  if (typeof filter.dispositionEquals === "string") {
    const want = filter.dispositionEquals.trim().toLowerCase();
    const disp = String(payload.disposition ?? "")
      .trim()
      .toLowerCase();
    if (disp !== want) {
      return false;
    }
  }

  if (typeof filter.sourceEquals === "string") {
    const want = filter.sourceEquals.trim();
    const src = String(payload.formSource ?? payload.source ?? "").trim();
    if (src !== want) {
      return false;
    }
  }

  return true;
}

export const emit = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    kind: v.string(),
    payload: v.record(v.string(), v.any()),
  },
  handler: async (ctx, args) => {
    if (logDispatch) {
      console.log("[workflowDispatch] emit", args.kind, {
        workspaceId: args.workspaceId,
        payloadKeys: Object.keys(args.payload),
      });
    }

    const workflows = await ctx.db
      .query("workflows")
      .withIndex("by_workspaceId_enabled", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("enabled", true),
      )
      .collect();

    const contactId = getPayloadContactId(args.payload);
    const now = Date.now();

    for (const wf of workflows) {
      const trigger = wf.trigger as Record<string, unknown>;
      const trigKind = trigger.kind;
      if (trigKind !== args.kind) {
        continue;
      }
      if (!matchesTriggerFilter(workflowTriggerFilter(trigger), args.kind, args.payload)) {
        continue;
      }

      const runId = await ctx.db.insert("workflowRuns", {
        workspaceId: args.workspaceId,
        workflowId: wf._id,
        ...(contactId ? { contactId } : {}),
        triggerEvent: args.payload,
        status: "running",
        stepHistory: [],
        startedAt: now,
      });

      await ctx.scheduler.runAfter(0, internal.workflowRunner.advance, {
        runId,
      });
    }
  },
});

/** Serialize a contact document for workflow trigger payloads. */
export function workflowContactSnapshot(
  c: Doc<"contacts">,
): Record<string, unknown> {
  return {
    _id: c._id,
    displayName: c.displayName,
    email: c.email ?? null,
    phone: c.phone ?? null,
    phoneE164: c.phoneE164 ?? null,
    tags: c.tags ?? [],
    leadStage: c.leadStage ?? null,
    customerId: c.customerId ?? null,
    workspaceId: c.workspaceId ?? null,
    firstSeenSource: c.firstSeenSource ?? null,
    company: c.company ?? null,
  };
}
