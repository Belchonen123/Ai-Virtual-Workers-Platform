import { type QueryCtx } from "./_generated/server";
import { query } from "./functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";

const DEFAULT_SLUG = "default";

const funnelStageValidator = v.union(
  v.object({
    kind: v.literal("call_ended"),
    dispositions: v.optional(v.array(v.string())),
  }),
  v.object({ kind: v.literal("appointment_booked") }),
  v.object({
    kind: v.literal("deal_won"),
    stageContains: v.optional(v.string()),
  }),
);

async function workspaceIdFromSlug(
  ctx: QueryCtx,
  workspaceSlug: string | undefined,
): Promise<Id<"workspaces"> | null> {
  const slug = (workspaceSlug ?? DEFAULT_SLUG).trim().toLowerCase() || DEFAULT_SLUG;
  const ws = await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  return ws?._id ?? null;
}

function stageLabel(s: {
  kind: string;
  dispositions?: string[];
  stageContains?: string;
}): string {
  if (s.kind === "call_ended") {
    const d = s.dispositions?.length ? s.dispositions.join(", ") : "completed";
    return `Call ended (${d})`;
  }
  if (s.kind === "appointment_booked") return "Appointment booked";
  return `Deal won (${(s as { stageContains?: string }).stageContains ?? "won"})`;
}

