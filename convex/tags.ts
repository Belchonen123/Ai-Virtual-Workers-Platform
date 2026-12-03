import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import {
  dedupeContactTagsByKey,
  normalizeContactTagKey,
} from "../lib/contactTagKeys";

const DEFAULT_WORKSPACE_SLUG = "default";

const TAG_COLORS = [
  "#0ea5e9",
  "#8b5cf6",
  "#f97316",
  "#22c55e",
  "#e11d48",
  "#64748b",
  "#14b8a6",
  "#eab308",
  "#6366f1",
];

export function normalizeTagKey(raw: string): string {
  return normalizeContactTagKey(raw);
}

function colorForKey(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return TAG_COLORS[h % TAG_COLORS.length];
}

export function tagKeysOnContact(tags: string[] | undefined): Set<string> {
  const set = new Set<string>();
  for (const t of tags ?? []) {
    if (!t.trim()) continue;
    set.add(normalizeContactTagKey(t));
  }
  return set;
}

function firstDisplayForKey(tags: string[], key: string): string {
  for (const t of tags) {
    if (normalizeContactTagKey(t) === key) return t.trim();
  }
  return key;
}

export function dedupeTagsByKey(tags: string[]): string[] {
  return dedupeContactTagsByKey(tags);
}

async function tagRowByKey(
  ctx: MutationCtx | QueryCtx,
  workspaceId: Id<"workspaces">,
  key: string,
): Promise<Doc<"tags"> | null> {
  return await ctx.db
    .query("tags")
    .withIndex("by_workspaceId_key", (q) =>
      q.eq("workspaceId", workspaceId).eq("key", key),
    )
    .unique();
}

async function ensureTagAndIncrement(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  key: string,
  displayLabel: string,
): Promise<void> {
  const now = Date.now();
  const existing = await tagRowByKey(ctx, workspaceId, key);
  if (existing) {
    await ctx.db.patch(existing._id, {
      contactCount: existing.contactCount + 1,
    });
    return;
  }
  const label =
    displayLabel.trim().length > 0 ? displayLabel.trim() : key;
  await ctx.db.insert("tags", {
    workspaceId,
    key,
    label,
    color: colorForKey(key),
    contactCount: 1,
    createdAt: now,
  });
}

async function decrementTagKey(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  key: string,
): Promise<void> {
  const existing = await tagRowByKey(ctx, workspaceId, key);
  if (!existing) return;
  await ctx.db.patch(existing._id, {
    contactCount: Math.max(0, existing.contactCount - 1),
  });
}

/** When merge deletes source, decrement counts for tag keys only the source had. */
export async function syncAfterMergeSourceDeleted(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  sourceTags: string[] | undefined,
  finalTargetTags: string[] | undefined,
): Promise<void> {
  const finalKeys = tagKeysOnContact(finalTargetTags);
  for (const k of tagKeysOnContact(sourceTags)) {
    if (!finalKeys.has(k)) {
      await decrementTagKey(ctx, workspaceId, k);
    }
  }
}

/** Call whenever contact.tags changes (same workspace as contact). */
export async function syncContactTagsChange(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  prev: string[] | undefined,
  next: string[] | undefined,
): Promise<void> {
  const prevSet = tagKeysOnContact(prev);
  const nextSet = tagKeysOnContact(next);
  for (const k of prevSet) {
    if (!nextSet.has(k)) {
      await decrementTagKey(ctx, workspaceId, k);
    }
  }
  for (const k of nextSet) {
    if (!prevSet.has(k)) {
      await ensureTagAndIncrement(
        ctx,
        workspaceId,
        k,
        firstDisplayForKey(next ?? [], k),
      );
    }
  }
}

async function defaultWorkspaceIdQuery(
  ctx: QueryCtx,
): Promise<Id<"workspaces"> | null> {
  const ws = await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
    .unique();
  return ws?._id ?? null;
}

/** Resolve workspace id for a contact row (fills default if missing). */
export async function resolveWorkspaceIdForContact(
  ctx: MutationCtx,
  c: Doc<"contacts">,
): Promise<Id<"workspaces">> {
  return c.workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx));
}

export const listForDefaultWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await defaultWorkspaceIdQuery(ctx);
    if (!workspaceId) return [];
    const rows = await ctx.db
      .query("tags")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    rows.sort((a, b) => b.contactCount - a.contactCount || a.label.localeCompare(b.label));
    return rows;
  },
});

export const tagStyleMap = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await defaultWorkspaceIdQuery(ctx);
    if (!workspaceId) return {};
    const rows = await ctx.db
      .query("tags")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    const map: Record<string, { label: string; color: string }> = {};
    for (const r of rows) {
      map[r.key] = { label: r.label, color: r.color };
    }
    return map;
  },
});

