import { internalQuery } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";

const DEFAULT_SLUG = "default";
const MAX_SCAN_CALLS = 12_000;
const MAX_SCAN_CONTACTS = 6_000;

export const resolveWorkspace = internalQuery({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const s = slug.trim().toLowerCase() || DEFAULT_SLUG;
    return await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", s))
      .unique();
  },
});

type Link = { label: string; href: string };

function contactHref(id: Id<"contacts">): Link {
  return {
    label: "Open contact",
    href: `/dashboard/contacts/${id}`,
  };
}

/** Aggregated call dispositions in a time window (uses endedAt → startedAt → createdAt). */
export const toolGetCallDispositionStats = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    fromMs: v.number(),
    toMs: v.number(),
  },
  handler: async (ctx, { workspaceId, fromMs, toMs }) => {
    const logs = await ctx.db.query("callLogs").take(MAX_SCAN_CALLS);
    const byDisposition: Record<string, number> = {};
    let totalInWindow = 0;
    for (const log of logs) {
      if (log.workspaceId !== workspaceId) continue;
      const t = log.endedAt ?? log.startedAt ?? log.createdAt;
      if (t < fromMs || t > toMs) continue;
      totalInWindow += 1;
      const d = (log.disposition ?? "unknown").toLowerCase();
      byDisposition[d] = (byDisposition[d] ?? 0) + 1;
    }
    const links: Link[] = [
      { label: "All contacts", href: "/dashboard/contacts" },
    ];
    const ranked = Object.entries(byDisposition).sort((a, b) => b[1] - a[1]);
    for (const [disp, n] of ranked.slice(0, 6)) {
      if (n <= 0) continue;
      links.push({
        label: `Contacts · ${disp} (${n} in window)`,
        href: `/dashboard/contacts?disposition=${encodeURIComponent(disp)}`,
      });
    }
    return {
      totalCallsInWindow: totalInWindow,
      byDisposition,
      fromMs,
      toMs,
      links,
    };
  },
});

/** Search contacts: text match on display name / company / email; optional stage, tag, created range. */
export const toolSearchContacts = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    searchText: v.optional(v.string()),
    leadStage: v.optional(v.string()),
    tagContains: v.optional(v.string()),
    createdAfterMs: v.optional(v.number()),
    createdBeforeMs: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const lim = Math.min(Math.max(args.limit ?? 25, 1), 80);
    const rows = await ctx.db
      .query("contacts")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .take(MAX_SCAN_CONTACTS);

    const st = args.searchText?.trim().toLowerCase();
    const stage = args.leadStage?.trim().toLowerCase();
    const tagNeedle = args.tagContains?.trim().toLowerCase();

    const out: {
      _id: Id<"contacts">;
      displayName: string;
      email: string | null;
      leadStage: string | null;
      company: string | null;
      lastCallDisposition: string | null;
      createdAt: number;
    }[] = [];

    for (const c of rows) {
      if (c.archived) continue;
      if (
        args.createdAfterMs != null &&
        c.createdAt < args.createdAfterMs
      ) {
        continue;
      }
      if (
        args.createdBeforeMs != null &&
        c.createdAt > args.createdBeforeMs
      ) {
        continue;
      }
      if (stage && (c.leadStage ?? "").trim().toLowerCase() !== stage) {
        continue;
      }
      if (tagNeedle) {
        const tags = c.tags ?? [];
        if (!tags.some((t) => t.toLowerCase().includes(tagNeedle))) {
          continue;
        }
      }
      if (st) {
        const blob = `${c.displayName} ${c.company ?? ""} ${c.email ?? ""}`
          .toLowerCase();
        if (!blob.includes(st)) continue;
      }
      out.push({
        _id: c._id,
        displayName: c.displayName,
        email: c.email ?? null,
        leadStage: c.leadStage ?? null,
        company: c.company ?? null,
        lastCallDisposition: c.lastCallDisposition ?? null,
        createdAt: c.createdAt,
      });
      if (out.length >= lim) break;
    }

    const links: Link[] = [{ label: "Contacts table", href: "/dashboard/contacts" }];
    for (const r of out.slice(0, 8)) {
      links.push({
        label: `${r.displayName}`,
        href: `/dashboard/contacts/${r._id}`,
      });
    }
    return { countReturned: out.length, contacts: out, links };
  },
});

