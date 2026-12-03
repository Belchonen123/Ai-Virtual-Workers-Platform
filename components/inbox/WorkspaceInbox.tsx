"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buttonVariants } from "@/components/ui/button";
import { getInboxLocalUserId } from "@/lib/inbox-local-user";
import { cn } from "@/lib/utils";

import { ConversationView } from "./ConversationView";
import { InboxList, type ChannelFilter, type EnrichedConversation, type ListFilter } from "./InboxList";

const searchInputClass = cn(
  "w-full max-w-md rounded-md border border-border/60 bg-background px-3 py-2 text-sm",
  "placeholder:text-muted-foreground shadow-xs",
  "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
);

export function WorkspaceInbox() {
  const workspaces = useQuery(api.workspaces.list, {});
  const workspaceId = workspaces?.[0]?._id;

  const [meId, setMeId] = useState("");
  useEffect(() => {
    setMeId(getInboxLocalUserId());
  }, []);

  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [searchRaw, setSearchRaw] = useState("");
  const deferredSearch = useDeferredValue(searchRaw.trim());
  const searchActive = deferredSearch.length >= 2;

  const paginatedArgs =
    workspaceId && !searchActive
      ? {
          workspaceId,
          listFilter,
          channelFilter,
          ...(listFilter === "assigned" && meId ? { assignedToUserId: meId } : {}),
        }
      : "skip";

  const { results, status, loadMore } = usePaginatedQuery(
    api.inbox.listConversationsPaginated,
    paginatedArgs,
    { initialNumItems: 40 },
  );

  const searchResults = useQuery(
    api.inbox.searchConversations,
    workspaceId && searchActive
      ? {
          workspaceId,
          q: deferredSearch,
          listFilter,
          channelFilter,
          ...(listFilter === "assigned" && meId ? { assignedToUserId: meId } : {}),
        }
      : "skip",
  );

  const rows: EnrichedConversation[] = useMemo(() => {
    if (searchActive && searchResults !== undefined) {
      return searchResults as EnrichedConversation[];
    }
    if (!searchActive && results) {
      return results as EnrichedConversation[];
    }
    return [];
  }, [searchActive, searchResults, results]);

  const [selectedId, setSelectedId] = useState<Id<"inboxConversations"> | null>(
    null,
  );
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [snoozeIso, setSnoozeIso] = useState("");

  const bulk = useMutation(api.inbox.bulkUpdateConversations);

  useEffect(() => {
    if (!rows.length) {
      setSelectedId(null);
      return;
    }
    if (selectedId && rows.some((r) => r._id === selectedId)) return;
    setSelectedId(rows[0]!._id);
  }, [rows, selectedId]);

  const selectedConversation = useMemo(
    () => rows.find((r) => r._id === selectedId) ?? null,
    [rows, selectedId],
  );

  function onToggleRow(id: string, checked: boolean) {
    setSelection((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const selectedIdsList = useMemo(
    () =>
      [...selection]
        .filter(Boolean)
        .map((id) => id as Id<"inboxConversations">),
    [selection],
  );

  async function bulkResolve() {
    if (selectedIdsList.length === 0) return;
    await bulk({
      conversationIds: selectedIdsList,
      inboxStatus: "resolved",
      snoozedUntil: null,
    });
    setSelection(new Set());
  }

  async function bulkAssignMe() {
    if (!meId || selectedIdsList.length === 0) return;
    await bulk({
      conversationIds: selectedIdsList,
      assignedToUserId: meId,
    });
    setSelection(new Set());
  }

  async function bulkSnooze() {
    if (selectedIdsList.length === 0 || !snoozeIso) return;
    const ts = new Date(snoozeIso).getTime();
    if (Number.isNaN(ts)) return;
    await bulk({
      conversationIds: selectedIdsList,
      inboxStatus: "snoozed",
      snoozedUntil: ts,
    });
    setSelection(new Set());
  }

  const canLoadMore = !searchActive && status === "CanLoadMore";
  const isLoadingMore = status === "LoadingMore";

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-3">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Inbox
        </h1>
        <p className="text-sm text-muted-foreground">
          Workspace conversations — filter, search messages, bulk actions.
        </p>
      </div>

      <input
        type="search"
        value={searchRaw}
        onChange={(e) => setSearchRaw(e.target.value)}
        placeholder="Search message content…"
        className={searchInputClass}
        aria-label="Search conversations"
      />

      {selection.size > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-sm">
          <span className="text-muted-foreground">{selection.size} selected</span>
          <button
            type="button"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
            onClick={() => void bulkAssignMe()}
          >
            Assign to me
          </button>
          <label className="flex items-center gap-1 text-xs text-muted-foreground">
            Snooze until
            <input
              type="datetime-local"
              value={snoozeIso}
              onChange={(e) => setSnoozeIso(e.target.value)}
              className="rounded border border-border/60 bg-background px-1 py-0.5 text-xs"
            />
          </label>
          <button
            type="button"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
            onClick={() => void bulkSnooze()}
          >
            Snooze
          </button>
          <button
            type="button"
            className={cn(buttonVariants({ variant: "default", size: "sm" }))}
            onClick={() => void bulkResolve()}
          >
            Resolve
          </button>
        </div>
      ) : null}

      {!workspaceId && workspaces !== undefined ? (
        <p className="text-sm text-muted-foreground">No workspace.</p>
      ) : null}

      <div className="flex min-h-0 overflow-hidden rounded-xl border border-border/60 bg-card shadow-xs">
        <div className="w-full min-w-0 shrink-0 sm:w-[380px]">
          <InboxList
            rows={rows}
            selectedId={selectedId}
            onSelect={setSelectedId}
            selection={selection}
            onToggleRow={onToggleRow}
            listFilter={listFilter}
            onListFilter={setListFilter}
            channelFilter={channelFilter}
            onChannelFilter={setChannelFilter}
            canLoadMore={canLoadMore}
            onLoadMore={() => loadMore(40)}
            isLoadingMore={isLoadingMore}
          />
        </div>
        <ConversationView
          workspaceId={workspaceId}
          conversation={selectedConversation}
        />
      </div>
    </div>
  );
}
