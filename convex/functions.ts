import { customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import {
  type Rules,
  wrapDatabaseReader,
  wrapDatabaseWriter,
} from "convex-helpers/server/rowLevelSecurity";
import type { DataModel, Doc, Id, TableNames } from "./_generated/dataModel";
import {
  mutation as rawMutation,
  query as rawQuery,
  type QueryCtx,
} from "./_generated/server";
import { DEMO_WORKSPACE_SLUG, callerUserId, demoWorkspaceId } from "./tenancy";

/**
 * `query` and `mutation` for anything a browser can call.
 *
 * Every document read or written through them is checked against the caller's
 * workspace, so a handler that forgets to filter still cannot return or change
 * another workspace's data. Tables without a rule are denied.
 *
 * `openQuery` / `openMutation` skip the checks. Use them only for surfaces that are
 * public by design (a booking page, a form, an unsubscribe link), where the handler
 * finds the workspace from a slug or token and scopes its own work.
 *
 * `internalQuery` / `internalMutation` (from _generated/server) are not checked:
 * they are only reachable from the backend.
 */

/** Tables whose rows carry `workspaceId` (missing means the demo workspace). */
const TENANT_TABLES = [
  "workers", "tasks", "customers", "contacts", "notes", "followUps", "deals", "callLogs",
  "voiceLiveCalls", "capturedData", "exceptions", "customFieldDefs", "apiKeys", "webhookDeliveries",
  "demoSessions", "auditLog", "leads", "browserLiveSessions", "contactAiSuggestions", "smartLists",
  "tags", "leadStages", "inboxConversations", "inboxMessages", "emailUnsubscribeTokens",
  "messageTemplates", "forms", "formSubmissions", "landingPages", "campaigns", "workflows",
  "workflowRuns", "calendars", "appointments",
  "virtualWorkerSettings", "calendlyEventTypes", "calendlyBookings", "calendlySchedulingLinks",
  "calendlyWebhookReceipts", "followUpCalls", "outreachDrafts", "dailyDigests",
] as const satisfies readonly TableNames[];

type Caller = {
  userId: string | null;
  workspaceId: Id<"workspaces"> | null;
  demoId: Id<"workspaces"> | null;
};

async function resolveCaller(ctx: QueryCtx): Promise<Caller> {
  const userId = await callerUserId(ctx);
  const demoId = await demoWorkspaceId(ctx.db);
  if (!userId) return { userId: null, workspaceId: demoId, demoId };
  const mine = await ctx.db
    .query("workspaces")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", userId))
    .first();
  return { userId, workspaceId: mine?._id ?? null, demoId };
}

function buildRules(ctx: QueryCtx, caller: Caller): Rules<QueryCtx, DataModel> {
  /** True when the row belongs to the caller's workspace. Re-reads the caller's workspace
   *  if it was created earlier in this same mutation. */
  let workspaceId = caller.workspaceId;
  const mine = async (rowWorkspace: Id<"workspaces"> | undefined): Promise<boolean> => {
    if (!workspaceId && caller.userId) {
      const created = await ctx.db
        .query("workspaces")
        .withIndex("by_ownerId", (q) => q.eq("ownerId", caller.userId!))
        .first();
      workspaceId = created?._id ?? null;
    }
    if (!workspaceId && !caller.userId) {
      workspaceId = await demoWorkspaceId(ctx.db);
    }
    const owner = rowWorkspace ?? caller.demoId ?? (await demoWorkspaceId(ctx.db));
    return workspaceId !== null && owner === workspaceId;
  };

  const tenant = {
    read: async (_: QueryCtx, doc: { workspaceId?: Id<"workspaces"> }) => mine(doc.workspaceId),
    modify: async (_: QueryCtx, doc: { workspaceId?: Id<"workspaces"> }) => mine(doc.workspaceId),
    insert: async (_: QueryCtx, doc: { workspaceId?: Id<"workspaces"> }) => mine(doc.workspaceId),
  };

  const viaParent = <T extends "workers" | "campaigns">(table: T, key: (doc: never) => Id<T>) => {
    const check = async (_: QueryCtx, doc: never) => {
      const parent = (await ctx.db.get(key(doc))) as { workspaceId?: Id<"workspaces"> } | null;
      return parent ? mine(parent.workspaceId) : false;
    };
    return { read: check, modify: check, insert: check };
  };

  const rules: Record<string, unknown> = {};
  for (const table of TENANT_TABLES) rules[table] = tenant;

  rules.workspaces = {
    read: async (_: QueryCtx, doc: Doc<"workspaces">) => mine(doc._id),
    modify: async (_: QueryCtx, doc: Doc<"workspaces">) => mine(doc._id),
    insert: async (_: QueryCtx, doc: { ownerId?: string; slug: string }) =>
      caller.userId ? doc.ownerId === caller.userId : doc.slug === DEMO_WORKSPACE_SLUG && !doc.ownerId,
  };
  rules.workerFiles = viaParent("workers", (doc: Doc<"workerFiles">) => doc.workerId);
  rules.campaignSends = viaParent("campaigns", (doc: Doc<"campaignSends">) => doc.campaignId);
  // App-wide demo settings: only the demo reads or changes them.
  const demoOnly = async () => caller.userId === null;
  rules.settingsKV = { read: demoOnly, modify: demoOnly, insert: demoOnly };
  return rules as Rules<QueryCtx, DataModel>;
}

const RLS = { defaultPolicy: "deny" } as const;

export const query = customQuery(
  rawQuery,
  customCtx(async (ctx) => {
    const caller = await resolveCaller(ctx);
    return { db: wrapDatabaseReader(ctx, ctx.db, buildRules(ctx, caller), RLS) };
  }),
);

export const mutation = customMutation(
  rawMutation,
  customCtx(async (ctx) => {
    const caller = await resolveCaller(ctx);
    return { db: wrapDatabaseWriter(ctx, ctx.db, buildRules(ctx, caller), RLS) };
  }),
);

export { rawQuery as openQuery, rawMutation as openMutation };