/** One contact: profile + deal count + last message hint. */
export const toolGetContactDetail = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
  },
  handler: async (ctx, { workspaceId, contactId }) => {
    const c = await ctx.db.get(contactId);
    if (!c || c.workspaceId !== workspaceId || c.archived) {
      return { error: "Contact not found in this workspace." };
    }
    const deals = await ctx.db
      .query("deals")
      .filter((q) => q.eq(q.field("primaryContactId"), contactId))
      .collect();
    let dealCount = deals.length;
    if (c.customerId) {
      const forCust = await ctx.db
        .query("deals")
        .withIndex("by_customerId", (q) => q.eq("customerId", c.customerId!))
        .collect();
      const set = new Set(deals.map((d) => d._id));
      for (const d of forCust) {
        if (!set.has(d._id)) dealCount += 1;
      }
    }
    const lastMsgs = await ctx.db
      .query("inboxMessages")
      .withIndex("by_contactId_createdAt", (q) => q.eq("contactId", contactId))
      .order("desc")
      .take(3);

    return {
      contact: {
        _id: c._id,
        displayName: c.displayName,
        email: c.email ?? null,
        phone: c.phone ?? c.phoneE164 ?? null,
        company: c.company ?? null,
        leadStage: c.leadStage ?? null,
        tags: c.tags ?? [],
        lastCallAt: c.lastCallAt ?? null,
        lastCallDisposition: c.lastCallDisposition ?? null,
        lastCallSummary: c.lastCallSummary ?? null,
        notes: c.notes ?? null,
        createdAt: c.createdAt,
      },
      dealCount,
      recentMessages: lastMsgs.map((m) => ({
        at: m.createdAt,
        channel: m.channel,
        direction: m.direction,
        preview: (m.textBody ?? m.subject ?? "").slice(0, 160),
      })),
      links: [contactHref(c._id)],
    };
  },
});

/** Last N messages for a contact (inbound = prospect responded). */
export const toolContactMessageHistory = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { workspaceId, contactId, limit }) => {
    const c = await ctx.db.get(contactId);
    if (!c || c.workspaceId !== workspaceId) {
      return { error: "Contact not found in this workspace." };
    }
    const lim = Math.min(Math.max(limit ?? 12, 1), 40);
    const rows = await ctx.db
      .query("inboxMessages")
      .withIndex("by_contactId_createdAt", (q) => q.eq("contactId", contactId))
      .order("desc")
      .take(lim);
    const inboundCount = rows.filter((m) => m.direction === "inbound").length;
    return {
      contactId,
      displayName: c.displayName,
      messageCount: rows.length,
      inboundCount,
      outboundCount: rows.length - inboundCount,
      messages: rows
        .slice()
        .reverse()
        .map((m) => ({
          at: m.createdAt,
          channel: m.channel,
          direction: m.direction,
          status: m.status,
          subject: m.subject ?? null,
          textPreview: (m.textBody ?? "").slice(0, 280),
        })),
      links: [contactHref(contactId)],
    };
  },
});

