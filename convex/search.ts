import { query } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";

/** Results per indexed table; round-robin merge caps total below. */
const SEARCH_INDEX_LIMIT = 10;
/** Call logs have no search index in schema; keep a small bounded scan. */
const CALL_LOG_SCAN_LIMIT = 400;
const MAX_RESULTS = 30;

function includes(haystack: string | undefined | null, needle: string): boolean {
  if (haystack === undefined || haystack === null) return false;
  return haystack.toLowerCase().includes(needle);
}

type SearchResult =
  | {
      kind: "contact";
      id: string;
      label: string;
      sublabel: string;
      href: string;
    }
  | {
      kind: "customer";
      id: string;
      label: string;
      sublabel: string;
      href: string;
    }
  | {
      kind: "callLog";
      id: string;
      label: string;
      sublabel: string;
      href: string;
    }
  | {
      kind: "note";
      id: string;
      label: string;
      sublabel: string;
      href: string;
    }
  | {
      kind: "deal";
      id: string;
      label: string;
      sublabel: string;
      href: string;
    };

function mergeRoundRobin(buckets: SearchResult[][], max: number): SearchResult[] {
  const queues = buckets.map((b) => [...b]);
  const out: SearchResult[] = [];
  while (out.length < max && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      if (out.length >= max) break;
      const next = q.shift();
      if (next) out.push(next);
    }
  }
  return out;
}

function noteHref(note: Doc<"notes">): string {
  if (note.contactId) {
    return `/dashboard/contacts/${note.contactId}`;
  }
  if (note.customerId) {
    return `/dashboard/customers/${note.customerId}`;
  }
  if (note.taskId) {
    return `/dashboard/tasks`;
  }
  return `/dashboard/crm`;
}

function callHref(log: Doc<"callLogs">): string {
  if (log.contactId) {
    return `/dashboard/contacts/${log.contactId}`;
  }
  return `/dashboard/tasks`;
}

export const run = query({
  args: { q: v.string() },
  handler: async (ctx, { q }): Promise<SearchResult[]> => {
    const raw = q.trim();
    if (!raw) {
      return [];
    }

    const contactDocs = await ctx.db
      .query("contacts")
      .withSearchIndex("search_displayName", (sq) =>
        sq.search("displayName", raw),
      )
      .filter((fq) =>
        fq.or(
          fq.eq(fq.field("archived"), undefined),
          fq.eq(fq.field("archived"), false),
        ),
      )
      .take(SEARCH_INDEX_LIMIT);

    const contactHits: SearchResult[] = contactDocs.map((c) => {
      const sub =
        [c.email?.trim(), c.phone?.trim()].filter(Boolean).join(" · ") ||
        "Contact";
      return {
        kind: "contact",
        id: c._id,
        label: c.displayName,
        sublabel: sub,
        href: `/dashboard/contacts/${c._id}`,
      };
    });

    const customerDocs = await ctx.db
      .query("customers")
      .withSearchIndex("search_name", (sq) => sq.search("name", raw))
      .take(SEARCH_INDEX_LIMIT);

    const customerHits: SearchResult[] = customerDocs.map((c) => ({
      kind: "customer",
      id: c._id,
      label: c.name,
      sublabel: c.domain?.trim() || "Customer account",
      href: `/dashboard/customers/${c._id}`,
    }));

    const callLogs = await ctx.db
      .query("callLogs")
      .order("desc")
      .take(CALL_LOG_SCAN_LIMIT);

    const needle = raw.toLowerCase();
    const callHits: SearchResult[] = [];
    for (const log of callLogs) {
      if (callHits.length >= SEARCH_INDEX_LIMIT) break;
      if (
        includes(log.summary, needle) ||
        includes(log.retellCallId, needle) ||
        includes(log.fromNumber, needle) ||
        includes(log.toNumber, needle)
      ) {
        const label =
          log.summary?.trim().slice(0, 96) ||
          `${log.direction} call · ${log.disposition}`;
        callHits.push({
          kind: "callLog",
          id: log._id,
          label,
          sublabel: `${log.fromNumber} → ${log.toNumber}`,
          href: callHref(log),
        });
      }
    }

    const noteDocs = await ctx.db
      .query("notes")
      .withSearchIndex("search_body", (sq) => sq.search("body", raw))
      .take(SEARCH_INDEX_LIMIT);

    const noteHits: SearchResult[] = noteDocs.map((note) => {
      const oneLine = note.body.trim().split(/\r?\n/)[0] ?? note.body;
      const label =
        oneLine.length > 88 ? `${oneLine.slice(0, 85)}…` : oneLine;
      const sub = [note.author?.trim(), "Note"].filter(Boolean).join(" · ");
      return {
        kind: "note",
        id: note._id,
        label: label || "Note",
        sublabel: sub || "Note",
        href: noteHref(note),
      };
    });

    const dealDocs = await ctx.db
      .query("deals")
      .withSearchIndex("search_title", (sq) => sq.search("title", raw))
      .take(SEARCH_INDEX_LIMIT);

    const dealHits: SearchResult[] = [];
    for (const deal of dealDocs) {
      const cust = await ctx.db.get(deal.customerId);
      dealHits.push({
        kind: "deal",
        id: deal._id,
        label: deal.title,
        sublabel: cust?.name?.trim()
          ? `${cust.name} · ${deal.stage}`
          : deal.stage,
        href: `/dashboard/deals`,
      });
    }

    return mergeRoundRobin(
      [contactHits, customerHits, callHits, noteHits, dealHits],
      MAX_RESULTS,
    );
  },
});