/** P12.1 — Sequential funnel: cohort must satisfy each stage in order (timestamps non-decreasing). */
export const funnel = query({
  args: {
    fromMs: v.number(),
    toMs: v.number(),
    workspaceSlug: v.optional(v.string()),
    firstSeenSource: v.optional(v.string()),
    stages: v.array(funnelStageValidator),
  },
  handler: async (ctx, args) => {
    const wsId = await workspaceIdFromSlug(ctx, args.workspaceSlug);
    if (!wsId) return null;

    const allContacts = await ctx.db
      .query("contacts")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", wsId))
      .collect();

    const src = args.firstSeenSource?.trim();
    const cohort = allContacts.filter((c) => {
      if (c.archived) return false;
      if (c.createdAt < args.fromMs || c.createdAt > args.toMs) return false;
      if (src && c.firstSeenSource !== src) return false;
      return true;
    });

    if (cohort.length === 0) {
      return {
        workspaceId: wsId,
        cohortSize: 0,
        stages: [
          {
            key: "start",
            label: "Contacts (cohort start)",
            count: 0,
            pctOfPrevious: null as number | null,
            pctOfStart: null as number | null,
            dropoffFromPrevious: 0,
          },
        ],
      };
    }

    const cohortIds = new Set(cohort.map((c) => c._id));
    const cohortById = new Map(cohort.map((c) => [c._id, c] as const));
    let prevTimes = new Map<Id<"contacts">, number>(
      cohort.map((c) => [c._id, c.createdAt] as const),
    );
    let currentIds = new Set(cohort.map((c) => c._id));

    const stagesOut: {
      key: string;
      label: string;
      count: number;
      pctOfPrevious: number | null;
      pctOfStart: number | null;
      dropoffFromPrevious: number;
    }[] = [
      {
        key: "cohort",
        label: src
          ? `Contacts (${src})`
          : "Contacts (cohort start)",
        count: currentIds.size,
        pctOfPrevious: null,
        pctOfStart: 100,
        dropoffFromPrevious: 0,
      },
    ];

    const callLogs = (await ctx.db.query("callLogs").collect()).filter(
      (l) =>
        l.workspaceId === wsId &&
        l.contactId &&
        cohortIds.has(l.contactId) &&
        l.endedAt !== undefined &&
        l.endedAt >= args.fromMs &&
        l.endedAt <= args.toMs,
    );

    let stageIdx = 0;
    for (const stage of args.stages) {
      const prevCount = currentIds.size;
      if (prevCount === 0) {
        currentIds = new Set();
        prevTimes = new Map();
        stagesOut.push({
          key: `stage_${stageIdx}`,
          label: stageLabel(stage as never),
          count: 0,
          pctOfPrevious: 0,
          pctOfStart: 0,
          dropoffFromPrevious: 0,
        });
        stageIdx += 1;
        continue;
      }

      if (stage.kind === "call_ended") {
        const allow = new Set(
          (stage.dispositions?.length
            ? stage.dispositions
            : ["completed"]
          ).map((d) => d.toLowerCase()),
        );
        const firstByContact = new Map<Id<"contacts">, number>();
        for (const log of callLogs) {
          const cid = log.contactId!;
          if (!currentIds.has(cid)) continue;
          const disp = (log.disposition ?? "").toLowerCase();
          if (!allow.has(disp)) continue;
          const tMin = prevTimes.get(cid) ?? 0;
          if (log.endedAt! < tMin) continue;
          const prev = firstByContact.get(cid);
          if (prev === undefined || log.endedAt! < prev) {
            firstByContact.set(cid, log.endedAt!);
          }
        }
        const next = new Set<Id<"contacts">>();
        const nextTimes = new Map<Id<"contacts">, number>();
        for (const id of currentIds) {
          const t = firstByContact.get(id);
          if (t !== undefined) {
            next.add(id);
            nextTimes.set(id, t);
          }
        }
        currentIds = next;
        prevTimes = nextTimes;
      } else if (stage.kind === "appointment_booked") {
        const appts = await ctx.db
          .query("appointments")
          .withIndex("by_workspaceId_startAt", (q) =>
            q.eq("workspaceId", wsId).gte("startAt", args.fromMs).lte("startAt", args.toMs),
          )
          .collect();
        const firstByContact = new Map<Id<"contacts">, number>();
        for (const a of appts) {
          if (!a.contactId || !currentIds.has(a.contactId)) continue;
          if (a.status !== "booked" && a.status !== "rescheduled") continue;
          const tMin = prevTimes.get(a.contactId) ?? 0;
          if (a.startAt < tMin) continue;
          const prevT = firstByContact.get(a.contactId);
          if (prevT === undefined || a.startAt < prevT) {
            firstByContact.set(a.contactId, a.startAt);
          }
        }
        const next = new Set<Id<"contacts">>();
        const nextTimes = new Map<Id<"contacts">, number>();
        for (const id of currentIds) {
          const t = firstByContact.get(id);
          if (t !== undefined) {
            next.add(id);
            nextTimes.set(id, t);
          }
        }
        currentIds = next;
        prevTimes = nextTimes;
      } else if (stage.kind === "deal_won") {
        const needle = (stage.stageContains ?? "won").toLowerCase();
        const deals = (await ctx.db.query("deals").collect()).filter(
          (d) =>
            d.workspaceId === wsId &&
            d.closedAt !== undefined &&
            d.closedAt >= args.fromMs &&
            d.closedAt <= args.toMs &&
            d.stage.toLowerCase().includes(needle),
        );
        const firstByContact = new Map<Id<"contacts">, number>();
        for (const id of currentIds) {
          const c = cohortById.get(id);
          if (!c) continue;
          const tMin = prevTimes.get(id) ?? 0;
          let best: number | undefined;
          for (const d of deals) {
            const touches =
              d.primaryContactId === id ||
              (c.customerId !== undefined && d.customerId === c.customerId);
            if (!touches) continue;
            if (d.closedAt! < tMin) continue;
            if (best === undefined || d.closedAt! < best) {
              best = d.closedAt!;
            }
          }
          if (best !== undefined) firstByContact.set(id, best);
        }
        const next = new Set<Id<"contacts">>();
        const nextTimes = new Map<Id<"contacts">, number>();
        for (const id of currentIds) {
          const t = firstByContact.get(id);
          if (t !== undefined) {
            next.add(id);
            nextTimes.set(id, t);
          }
        }
        currentIds = next;
      }

      const n = currentIds.size;
      const startN = cohort.length;
      stagesOut.push({
        key: `stage_${stageIdx}`,
        label: stageLabel(stage as never),
        count: n,
        pctOfPrevious: prevCount ? Math.round((n / prevCount) * 1000) / 10 : 0,
        pctOfStart: startN ? Math.round((n / startN) * 1000) / 10 : 0,
        dropoffFromPrevious: prevCount - n,
      });
      stageIdx += 1;
    }

    return { workspaceId: wsId, cohortSize: cohort.length, stages: stagesOut };
  },
});