/** Narrow name / company search when user says "Sarah from Cedar Ridge". */
export const toolFindContactsByIdentity = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    needle: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { workspaceId, needle, limit }) => {
    const n = needle.trim().toLowerCase();
    if (!n) {
      return { matches: [], links: [] as Link[] };
    }
    const lim = Math.min(Math.max(limit ?? 15, 1), 40);
    const rows = await ctx.db
      .query("contacts")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .take(MAX_SCAN_CONTACTS);

    const matches: {
      _id: Id<"contacts">;
      displayName: string;
      company: string | null;
      email: string | null;
      score: number;
    }[] = [];

    for (const c of rows) {
      if (c.archived) continue;
      const name = c.displayName.toLowerCase();
      const company = (c.company ?? "").toLowerCase();
      let score = 0;
      if (name.includes(n) || company.includes(n)) score += 2;
      for (const part of n.split(/\s+/).filter((p) => p.length > 2)) {
        if (name.includes(part)) score += 1;
        if (company.includes(part)) score += 1;
      }
      if (score > 0) {
        matches.push({
          _id: c._id,
          displayName: c.displayName,
          company: c.company ?? null,
          email: c.email ?? null,
          score,
        });
      }
    }
    matches.sort((a, b) => b.score - a.score);
    const top = matches.slice(0, lim);
    const links: Link[] = top.map((m) => ({
      label: `${m.displayName}${m.company ? ` · ${m.company}` : ""}`,
      href: `/dashboard/contacts/${m._id}`,
    }));
    return { matches: top, links };
  },
});

export const toolListDeals = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    stageContains: v.optional(v.string()),
    updatedAfterMs: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const lim = Math.min(Math.max(args.limit ?? 30, 1), 80);
    const rows = await ctx.db.query("deals").take(4000);
    const needle = args.stageContains?.trim().toLowerCase();
    const out: {
      _id: Id<"deals">;
      title: string;
      stage: string;
      value: number | null;
      updatedAt: number;
    }[] = [];
    for (const d of rows) {
      if (d.workspaceId !== args.workspaceId) continue;
      if (args.updatedAfterMs != null && d.updatedAt < args.updatedAfterMs) {
        continue;
      }
      if (
        needle &&
        !(d.stage ?? "").toLowerCase().includes(needle)
      ) {
        continue;
      }
      out.push({
        _id: d._id,
        title: d.title,
        stage: d.stage,
        value: d.value ?? null,
        updatedAt: d.updatedAt,
      });
      if (out.length >= lim) break;
    }
    out.sort((a, b) => b.updatedAt - a.updatedAt);
    return {
      deals: out,
      links: [
        { label: "Deals board", href: "/dashboard/deals" },
        ...out.slice(0, 10).map((d) => ({
          label: d.title,
          href: "/dashboard/deals",
        })),
      ],
    };
  },
});

export const toolFollowUpsSummary = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const now = Date.now();
    const week = now + 7 * 86400000;
    const rows = (await ctx.db.query("followUps").take(8000)).filter(
      (f) => f.workspaceId === workspaceId,
    );

    let open = 0;
    let overdue = 0;
    let due7d = 0;
    for (const f of rows) {
      if (f.completedAt != null) continue;
      open += 1;
      if (f.dueAt < now) overdue += 1;
      else if (f.dueAt <= week) due7d += 1;
    }
    return {
      openFollowUps: open,
      overdue,
      dueNext7Days: due7d,
      links: [{ label: "Tasks", href: "/dashboard/tasks" }],
    };
  },
});

export const toolAppointmentStats = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    fromMs: v.number(),
    toMs: v.number(),
  },
  handler: async (ctx, { workspaceId, fromMs, toMs }) => {
    const rows = await ctx.db
      .query("appointments")
      .withIndex("by_workspaceId_startAt", (q) =>
        q.eq("workspaceId", workspaceId).gte("startAt", fromMs).lte("startAt", toMs),
      )
      .take(2000);
    const byStatus: Record<string, number> = {};
    for (const a of rows) {
      const s = (a.status ?? "unknown").toLowerCase();
      byStatus[s] = (byStatus[s] ?? 0) + 1;
    }
    return {
      total: rows.length,
      byStatus,
      links: [{ label: "Calendars", href: "/dashboard/calendars" }],
    };
  },
});

export const toolListWorkflows = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const rows = await ctx.db
      .query("workflows")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    return {
      workflows: rows.map((w) => ({
        id: w._id,
        name: w.name,
        enabled: w.enabled,
      })),
      links: [
        { label: "Workflows", href: "/dashboard/workflows" },
        ...rows.slice(0, 12).map((w) => ({
          label: w.name,
          href: `/dashboard/workflows/${w._id}`,
        })),
      ],
    };
  },
});

