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

/** Inline **bold** plus linkify on non-bold segments. */
function formatBoldSegments(text: string): ReactNode {
  const segments = text.split(/(\*\*.+?\*\*)/g);
  return segments.map((seg, i) => {
    if (
      seg.length >= 4 &&
      seg.startsWith("**") &&
      seg.endsWith("**") &&
      !seg.slice(2, -2).includes("**")
    ) {
      return (
        <strong key={i} className="font-medium text-foreground">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={i}>{linkifyContent(seg)}</Fragment>;
  });
}

/**
 * Paragraphs and bullet lists (- or •); trims awkward single newlines inside paragraphs.
 */
function renderAssistantContent(text: string): ReactNode {
  const rawLines = text.split("\n");
  type Group = { type: "p" | "ul"; payload: string[] };
  const groups: Group[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const trimmedStart = rawLines[i]?.replace(/^\s+/, "") ?? "";
    if (!trimmedStart.length) {
      i += 1;
      continue;
    }
    if (/^[-•]\s/.test(trimmedStart)) {
      const items: string[] = [];
      while (i < rawLines.length) {
        const t = rawLines[i]?.replace(/^\s+/, "") ?? "";
        if (!t.length) {
          i += 1;
          break;
        }
        if (/^[-•]\s/.test(t)) {
          items.push(t.replace(/^[-•]\s+/, ""));
          i += 1;
        } else {
          break;
        }
      }
      groups.push({ type: "ul", payload: items });
      continue;
    }
    const para: string[] = [];
    while (i < rawLines.length) {
      const t = rawLines[i]?.trimEnd() ?? "";
      if (!t.length) {
        i += 1;
        break;
      }
      const ts = t.replace(/^\s+/, "");
      if (/^[-•]\s/.test(ts)) break;
      para.push(ts);
      i += 1;
    }
    groups.push({ type: "p", payload: [para.join(" ")] });
  }

  if (groups.length === 0) {
    return formatBoldSegments(text.trim());
  }

  return groups.map((g, gi) => {
    if (g.type === "ul") {
      return (
        <ul
          key={gi}
          className="my-1 list-outside list-disc space-y-0.5 pl-4 [li]:pl-0.5"
        >
          {g.payload.map((item, li) => (
            <li key={li} className="text-[13px] leading-snug">
              {formatBoldSegments(item)}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p key={gi} className="text-[13px] leading-snug first:mt-0 [&:not(:first-child)]:mt-2">
        {formatBoldSegments(g.payload[0] ?? "")}
      </p>
    );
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

const LEAD_INTENTS = [
  { value: "qualified_intake", label: "Save my details (intake)" },
  { value: "talk_to_human", label: "Talk to the team" },
  { value: "demo_request", label: "Demo / try it" },
  { value: "pricing_question", label: "Pricing question" },
] as const;

type LeadIntent = (typeof LEAD_INTENTS)[number]["value"];

const OPENING_ASSISTANT_MSG =
  "Hi — I’m the Actualizer assistant. **First**, use **Get a callback** below to save your **name**, **email**, and optional **company** so our team can follow up. After you send that (or tap Cancel if you only want to browse), we’ll go through your business, what you want to automate, and the tools you use today.";

export function PublicChatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    { role: "assistant", content: OPENING_ASSISTANT_MSG },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  /** Form open by default so contact info is the first action. */
  const [leadOpen, setLeadOpen] = useState(true);
  const [leadIntent, setLeadIntent] = useState<LeadIntent>("qualified_intake");
  const [leadName, setLeadName] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadCompany, setLeadCompany] = useState("");
  const [leadNotes, setLeadNotes] = useState("");
  const [leadError, setLeadError] = useState<string | null>(null);
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const saveLead = useMutation(api.leads.create);

  function openLeadPanel(intent: LeadIntent = "qualified_intake") {
    setLeadIntent(intent);
    setLeadOpen(true);
    setLeadError(null);
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    const next: Msg[] = [...messages, { role: "user", content: text }];
    if (wantsHumanContact(text)) {
      openLeadPanel("talk_to_human");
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
    const company = leadCompany.trim();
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
            "--- Recent chat ---",
            ...messages.slice(-14).map((m) => `${m.role}: ${m.content}`),
          ].join("\n")
        : "";
    const intentLabel =
      LEAD_INTENTS.find((x) => x.value === leadIntent)?.label ?? leadIntent;
    const intakeHeader = [
      "--- Intake ---",
      `Intent: ${intentLabel} (${leadIntent})`,
      company ? `Company: ${company}` : null,
      visitorNotes ? `Notes: ${visitorNotes}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    const notes = [intakeHeader, transcriptBlock].filter(Boolean).join("\n\n");

    setLeadSubmitting(true);
    try {
      await saveLead({
        email,
        name,
        company: company || undefined,
        notes,
        source: "chatbot",
        intent: leadIntent,
      });
      setLeadOpen(false);
      setLeadName("");
      setLeadEmail("");
      setLeadCompany("");
      setLeadNotes("");
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content:
            "Thanks — we saved your details. A teammate will follow up soon.",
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
                {m.role === "assistant" ? (
                  <div className="space-y-0">{renderAssistantContent(m.content)}</div>
                ) : (
                  m.content
                )}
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
              <div className="mb-2 flex flex-col gap-1">
                <button
                  type="button"
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "sm" }),
                    "h-8 w-full justify-center text-xs font-medium",
                  )}
                  onClick={() => openLeadPanel("qualified_intake")}
                >
                  Get a callback
                </button>
                <button
                  type="button"
                  className="w-full text-left text-[11px] font-medium text-primary hover:underline"
                  onClick={() => openLeadPanel("talk_to_human")}
                >
                  Talk to the team — name, email &amp; company
                </button>
              </div>
            ) : (
              <form onSubmit={submitLead} className="mb-2 space-y-1.5">
                <p className="text-[11px] leading-snug text-muted-foreground">
                  We save this to our leads list so the team can follow up.
                </p>
                {leadError ? (
                  <p className="text-[11px] text-destructive">{leadError}</p>
                ) : null}
                <label className="sr-only" htmlFor="chatbot-lead-intent">
                  Reason for contact
                </label>
                <select
                  id="chatbot-lead-intent"
                  value={leadIntent}
                  onChange={(e) =>
                    setLeadIntent(e.target.value as LeadIntent)
                  }
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
                  disabled={leadSubmitting}
                >
                  {LEAD_INTENTS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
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
                <input
                  value={leadCompany}
                  onChange={(e) => setLeadCompany(e.target.value)}
                  placeholder="Company (optional)"
                  autoComplete="organization"
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                />
                <textarea
                  value={leadNotes}
                  onChange={(e) => setLeadNotes(e.target.value)}
                  placeholder="Optional: anything else we should know?"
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
