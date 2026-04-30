"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { MessageCircle, Send, X } from "lucide-react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

/** Turn bare https URLs in assistant replies into clickable links. */
function linkifyContent(text: string): ReactNode {
  const re = /(https?:\/\/[^\s<>"'`;]+)/gi;
  const parts = text.split(re);
  return parts.map((part, idx) => {
    if (/^https?:\/\//i.test(part)) {
      const href = part.replace(/[),.;!?]+$/, "");
      const trailing = part.slice(href.length);
      return (
        <Fragment key={`${idx}-${href}`}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary underline underline-offset-2"
          >
            {href}
          </a>
          {trailing}
        </Fragment>
      );
    }
    return part;
  });
}

/** Heuristic: visitor wants to reach a human (opens lead form automatically). */
function wantsHumanContact(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (
    /\b(don'?t|do not|no thanks|not interested|without)\b.*\b(human|sales|person|call)\b/i.test(
      t,
    )
  ) {
    return false;
  }
  return /\b(real person|human(?:\s+being)?|talk to (?:a )?(?:human|someone|person)|live (?:agent|rep|person)|sales(?:\s+team)?|account exec|schedule (?:a )?call|book (?:a )?call|speak (?:to|with) (?:a )?(?:human|rep|someone)|get in touch|contact (?:your |a )?team|callback from|call me back)\b/i.test(
    t,
  );
}

export function PublicChatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "Hi — I’m the Actualizer assistant. I’ll ask three quick things so I can point you to the right demo or plan: your business, the task you want automated, and what systems you use today. First: what kind of business or industry are you in?",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadName, setLeadName] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadNotes, setLeadNotes] = useState("");
  const [leadError, setLeadError] = useState<string | null>(null);
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const saveLead = useMutation(api.leads.create);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    const next: Msg[] = [...messages, { role: "user", content: text }];
    if (wantsHumanContact(text)) {
      setLeadOpen(true);
      setLeadError(null);
    }
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Chat failed");
      }
      setMessages((m) => [
        ...m,
        { role: "assistant", content: data.reply ?? "—" },
      ]);
    } catch (e) {
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content:
            e instanceof Error
              ? e.message
              : "Something went wrong. Try again shortly.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function submitLead(e: React.FormEvent) {
    e.preventDefault();
    setLeadError(null);
    const name = leadName.trim();
    const email = leadEmail.trim();
    if (!name) {
      setLeadError("Please enter your name.");
      return;
    }
    if (!email) {
      setLeadError("Please enter your email.");
      return;
    }
    const visitorNotes = leadNotes.trim();
    const transcriptBlock =
      messages.length > 0
        ? [
            "--- Recent chat (for follow-up context) ---",
            ...messages.slice(-14).map((m) => `${m.role}: ${m.content}`),
          ].join("\n")
        : "";
    const notes =
      [visitorNotes, transcriptBlock].filter(Boolean).join("\n\n") || undefined;

    setLeadSubmitting(true);
    try {
      await saveLead({
        email,
        name,
        notes,
        source: "chatbot",
        intent: "talk_to_human",
      });
      setLeadOpen(false);
      setLeadName("");
      setLeadEmail("");
      setLeadNotes("");
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content:
            "Thanks — we saved your name and email. A teammate will follow up soon.",
        },
      ]);
    } catch (err) {
      setLeadError(
        err instanceof Error ? err.message : "Could not save. Try again.",
      );
    } finally {
      setLeadSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label="Open chat"
        onClick={() => setOpen(true)}
        className={cn(
          "fixed right-5 bottom-5 z-[60] flex size-12 items-center justify-center rounded-full shadow-lg",
          "bg-primary text-primary-foreground",
          "hover:opacity-95 active:scale-[0.98]",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        )}
      >
        <MessageCircle className="size-6" strokeWidth={1.75} />
      </button>

      {open ? (
        <div className="fixed right-5 bottom-20 z-[60] flex w-[min(100vw-2rem,22rem)] flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-2xl">
          <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
            <span className="text-sm font-semibold text-foreground">
              Actualizer
            </span>
            <button
              type="button"
              aria-label="Close chat"
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => setOpen(false)}
            >
              <X className="size-4" />
            </button>
          </div>
          <div
            className="max-h-[min(55vh,360px)] space-y-2 overflow-y-auto px-3 py-3 text-sm"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.map((m, i) => (
              <div
                key={i}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 leading-relaxed",
                  m.role === "user"
                    ? "ml-6 bg-primary/15 text-foreground"
                    : "mr-4 bg-muted/50 text-muted-foreground",
                )}
              >
                {m.role === "assistant" ? linkifyContent(m.content) : m.content}
              </div>
            ))}
            {busy ? (
              <div className="mr-4 flex items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
                <span
                  className="inline-flex size-1.5 animate-pulse rounded-full bg-primary"
                  aria-hidden
                />
                Thinking…
              </div>
            ) : null}
          </div>
          <div className="border-t border-border/60 p-2">
            {!leadOpen ? (
              <button
                type="button"
                className="mb-2 w-full text-left text-xs font-medium text-primary hover:underline"
                onClick={() => {
                  setLeadOpen(true);
                  setLeadError(null);
                }}
              >
                Talk to a real person — name &amp; email
              </button>
            ) : (
              <form onSubmit={submitLead} className="mb-2 space-y-1.5">
                <p className="text-[11px] leading-snug text-muted-foreground">
                  We&apos;ll save this to our leads list so someone on the team
                  can reach you.
                </p>
                {leadError ? (
                  <p className="text-[11px] text-destructive">{leadError}</p>
                ) : null}
                <input
                  value={leadName}
                  onChange={(e) => setLeadName(e.target.value)}
                  placeholder="Full name *"
                  required
                  autoComplete="name"
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                />
                <input
                  required
                  type="email"
                  value={leadEmail}
                  onChange={(e) => setLeadEmail(e.target.value)}
                  placeholder="Email *"
                  autoComplete="email"
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                />
                <textarea
                  value={leadNotes}
                  onChange={(e) => setLeadNotes(e.target.value)}
                  placeholder="Optional: what should we know?"
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-background px-2 py-1 text-xs"
                />
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "sm" }),
                      "h-7 text-xs",
                    )}
                    disabled={leadSubmitting}
                    onClick={() => {
                      setLeadOpen(false);
                      setLeadError(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={leadSubmitting}
                    className={cn(buttonVariants({ size: "sm" }), "h-7 text-xs")}
                  >
                    {leadSubmitting ? "Saving…" : "Send"}
                  </button>
                </div>
              </form>
            )}
            <div className="flex gap-1.5">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder="Message…"
                className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm"
              />
              <button
                type="button"
                disabled={busy}
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "size-9 shrink-0 p-0",
                )}
                onClick={() => void send()}
              >
                <Send className="size-4" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
