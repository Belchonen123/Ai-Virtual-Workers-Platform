"use client";

import { Mail, MessageSquare, Phone } from "lucide-react";

import type { Id } from "@/convex/_generated/dataModel";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import type { ConversationRow } from "./ConversationView";

export type ListFilter =
  | "all"
  | "unread"
  | "assigned"
  | "open"
  | "snoozed"
  | "resolved";
export type ChannelFilter = "all" | "email" | "sms" | "voice";

export type EnrichedConversation = ConversationRow & {
  lastMessageAt: number;
  unreadCount?: number;
  inboxStatus?: "open" | "snoozed" | "resolved";
  assignedToUserId?: string;
};

function ChannelIcon({ channel }: { channel: "email" | "sms" | "voice" }) {
  if (channel === "sms") {
    return <MessageSquare className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />;
  }
  if (channel === "voice") {
    return <Phone className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />;
  }
  return <Mail className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />;
}

const chip = (active: boolean) =>
  cn(
    "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
    active
      ? "border-primary/40 bg-primary/[0.12] text-foreground"
      : "border-border/60 bg-background text-muted-foreground hover:border-border hover:text-foreground",
  );

export type InboxListProps = {
  rows: EnrichedConversation[];
  selectedId: Id<"inboxConversations"> | null;
  onSelect: (id: Id<"inboxConversations">) => void;
  selection: Set<string>;
  onToggleRow: (id: string, checked: boolean) => void;
  listFilter: ListFilter;
  onListFilter: (f: ListFilter) => void;
  channelFilter: ChannelFilter;
  onChannelFilter: (f: ChannelFilter) => void;
  /** Pagination */
  canLoadMore: boolean;
  onLoadMore: () => void;
  isLoadingMore: boolean;
};

export function InboxList({
  rows,
  selectedId,
  onSelect,
  selection,
  onToggleRow,
  listFilter,
  onListFilter,
  channelFilter,
  onChannelFilter,
  canLoadMore,
  onLoadMore,
  isLoadingMore,
}: InboxListProps) {
  const listChips: { id: ListFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread" },
    { id: "assigned", label: "Assigned to me" },
    { id: "open", label: "Open" },
    { id: "snoozed", label: "Snoozed" },
    { id: "resolved", label: "Resolved" },
  ];
  const channelChips: { id: ChannelFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "sms", label: "SMS" },
    { id: "email", label: "Email" },
    { id: "voice", label: "Voice" },
  ];

  const allSelected =
    rows.length > 0 && rows.every((r) => selection.has(r._id as string));

  return (
    <div className="flex h-full min-h-[70vh] flex-col border-r border-border/50 bg-card/30">
      <div className="shrink-0 space-y-2 border-b border-border/50 p-2">
        <div className="flex flex-wrap gap-1">
          {listChips.map((c) => (
            <button
              key={c.id}
              type="button"
              className={chip(listFilter === c.id)}
              onClick={() => onListFilter(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {channelChips.map((c) => (
            <button
              key={c.id}
              type="button"
              className={chip(channelFilter === c.id)}
              onClick={() => onChannelFilter(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-b border-border/50 px-2 py-1.5">
        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(e) => {
              const on = e.target.checked;
              for (const r of rows) {
                onToggleRow(r._id as string, on);
              }
            }}
            className="rounded border-border"
          />
          Select page
        </label>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 ? (
          <li className="px-3 py-8 text-center text-sm text-muted-foreground">
            No conversations match.
          </li>
        ) : (
          rows.map((c) => {
            const active = selectedId === c._id;
            const unread = (c.unreadCount ?? 0) > 0;
            return (
              <li
                key={c._id}
                className={cn(
                  "flex gap-2 border-b border-border/35 px-2 py-2 text-left transition-colors",
                  active ? "bg-primary/[0.08]" : "hover:bg-muted/40",
                )}
              >
                <input
                  type="checkbox"
                  className="mt-1.5 shrink-0 rounded border-border"
                  checked={selection.has(c._id as string)}
                  onChange={(e) => onToggleRow(c._id as string, e.target.checked)}
                  onClick={(e) => e.stopPropagation()}
                />
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => onSelect(c._id)}
                >
                  <div className="flex items-center gap-2">
                    <ChannelIcon channel={c.channel} />
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {c.contactDisplayName ?? "Unknown"}
                    </span>
                    {unread ? (
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
                        {(c.unreadCount ?? 0) > 9 ? "9+" : c.unreadCount}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {c.lastPreview ?? "—"}
                  </p>
                </button>
              </li>
            );
          })
        )}
      </ul>
      {canLoadMore ? (
        <div className="shrink-0 border-t border-border/50 p-2">
          <button
            type="button"
            disabled={isLoadingMore}
            onClick={onLoadMore}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-full")}
          >
            {isLoadingMore ? "Loading…" : "Load more"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