/** P12.2 — Attribution by firstSeenSource or utm_source (customFields). */
export const sourceAttribution = query({
  args: {
    fromMs: v.number(),
    toMs: v.number(),
    workspaceSlug: v.optional(v.string()),
    groupBy: v.union(v.literal("firstSeenSource"), v.literal("utm_source")),
  },
  handler: async (ctx, args) => {
    const wsId = await workspaceIdFromSlug(ctx, args.workspaceSlug);
    if (!wsId) return null;

    const contacts = await ctx.db
      .query("contacts")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", wsId))
      .collect();

    const inWindow = contacts.filter(
      (c) =>
        !c.archived &&
        c.createdAt >= args.fromMs &&
        c.createdAt <= args.toMs,
    );

    function groupKey(c: Doc<"contacts">): string {
      if (args.groupBy === "utm_source") {
        const u = c.customFields?.utm_source?.trim();
        if (u) return u;
      }
      return c.firstSeenSource?.trim() || "unknown";
    }

    const byGroup = new Map<string, Set<Id<"contacts">>>();
    for (const c of inWindow) {
      const k = groupKey(c);
      if (!byGroup.has(k)) byGroup.set(k, new Set());
      byGroup.get(k)!.add(c._id);
    }

    const calls = (await ctx.db.query("callLogs").collect()).filter(
      (l) =>
        l.workspaceId === wsId &&
        l.contactId &&
        l.endedAt &&
        l.endedAt >= args.fromMs &&
        l.endedAt <= args.toMs,
    );

    const appts = await ctx.db
      .query("appointments")
      .withIndex("by_workspaceId_startAt", (q) =>
        q.eq("workspaceId", wsId).gte("startAt", args.fromMs).lte("startAt", args.toMs),
      )
      .collect();

    const wonDeals = (await ctx.db.query("deals").collect()).filter(
      (d) =>
        d.workspaceId === wsId &&
        d.closedAt &&
        d.closedAt >= args.fromMs &&
        d.closedAt <= args.toMs &&
        d.stage.toLowerCase().includes("won"),
    );

    const rows: {
      source: string;
      contacts: number;
      callsEnded: number;
      booked: number;
      wonDeals: number;
      wonValue: number;
    }[] = [];

    for (const source of Array.from(byGroup.keys()).sort()) {
      const idSet = byGroup.get(source)!;
      let callsEnded = 0;
      for (const l of calls) {
        if (l.contactId && idSet.has(l.contactId)) callsEnded += 1;
      }

      let booked = 0;
      for (const a of appts) {
        if (!a.contactId || !idSet.has(a.contactId)) continue;
        if (a.status !== "booked" && a.status !== "rescheduled") continue;
        booked += 1;
      }

      let won = 0;
      let wonValue = 0;
      const dealSeen = new Set<string>();
      for (const d of wonDeals) {
        let touches = false;
        if (d.primaryContactId && idSet.has(d.primaryContactId)) {
          touches = true;
        } else if (d.customerId) {
          for (const cid of idSet) {
            const c = contacts.find((x) => x._id === cid);
            if (c?.customerId === d.customerId) {
              touches = true;
              break;
            }
          }
        }
        if (!touches) continue;
        const dk = `${d._id}`;
        if (dealSeen.has(dk)) continue;
        dealSeen.add(dk);
        won += 1;
        wonValue += d.value ?? 0;
      }

      rows.push({
        source,
        contacts: idSet.size,
        callsEnded,
        booked,
        wonDeals: won,
        wonValue,
      });
    }

    const totalRevenue = rows.reduce((s, r) => s + r.wonValue, 0);
    const withPct = rows.map((r) => ({
      ...r,
      revenuePctOfTotal: totalRevenue
        ? Math.round((r.wonValue / totalRevenue) * 1000) / 10
        : 0,
    }));

    return { workspaceId: wsId, rows: withPct, totalRevenue };
  },
});