export const updateTagMeta = mutation({
  args: {
    tagId: v.id("tags"),
    label: v.optional(v.string()),
    color: v.optional(v.string()),
    description: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const row = await ctx.db.get(args.tagId);
    if (!row || row.workspaceId !== workspaceId) {
      throw new Error("Tag not found");
    }
    const patch: Record<string, unknown> = {};
    if (args.label !== undefined) {
      const t = args.label.trim();
      if (!t) throw new Error("label is required");
      patch.label = t;
    }
    if (args.color !== undefined) {
      const c = args.color.trim();
      if (!c) throw new Error("color is required");
      patch.color = c;
    }
    if (args.description !== undefined) {
      patch.description = args.description === null ? undefined : args.description.trim() || undefined;
    }
    if (Object.keys(patch).length === 0) return;
    await ctx.db.patch(args.tagId, patch);
  },
});

export const mergeTags = mutation({
  args: {
    fromKey: v.string(),
    toKey: v.string(),
  },
  handler: async (ctx, { fromKey, toKey }) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const fk = normalizeTagKey(fromKey);
    const tk = normalizeTagKey(toKey);
    if (!fk || !tk || fk === tk) {
      throw new Error("Invalid merge keys");
    }
    const fromRow = await tagRowByKey(ctx, workspaceId, fk);
    const toRow = await tagRowByKey(ctx, workspaceId, tk);
    if (!fromRow) {
      throw new Error("Source tag not found");
    }
    if (!toRow) {
      throw new Error("Target tag not found — create it first by adding to a contact");
    }
    const toLabel = toRow.label;
    const contacts = await ctx.db.query("contacts").collect();
    const now = Date.now();
    for (const c of contacts) {
      const cws = await resolveWorkspaceIdForContact(ctx, c);
      if (cws !== workspaceId) continue;
      const prev = c.tags ?? [];
      if (!prev.some((t) => normalizeTagKey(t) === fk)) continue;
      const replaced = prev.map((t) =>
        normalizeTagKey(t) === fk ? toLabel : t,
      );
      const next = dedupeTagsByKey(replaced);
      await syncContactTagsChange(ctx, cws, prev, next);
      await ctx.db.patch(c._id, {
        tags: next.length > 0 ? next : undefined,
        updatedAt: now,
      });
    }
    await ctx.db.delete(fromRow._id);
    await recomputeTagCountsImpl(ctx, workspaceId);
  },
});

export const deleteTag = mutation({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const k = normalizeTagKey(key);
    const row = await tagRowByKey(ctx, workspaceId, k);
    if (!row) {
      throw new Error("Tag not found");
    }
    const contacts = await ctx.db.query("contacts").collect();
    const now = Date.now();
    for (const c of contacts) {
      const cws = await resolveWorkspaceIdForContact(ctx, c);
      if (cws !== workspaceId) continue;
      const prev = c.tags ?? [];
      if (!prev.some((t) => normalizeTagKey(t) === k)) continue;
      const next = prev.filter((t) => normalizeTagKey(t) !== k);
      await syncContactTagsChange(ctx, cws, prev, next.length > 0 ? next : []);
      await ctx.db.patch(c._id, {
        tags: next.length > 0 ? next : undefined,
        updatedAt: now,
      });
    }
    await ctx.db.delete(row._id);
  },
});

async function recomputeTagCountsImpl(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
): Promise<void> {
  const rows = await ctx.db
    .query("tags")
    .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
    .collect();
  const counts = new Map<string, number>();
  const contacts = await ctx.db.query("contacts").collect();
  for (const c of contacts) {
    const cws = c.workspaceId ?? workspaceId;
    if (cws !== workspaceId) continue;
    for (const key of tagKeysOnContact(c.tags)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  for (const row of rows) {
    await ctx.db.patch(row._id, {
      contactCount: counts.get(row.key) ?? 0,
    });
  }
}

export const recomputeTagCounts = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    await recomputeTagCountsImpl(ctx, workspaceId);
  },
});

/** Rebuild registry rows + counts from contact.tags (repair / first deploy). */
export const backfillRegistryFromContacts = mutation({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const contacts = await ctx.db.query("contacts").collect();
    const keyCount = new Map<string, number>();
    const keyLabel = new Map<string, string>();
    for (const c of contacts) {
      const cws = c.workspaceId ?? workspaceId;
      if (cws !== workspaceId) continue;
      const tags = c.tags ?? [];
      for (const k of tagKeysOnContact(tags)) {
        keyCount.set(k, (keyCount.get(k) ?? 0) + 1);
        if (!keyLabel.has(k)) {
          keyLabel.set(k, firstDisplayForKey(tags, k));
        }
      }
    }
    const now = Date.now();
    for (const [key, count] of keyCount) {
      const existing = await tagRowByKey(ctx, workspaceId, key);
      if (existing) {
        await ctx.db.patch(existing._id, { contactCount: count });
      } else {
        await ctx.db.insert("tags", {
          workspaceId,
          key,
          label: keyLabel.get(key) ?? key,
          color: colorForKey(key),
          contactCount: count,
          createdAt: now,
        });
      }
    }
    const allReg = await ctx.db
      .query("tags")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const row of allReg) {
      if (!keyCount.has(row.key)) {
        await ctx.db.patch(row._id, { contactCount: 0 });
      }
    }
    return { syncedKeys: keyCount.size };
  },
});