/** Resolve workflow by id or fuzzy name, then return analytics summary (reuses DB reads inline). */
export const toolWorkflowAnalyticsSummary = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    workflowId: v.optional(v.id("workflows")),
    workflowNameSearch: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let wf: Doc<"workflows"> | null = null;
    if (args.workflowId) {
      wf = await ctx.db.get(args.workflowId);
      if (wf && wf.workspaceId !== args.workspaceId) wf = null;
    }
    if (!wf && args.workflowNameSearch?.trim()) {
      const needle = args.workflowNameSearch.trim().toLowerCase();
      const rows = await ctx.db
        .query("workflows")
        .withIndex("by_workspaceId", (q) => q.eq("workspaceId", args.workspaceId))
        .collect();
      wf =
        rows.find((w) => w.name.toLowerCase().includes(needle)) ?? null;
    }
    if (!wf) {
      return { error: "Workflow not found. Use list_workflows or refine name search." };
    }

    const runs = await ctx.db
      .query("workflowRuns")
      .withIndex("by_workflowId", (q) => q.eq("workflowId", wf!._id))
      .collect();

    const now = Date.now();
    const d7 = now - 7 * 86400000;
    const d30 = now - 30 * 86400000;
    let n7 = 0;
    let n30 = 0;
    let completed = 0;
    let failed = 0;
    for (const r of runs) {
      if (r.startedAt >= d7) n7 += 1;
      if (r.startedAt >= d30) n30 += 1;
      const st = String(r.status ?? "").toLowerCase();
      if (st === "completed") completed += 1;
      else if (st === "failed") failed += 1;
    }
    const terminal = completed + failed;
    const completionRate = terminal > 0 ? completed / terminal : null;

    return {
      workflowId: wf._id,
      name: wf.name,
      runsLifetime: runs.length,
      runsLast7d: n7,
      runsLast30d: n30,
      completionRate:
        completionRate != null
          ? Math.round(completionRate * 1000) / 10
          : null,
      links: [
        {
          label: `Open · ${wf.name}`,
          href: `/dashboard/workflows/${wf._id}`,
        },
      ],
    };
  },
});

export const toolOpenExceptionsSummary = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const rows = (await ctx.db
      .query("exceptions")
      .withIndex("by_status", (q) => q.eq("status", "open"))
      .take(2000)
    ).filter((e) => e.workspaceId === workspaceId);

    const bySeverity: Record<string, number> = {};
    for (const e of rows) {
      const s = e.severity ?? "unknown";
      bySeverity[s] = (bySeverity[s] ?? 0) + 1;
    }
    return {
      openCount: rows.length,
      bySeverity,
      sample: rows.slice(0, 8).map((e) => ({
        id: e._id,
        title: e.title,
        severity: e.severity,
      })),
      links: [
        { label: "Exceptions inbox", href: "/dashboard/exceptions" },
        ...rows.slice(0, 5).map((e) => ({
          label: e.title.slice(0, 48),
          href: `/dashboard/exceptions/${e._id}`,
        })),
      ],
    };
  },
});

export const toolListCustomers = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    nameContains: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const lim = Math.min(Math.max(args.limit ?? 20, 1), 60);
    const needle = args.nameContains?.trim().toLowerCase();
    const rows = await ctx.db.query("customers").take(3000);
    const out: {
      _id: Id<"customers">;
      name: string;
      status: string;
    }[] = [];
    for (const c of rows) {
      if (c.workspaceId !== args.workspaceId) continue;
      if (needle && !c.name.toLowerCase().includes(needle)) continue;
      out.push({ _id: c._id, name: c.name, status: c.status });
      if (out.length >= lim) break;
    }
    return {
      customers: out,
      links: [
        { label: "Customers", href: "/dashboard/customers" },
        ...out.slice(0, 10).map((c) => ({
          label: c.name,
          href: `/dashboard/customers/${c._id}`,
        })),
      ],
    };
  },
});
