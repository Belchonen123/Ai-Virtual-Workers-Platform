import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

type Acc = { count: number; lastAt: number };

function bump(acc: Map<string, Acc>, contactId: Id<"contacts">, ts: number) {
  const key = contactId as string;
  const cur = acc.get(key) ?? { count: 0, lastAt: 0 };
  cur.count += 1;
  if (ts > cur.lastAt) cur.lastAt = ts;
  acc.set(key, cur);
}

/**
 * Contacts with interaction stats from `callLogs` and `capturedData` (same contactId).
 * Sorted by most recently touched, then name.
 */
export const listForTable = query({
  args: {},
  handler: async (ctx) => {
    const acc = new Map<string, Acc>();

    const callLogs = await ctx.db.query("callLogs").collect();
    for (const c of callLogs) {
      if (!c.contactId) continue;
      const ts = c.endedAt ?? c.startedAt ?? c.createdAt;
      bump(acc, c.contactId, ts);
    }

    const captured = await ctx.db.query("capturedData").collect();
    for (const row of captured) {
      if (!row.contactId) continue;
      bump(acc, row.contactId, row.capturedAt);
    }

    const contacts = await ctx.db.query("contacts").collect();

    const rows = contacts.map((c) => {
      const stats = acc.get(c._id as string);
      const tag = c.tags?.find((t) => t.trim().length > 0);
      const source =
        (tag && tag.trim()) || (c.leadStage && c.leadStage.trim()) || null;

      return {
        _id: c._id,
        displayName: c.displayName,
        phone: c.phone?.trim() || null,
        email: c.email?.trim() || null,
        lastContactedAt: stats && stats.count > 0 ? stats.lastAt : null,
        totalInteractions: stats?.count ?? 0,
        source,
      };
    });

    rows.sort((a, b) => {
      if (a.lastContactedAt == null && b.lastContactedAt == null) {
        return a.displayName.localeCompare(b.displayName, undefined, {
          sensitivity: "base",
        });
      }
      if (a.lastContactedAt == null) return 1;
      if (b.lastContactedAt == null) return -1;
      return b.lastContactedAt - a.lastContactedAt;
    });

    return rows;
  },
});

export const detail = query({
  args: { contactId: v.id("contacts") },
  handler: async (ctx, { contactId }) => {
    const contact = await ctx.db.get(contactId);
    if (!contact) {
      return null;
    }

    const calls = await ctx.db
      .query("callLogs")
      .withIndex("by_contactId_startedAt", (q) => q.eq("contactId", contactId))
      .collect();

    const capturedRows = await ctx.db
      .query("capturedData")
      .withIndex("by_contactId_capturedAt", (q) =>
        q.eq("contactId", contactId),
      )
      .collect();

    const workerIds = new Set<Id<"workers">>();
    for (const c of calls) {
      if (c.workerId) workerIds.add(c.workerId);
    }
    for (const r of capturedRows) {
      if (r.workerId) workerIds.add(r.workerId);
    }

    const workerNames = new Map<Id<"workers">, string>();
    for (const wid of workerIds) {
      const w = await ctx.db.get(wid);
      workerNames.set(wid, w?.name ?? "Unknown worker");
    }

    const workerLabel = (id: Id<"workers"> | undefined) =>
      id ? (workerNames.get(id) ?? "Unknown worker") : null;

    type CallEntry = {
      interaction: "call";
      at: number;
      id: Id<"callLogs">;
      direction: "inbound" | "outbound";
      fromNumber: string;
      toNumber: string;
      startedAt: number | undefined;
      endedAt: number | undefined;
      durationMs: number | undefined;
      disposition: string;
      summary: string | undefined;
      recordingUrl: string | undefined;
      retellCallId: string | undefined;
      workerId: Id<"workers"> | undefined;
      workerName: string | null;
      taskId: Id<"tasks"> | undefined;
    };

    type CapturedEntry = {
      interaction: "captured";
      at: number;
      id: Id<"capturedData">;
      kind: string;
      label: string | undefined;
      sourceUrl: string | undefined;
      payload: Record<string, unknown>;
      workerId: Id<"workers"> | undefined;
      workerName: string | null;
      taskId: Id<"tasks"> | undefined;
    };

    const timeline: (CallEntry | CapturedEntry)[] = [];

    for (const log of calls) {
      const at = log.endedAt ?? log.startedAt ?? log.createdAt;
      timeline.push({
        interaction: "call",
        at,
        id: log._id,
        direction: log.direction,
        fromNumber: log.fromNumber,
        toNumber: log.toNumber,
        startedAt: log.startedAt,
        endedAt: log.endedAt,
        durationMs: log.durationMs,
        disposition: log.disposition,
        summary: log.summary,
        recordingUrl: log.recordingUrl,
        retellCallId: log.retellCallId,
        workerId: log.workerId,
        workerName: workerLabel(log.workerId ?? undefined),
        taskId: log.taskId,
      });
    }

    for (const row of capturedRows) {
      timeline.push({
        interaction: "captured",
        at: row.capturedAt,
        id: row._id,
        kind: row.kind,
        label: row.label,
        sourceUrl: row.sourceUrl,
        payload: row.payload as Record<string, unknown>,
        workerId: row.workerId,
        workerName: workerLabel(row.workerId ?? undefined),
        taskId: row.taskId,
      });
    }

    timeline.sort((a, b) => b.at - a.at);

    return {
      contact: {
        _id: contact._id,
        displayName: contact.displayName,
        phone: contact.phone?.trim() || null,
        email: contact.email?.trim() || null,
        jobTitle: contact.jobTitle?.trim() || null,
        leadStage: contact.leadStage?.trim() || null,
        tags: contact.tags ?? [],
        notes: contact.notes?.trim() || null,
      },
      timeline,
    };
  },
});
