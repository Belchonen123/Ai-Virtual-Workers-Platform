import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const FIELD_TYPES = [
  "text",
  "number",
  "date",
  "url",
  "email",
  "phone",
  "boolean",
  "select",
] as const;

const ENTITIES = ["contact", "customer", "deal"] as const;

function assertEntity(entity: string): asserts entity is (typeof ENTITIES)[number] {
  if (!ENTITIES.includes(entity as (typeof ENTITIES)[number])) {
    throw new Error(`entity must be one of: ${ENTITIES.join(", ")}`);
  }
}

function assertType(type: string): asserts type is (typeof FIELD_TYPES)[number] {
  if (!FIELD_TYPES.includes(type as (typeof FIELD_TYPES)[number])) {
    throw new Error(`type must be one of: ${FIELD_TYPES.join(", ")}`);
  }
}

function normalizeKey(raw: string): string {
  const key = raw.trim().replace(/\s+/g, "");
  if (!key) {
    throw new Error("key is required");
  }
  if (!/^[a-z][a-zA-Z0-9]*$/.test(key)) {
    throw new Error("key must be camelCase (e.g. insuranceProvider)");
  }
  return key;
}

export const list = query({
  args: { entity: v.string() },
  handler: async (ctx, { entity }) => {
    assertEntity(entity);
    const rows = await ctx.db
      .query("customFieldDefs")
      .withIndex("by_entity", (q) => q.eq("entity", entity))
      .collect();
    return rows.sort((a, b) =>
      a.order !== b.order ? a.order - b.order : a.createdAt - b.createdAt,
    );
  },
});

export const create = mutation({
  args: {
    entity: v.string(),
    key: v.string(),
    label: v.string(),
    type: v.string(),
    options: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    assertEntity(args.entity);
    assertType(args.type);
    const key = normalizeKey(args.key);
    const label = args.label.trim();
    if (!label) {
      throw new Error("label is required");
    }
    if (args.type === "select") {
      const opts = args.options?.map((o) => o.trim()).filter(Boolean) ?? [];
      if (opts.length === 0) {
        throw new Error("select type requires at least one option");
      }
    }

    const dup = await ctx.db
      .query("customFieldDefs")
      .withIndex("by_entity_key", (q) =>
        q.eq("entity", args.entity).eq("key", key),
      )
      .first();
    if (dup) {
      throw new Error(`A field with key "${key}" already exists for this entity.`);
    }

    const siblings = await ctx.db
      .query("customFieldDefs")
      .withIndex("by_entity", (q) => q.eq("entity", args.entity))
      .collect();
    const maxOrder = siblings.reduce((m, r) => Math.max(m, r.order), -1);

    const now = Date.now();
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    return await ctx.db.insert("customFieldDefs", {
      entity: args.entity,
      key,
      label,
      type: args.type,
      ...(args.type === "select" && args.options
        ? {
            options: args.options.map((o) => o.trim()).filter(Boolean),
          }
        : {}),
      order: maxOrder + 1,
      createdAt: now,
      workspaceId,
    });
  },
});

export const update = mutation({
  args: {
    defId: v.id("customFieldDefs"),
    label: v.optional(v.string()),
    type: v.optional(v.string()),
    options: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { defId, ...fields }) => {
    const cur = await ctx.db.get(defId);
    if (!cur) {
      throw new Error("Custom field not found");
    }
    const patch: Record<string, unknown> = {};

    if (fields.label !== undefined) {
      const label = fields.label.trim();
      if (!label) {
        throw new Error("label cannot be empty");
      }
      patch.label = label;
    }

    const nextType = fields.type ?? cur.type;
    assertType(nextType);
    if (fields.type !== undefined) {
      patch.type = nextType;
    }

    if (nextType === "select") {
      const opts =
        fields.options !== undefined
          ? fields.options.map((o) => o.trim()).filter(Boolean)
          : cur.options ?? [];
      if (opts.length === 0) {
        throw new Error("select type requires at least one option");
      }
      patch.options = opts;
    } else if (fields.type !== undefined) {
      patch.options = undefined;
    }

    await ctx.db.patch(defId, patch);
    return defId;
  },
});

export const remove = mutation({
  args: { defId: v.id("customFieldDefs") },
  handler: async (ctx, { defId }) => {
    const cur = await ctx.db.get(defId);
    if (!cur) {
      throw new Error("Custom field not found");
    }
    await ctx.db.delete(defId);
    return { deleted: true as const };
  },
});

export const reorder = mutation({
  args: {
    entity: v.string(),
    orderedDefIds: v.array(v.id("customFieldDefs")),
  },
  handler: async (ctx, { entity, orderedDefIds }) => {
    assertEntity(entity);
    const seen = new Set<string>();
    for (let i = 0; i < orderedDefIds.length; i++) {
      const id = orderedDefIds[i];
      const doc = await ctx.db.get(id);
      if (!doc || doc.entity !== entity) {
        throw new Error("Invalid field order: mismatched entity or missing def");
      }
      const sid = id as string;
      if (seen.has(sid)) {
        throw new Error("Duplicate id in order");
      }
      seen.add(sid);
      await ctx.db.patch(id, { order: i });
    }
    return { ok: true as const };
  },
});
