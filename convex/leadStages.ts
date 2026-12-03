import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const DEFAULT_WORKSPACE_SLUG = "default";

export const DEFAULT_LEAD_STAGE_SEED: readonly {
  key: string;
  label: string;
  color: string;
  order: number;
}[] = [
  { key: "new", label: "New", color: "slate", order: 0 },
  { key: "contacted", label: "Contacted", color: "blue", order: 1 },
  { key: "qualified", label: "Qualified", color: "cyan", order: 2 },
  { key: "meeting_set", label: "Meeting set", color: "violet", order: 3 },
  { key: "customer", label: "Customer", color: "green", order: 4 },
  { key: "lost", label: "Lost", color: "red", order: 5 },
];

const ALLOWED_COLORS = new Set([
  "slate",
  "blue",
  "cyan",
  "violet",
  "green",
  "red",
  "amber",
  "orange",
  "pink",
  "teal",
  "gray",
]);

async function defaultWorkspaceForQuery(
  ctx: QueryCtx,
): Promise<Doc<"workspaces"> | null> {
  return await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
    .unique();
}

function virtualRows(
  workspaceId: Id<"workspaces"> | null,
): Array<{
  _id: null;
  key: string;
  label: string;
  color: string;
  order: number;
  workspaceId: Id<"workspaces"> | null;
  createdAt: number;
}> {
  return DEFAULT_LEAD_STAGE_SEED.map((s) => ({
    _id: null,
    workspaceId,
    key: s.key,
    label: s.label,
    color: s.color,
    order: s.order,
    createdAt: 0,
  }));
}

export async function ensureLeadStagesSeededForWorkspace(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
): Promise<void> {
  const first = await ctx.db
    .query("leadStages")
    .withIndex("by_workspaceId_order", (q) =>
      q.eq("workspaceId", workspaceId),
    )
    .first();
  if (first !== null) {
    return;
  }
  const now = Date.now();
  for (const row of DEFAULT_LEAD_STAGE_SEED) {
    await ctx.db.insert("leadStages", {
      workspaceId,
      key: row.key,
      label: row.label,
      color: row.color,
      order: row.order,
      createdAt: now,
    });
  }
}

export async function resolveContactWorkspaceId(
  ctx: MutationCtx,
  contact: Doc<"contacts">,
): Promise<Id<"workspaces">> {
  if (contact.workspaceId) {
    return contact.workspaceId;
  }
  return await getOrCreateDefaultWorkspaceId(ctx);
}

export async function assertLeadStageKeyAllowed(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  key: string,
): Promise<void> {
  const t = key.trim();
  if (!t) {
    throw new Error("leadStage cannot be empty");
  }
  await ensureLeadStagesSeededForWorkspace(ctx, workspaceId);
  const row = await ctx.db
    .query("leadStages")
    .withIndex("by_workspaceId_key", (q) =>
      q.eq("workspaceId", workspaceId).eq("key", t),
    )
    .first();
  if (row === null) {
    throw new Error(
      `Invalid lead stage: "${t}" is not defined for this workspace.`,
    );
  }
}

export async function isLeadStageKeyValid(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  key: string,
): Promise<boolean> {
  const t = key.trim();
  if (!t) {
    return false;
  }
  await ensureLeadStagesSeededForWorkspace(ctx, workspaceId);
  const row = await ctx.db
    .query("leadStages")
    .withIndex("by_workspaceId_key", (q) =>
      q.eq("workspaceId", workspaceId).eq("key", t),
    )
    .first();
  return row !== null;
}

function normalizeStageKey(raw: string): string {
  const k = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
  if (!k) {
    throw new Error("key is required");
  }
  if (!/^[a-z][a-z0-9_]*$/.test(k)) {
    throw new Error("key must start with a letter (e.g. qualified, meeting_set)");
  }
  return k;
}

function normalizeColor(raw: string): string {
  const c = raw.trim().toLowerCase();
  if (ALLOWED_COLORS.has(c)) {
    return c;
  }
  return "slate";
}