/** P12.3 — Executive KPIs (single workspace or all workspaces for “agency” view). */
export const execDashboard = query({
  args: {
    workspaceSlug: v.optional(v.string()),
    /** When true and workspaceSlug omitted, aggregate every workspace row. */
    allWorkspaces: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const d7 = now - 7 * 86400000;
    const d30 = now - 30 * 86400000;

    async function kpiForWorkspace(wsId: Id<"workspaces">) {
      const contacts = await ctx.db
        .query("contacts")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", wsId))
        .collect();
      const active = contacts.filter((c) => !c.archived);
      const new7 = active.filter((c) => c.createdAt >= d7).length;
      const new30 = active.filter((c) => c.createdAt >= d30).length;

      const calls = (await ctx.db.query("callLogs").collect()).filter(
        (l) =>
          l.workspaceId === wsId &&
          l.endedAt &&
          l.endedAt >= d30 &&
          l.disposition.toLowerCase() === "completed",
      );
      const callsCompleted = calls.length;

      const apptsBooked = (
        await ctx.db
          .query("appointments")
          .withIndex("by_workspaceId_startAt", (q) =>
            q.eq("workspaceId", wsId).gte("startAt", d30),
          )
          .collect()
      ).filter((a) => a.status === "booked" || a.status === "rescheduled").length;

      const bookedRatePct =
        callsCompleted > 0
          ? Math.round((apptsBooked / callsCompleted) * 1000) / 10
          : null;

      const apptsWithContact = (
        await ctx.db
          .query("appointments")
          .withIndex("by_workspaceId_startAt", (q) => q.eq("workspaceId", wsId))
          .collect()
      ).filter((a) => a.contactId && (a.status === "booked" || a.status === "rescheduled"));

      const contactCreated = new Map(
        active.map((c) => [c._id, c.createdAt] as const),
      );
      const deltas: number[] = [];
      for (const a of apptsWithContact) {
        const cAt = contactCreated.get(a.contactId!);
        if (cAt === undefined) continue;
        const firstT = Math.min(a.createdAt, a.startAt);
        if (firstT >= cAt) deltas.push(firstT - cAt);
      }
      const avgTimeToBookMs =
        deltas.length > 0
          ? Math.round(deltas.reduce((s, x) => s + x, 0) / deltas.length)
          : null;

      const followUps = await ctx.db.query("followUps").collect();
      const overdue = followUps.filter(
        (f) =>
          f.workspaceId === wsId &&
          !f.completedAt &&
          f.dueAt < now,
      ).length;

      const runs = await ctx.db.query("workflowRuns").collect();
      const workflowsRunning = runs.filter(
        (r) =>
          r.workspaceId === wsId &&
          (r.status === "running" || r.status === "waiting"),
      ).length;

      const exceptions = await ctx.db.query("exceptions").collect();
      const openExceptions = exceptions.filter(
        (e) => e.workspaceId === wsId && e.status === "open",
      ).length;

      const deals = (await ctx.db.query("deals").collect()).filter(
        (d) => d.workspaceId === wsId,
      );
      const won30 = deals.filter(
        (d) =>
          d.closedAt &&
          d.closedAt >= d30 &&
          d.closedAt <= now &&
          d.stage.toLowerCase().includes("won"),
      );
      const wonRevenue30d = won30.reduce((s, d) => s + (d.value ?? 0), 0);
      /** Proxy: interpret closed-won last 30d as monthly-ish signal (no billing integration). */
      const mrrProxy = Math.round((wonRevenue30d / 30) * 100) / 100;

      return {
        newContacts7d: new7,
        newContacts30d: new30,
        callsCompleted30d: callsCompleted,
        appointmentsBooked30d: apptsBooked,
        bookedRatePct,
        avgTimeToBookMs,
        followUpsOverdue: overdue,
        workflowsRunning,
        openExceptions,
        wonRevenue30d,
        mrrProxy,
      };
    }

    if (args.workspaceSlug?.trim()) {
      const wsId = await workspaceIdFromSlug(ctx, args.workspaceSlug);
      if (!wsId) return null;
      const ws = await ctx.db.get(wsId);
      const k = await kpiForWorkspace(wsId);
      return {
        mode: "workspace" as const,
        workspace: ws
          ? { _id: ws._id, name: ws.name, slug: ws.slug }
          : { _id: wsId, name: "", slug: args.workspaceSlug!.trim() },
        ...k,
      };
    }

    if (args.allWorkspaces === true) {
      const all = await ctx.db.query("workspaces").collect();
      const breakdown = [];
      let sumNew7 = 0;
      let sumNew30 = 0;
      let sumRev = 0;
      let sumMrr = 0;
      let sumExc = 0;
      let sumFlow = 0;
      let sumCalls = 0;
      let sumBooked = 0;
      for (const w of all) {
        const k = await kpiForWorkspace(w._id);
        breakdown.push({
          workspaceId: w._id,
          name: w.name,
          slug: w.slug,
          ...k,
        });
        sumNew7 += k.newContacts7d;
        sumNew30 += k.newContacts30d;
        sumRev += k.wonRevenue30d;
        sumMrr += k.mrrProxy;
        sumExc += k.openExceptions;
        sumFlow += k.workflowsRunning;
        sumCalls += k.callsCompleted30d;
        sumBooked += k.appointmentsBooked30d;
      }
      const bookedRate =
        sumCalls > 0 ? Math.round((sumBooked / sumCalls) * 1000) / 10 : null;
      return {
        mode: "agency" as const,
        aggregate: {
          newContacts7d: sumNew7,
          newContacts30d: sumNew30,
          callsCompleted30d: sumCalls,
          appointmentsBooked30d: sumBooked,
          bookedRatePct: bookedRate,
          avgTimeToBookMs: null as number | null,
          followUpsOverdue: breakdown.reduce((s, b) => s + b.followUpsOverdue, 0),
          workflowsRunning: sumFlow,
          openExceptions: sumExc,
          wonRevenue30d: sumRev,
          mrrProxy: Math.round(sumMrr * 100) / 100,
        },
        breakdown,
      };
    }

    const wsId = await workspaceIdFromSlug(ctx, undefined);
    if (!wsId) return null;
    const ws = await ctx.db.get(wsId);
    const k = await kpiForWorkspace(wsId);
    return {
      mode: "workspace" as const,
      workspace: ws
        ? { _id: ws._id, name: ws.name, slug: ws.slug }
        : { _id: wsId, name: "Default", slug: DEFAULT_SLUG },
      ...k,
    };
  },
});
