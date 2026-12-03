import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { mergeRetellToolCapturesIntoContactCustomFields } from "./contactPromotion";
import { incrementContactInteraction } from "./contactStats";
import { incrementCustomerCapturedCount } from "./customerStats";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const MAX_STRUCTURED_FIELDS = 30;
const MAX_FIELD_CHARS = 500;

function stringifyFieldValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  return JSON.stringify(val);
}

function topLevelObjectToStructuredFields(
  obj: Record<string, unknown>,
): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  let n = 0;
  for (const [k, val] of Object.entries(obj)) {
    if (n >= MAX_STRUCTURED_FIELDS) break;
    const key = k.trim();
    if (!key) continue;
    const s = stringifyFieldValue(val).slice(0, MAX_FIELD_CHARS);
    out[key] = s;
    n++;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function structuredFieldsFromResult(
  result: unknown,
): Record<string, string> | undefined {
  if (result && typeof result === "object" && !Array.isArray(result)) {
    return topLevelObjectToStructuredFields(result as Record<string, unknown>);
  }
  if (typeof result === "string") {
    const t = result.trim();
    if (t.startsWith("{")) {
      try {
        const parsed = JSON.parse(t) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return topLevelObjectToStructuredFields(
            parsed as Record<string, unknown>,
          );
        }
      } catch {
        /* not JSON object */
      }
    }
  }
  return undefined;
}

export const ingestToolResults = internalMutation({
  args: {
    taskId: v.id("tasks"),
    workerId: v.id("workers"),
    toolResults: v.array(
      v.object({
        name: v.string(),
        arguments: v.optional(v.any()),
        result: v.any(),
      }),
    ),
  },
  handler: async (ctx, { taskId, workerId, toolResults }) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx, await ctx.db.get(taskId));
    const log = await ctx.db
      .query("callLogs")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .first();
    const contactId = log?.contactId;
    const contactRow = contactId ? await ctx.db.get(contactId) : null;
    const capturedAt = Date.now();

    for (const tr of toolResults) {
      const name = tr.name.trim();
      if (!name) continue;
      const { result } = tr;
      if (result === null || result === undefined) continue;
      if (typeof result === "string" && !result.trim()) continue;

      const structuredFields = structuredFieldsFromResult(result);

      await ctx.db.insert("capturedData", {
        workerId,
        taskId,
        contactId,
        ...(contactRow?.customerId ? { customerId: contactRow.customerId } : {}),
        kind: "retell_tool_result",
        label: name,
        structuredFields,
        payload: {
          name,
          arguments: tr.arguments ?? null,
          result,
        },
        capturedAt,
        workspaceId,
      });

      if (contactId) {
        await incrementContactInteraction(ctx, contactId, capturedAt);
        if (contactRow?.customerId) {
          await incrementCustomerCapturedCount(
            ctx,
            contactRow.customerId,
            capturedAt,
          );
        }
      }
    }

    if (contactId) {
      try {
        await mergeRetellToolCapturesIntoContactCustomFields(ctx, contactId);
      } catch {
        /* keep ingest durable */
      }
    }
  },
});
