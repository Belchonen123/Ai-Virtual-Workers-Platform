"use client";

import { useEffect } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";
import { MessengerDock } from "@/components/messaging/MessengerDock";

export type ConversationRow = {
  _id: Id<"inboxConversations">;
  contactId: Id<"contacts">;
  channel: "email" | "sms" | "voice";
  contactDisplayName?: string;
  contactEmail?: string | null;
  lastPreview?: string | null;
};

type ConversationViewProps = {
  workspaceId: Id<"workspaces"> | undefined;
  conversation: ConversationRow | null;
};

export function ConversationView({
  workspaceId,
  conversation,
}: ConversationViewProps) {
  const conversationId = conversation?._id;

  const messages = useQuery(
    api.inbox.listMessages,
    conversationId ? { conversationId } : "skip",
  );

  const markRead = useMutation(api.inbox.markConversationRead);

  useEffect(() => {
    if (!conversationId) return;
    void markRead({ conversationId });
  }, [conversationId, markRead]);

  if (!conversation) {
    return (
      <div className="flex flex-1 items-center justify-center bg-muted/20 p-8 text-center text-sm text-muted-foreground">
        Select a conversation
      </div>
    );
  }

  return (
    <div className="flex min-h-[70vh] flex-1 flex-col bg-background">
      <div className="border-b border-border/50 px-4 py-3">
        <h2 className="text-base font-semibold text-foreground">
          {conversation.contactDisplayName ?? "Contact"}
        </h2>
        {conversation.contactEmail ? (
          <p className="text-xs text-muted-foreground">{conversation.contactEmail}</p>
        ) : null}
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages === undefined ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          messages.map((m) => (
            <div
              key={m._id}
              className={cn(
                "rounded-lg border border-border/50 px-3 py-2 text-sm",
                m.direction === "outbound"
                  ? "ml-8 bg-primary/[0.06]"
                  : "mr-8 bg-muted/30",
              )}
            >
              <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{m.direction}</span>
                <span>{m.status}</span>
                {m.subject ? <span className="truncate">{m.subject}</span> : null}
              </div>
              {m.textBody ? (
                <p className="mt-2 whitespace-pre-wrap text-foreground">{m.textBody}</p>
              ) : m.htmlBody ? (
                <div
                  className="mt-2 max-w-none break-words text-sm leading-relaxed text-foreground [&_a]:text-primary"
                  // eslint-disable-next-line react/no-danger
                  dangerouslySetInnerHTML={{ __html: m.htmlBody }}
                />
              ) : null}
            </div>
          ))
        )}
      </div>
      <MessengerDock
        workspaceId={workspaceId}
        contactId={conversation.contactId}
        channel={conversation.channel}
        heading={
          conversation.channel === "email"
            ? "Reply (Resend)"
            : conversation.channel === "sms"
              ? "Reply (Telnyx SMS)"
              : "Send"
        }
      />
    </div>
  );
}
