import type { MutationCtx } from "./_generated/server";
import { query } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";

export type AuditChangeEntry = { from: unknown; to: unknown };

function stableVal(v: unknown): unknown {
  if (v === undefined) return null;
  if (typeof v === "object" && v !== null) {
    try {
      return JSON.parse(JSON.stringify(v));
    } catch {
      return String(v);
    }
  }
  return v;
}

function valsEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(stableVal(a)) === JSON.stringify(stableVal(b));
}

/**
 * Compare fields present in `patch` against `before` (ignores updatedAt).
 * Use after computing a DB patch object for mutation handlers.
 */
export function diffPatch(
  before: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, AuditChangeEntry> | undefined {
  const changes: Record<string, AuditChangeEntry> = {};
  for (const key of Object.keys(patch)) {
    if (key === "updatedAt") continue;
    const fromVal = before[key];
    const toVal = patch[key];
    if (valsEqual(fromVal, toVal)) continue;
    changes[key] = { from: stableVal(fromVal), to: stableVal(toVal) };
  }
  return Object.keys(changes).length > 0 ? changes : undefined;
}

export async function record(
  ctx: MutationCtx,
  args: {
    entity: string;
    entityId: string;
    action: string;
    actor?: string;
    changes?: Record<string, AuditChangeEntry>;
    workspaceId?: Id<"workspaces">;
  },
): Promise<void> {
  await ctx.db.insert("auditLog", {
    entity: args.entity,
    entityId: args.entityId,
    action: args.action,
    actor: args.actor,
    changes: args.changes,
    workspaceId: args.workspaceId,
    createdAt: Date.now(),
  });
}

export const listForEntity = query({
  args: {
    entity: v.string(),
    entityId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { entity, entityId, limit }) => {
    const take = Math.min(Math.max(1, limit ?? 50), 200);
    const rows = await ctx.db
      .query("auditLog")
      .withIndex("by_entity_entityId", (q) =>
        q.eq("entity", entity).eq("entityId", entityId),
      )
      .collect();
    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows.slice(0, take);
  },
});