/** Ensures DB rows exist for the default workspace (called from settings and migrations). */
export const bootstrapDefaults = mutation({
  args: {},
  handler: async (ctx) => {
    const ws = await getOrCreateDefaultWorkspaceId(ctx);
    await ensureLeadStagesSeededForWorkspace(ctx, ws);
    return ws;
  },
});

/**
 * Lists stages for the default workspace. When none are persisted yet, returns built-in
 * defaults (same shape; `_id` is null until `bootstrapDefaults` or first validated write).
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const ws = await defaultWorkspaceForQuery(ctx);
    if (ws === null) {
      return virtualRows(null);
    }
    const rows = await ctx.db
      .query("leadStages")
      .withIndex("by_workspaceId_order", (q) =>
        q.eq("workspaceId", ws._id),
      )
      .collect();
    const sorted = rows.sort(
      (a, b) =>
        a.order - b.order || a.createdAt - b.createdAt || a.key.localeCompare(b.key),
    );
    if (sorted.length === 0) {
      return virtualRows(ws._id);
    }
    return sorted;
  },
});

export const create = mutation({
  args: {
    key: v.string(),
    label: v.string(),
    color: v.string(),
  },
  handler: async (ctx, args) => {
    const ws = await getOrCreateDefaultWorkspaceId(ctx);
    await ensureLeadStagesSeededForWorkspace(ctx, ws);
    const key = normalizeStageKey(args.key);
    const label = args.label.trim();
    if (!label) {
      throw new Error("label is required");
    }
    const color = normalizeColor(args.color);
    const clash = await ctx.db
      .query("leadStages")
      .withIndex("by_workspaceId_key", (q) =>
        q.eq("workspaceId", ws).eq("key", key),
      )
      .first();
    if (clash !== null) {
      throw new Error(`A stage with key "${key}" already exists.`);
    }
    const siblings = await ctx.db
      .query("leadStages")
      .withIndex("by_workspaceId_order", (q) =>
        q.eq("workspaceId", ws),
      )
      .collect();
    const maxOrder = siblings.reduce((m, r) => Math.max(m, r.order), -1);
    const now = Date.now();
    return await ctx.db.insert("leadStages", {
      workspaceId: ws,
      key,
      label,
      color,
      order: maxOrder + 1,
      createdAt: now,
    });
  },
});

export const update = mutation({
  args: {
    stageId: v.id("leadStages"),
    label: v.string(),
    color: v.string(),
  },
  handler: async (ctx, { stageId, label, color }) => {
    const row = await ctx.db.get(stageId);
    if (row === null) {
      throw new Error("Stage not found");
    }
    const l = label.trim();
    if (!l) {
      throw new Error("label is required");
    }
    await ctx.db.patch(stageId, {
      label: l,
      color: normalizeColor(color),
    });
  },
});

export const remove = mutation({
  args: { stageId: v.id("leadStages") },
  handler: async (ctx, { stageId }) => {
    const row = await ctx.db.get(stageId);
    if (row === null) {
      return;
    }
    const siblings = await ctx.db
      .query("leadStages")
      .withIndex("by_workspaceId_order", (q) =>
        q.eq("workspaceId", row.workspaceId),
      )
      .collect();
    if (siblings.length <= 1) {
      throw new Error("Cannot remove the last lead stage.");
    }
    await ctx.db.delete(stageId);
  },
});

export const reorder = mutation({
  args: { orderedStageIds: v.array(v.id("leadStages")) },
  handler: async (ctx, { orderedStageIds }) => {
    if (orderedStageIds.length === 0) {
      return;
    }
    const unique = [...new Set(orderedStageIds)];
    const wsSet = new Set<string>();
    for (const id of unique) {
      const row = await ctx.db.get(id);
      if (row === null) {
        throw new Error("Stage not found");
      }
      wsSet.add(row.workspaceId as string);
    }
    if (wsSet.size !== 1) {
      throw new Error("All stages must belong to the same workspace.");
    }
    let order = 0;
    for (const id of unique) {
      await ctx.db.patch(id, { order });
      order += 1;
    }
  },
});
