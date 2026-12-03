"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import ReactMarkdown from "react-markdown";
import {
  CalendarPlus,
  Check,
  Globe,
  ListChecks,
  Loader2,
  Mail,
  Mic,
  MicOff,
  Phone,
  SendHorizontal,
  UserPlus,
  X,
} from "lucide-react";

import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import type { Proposal, ProposalKind } from "@/lib/assistant-proposals";
import { cn } from "@/lib/utils";

type ProposalState = Proposal & {
  status: "waiting" | "running" | "done" | "failed" | "dismissed";
  message?: string;
  href?: string;
};

type Turn =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; proposals: ProposalState[] };

const ICON: Record<ProposalKind, typeof Phone> = {
  call: Phone,
  browser_task: Globe,
  email: Mail,
  appointment: CalendarPlus,
  follow_up: ListChecks,
  create_worker: UserPlus,
};

const CONFIRM_LABEL: Record<ProposalKind, string> = {
  call: "Place call",
  browser_task: "Start task",
  email: "Send email",
  appointment: "Book it",
  follow_up: "Add follow-up",
  create_worker: "Create worker",
};

const EXAMPLES = [
  "What needs my attention today?",
  "Look up three wholesale vacuum suppliers and their prices",
  "Add a follow-up to send John the quote tomorrow at 10",
  "Create a voice worker that confirms appointments",
];

/** The browser's built-in speech recognition, where it exists (Chrome, Edge, Safari). */
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function getRecognition(): Recognition | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

/**
 * One place to tell the workforce what to do, by typing or speaking.
 * It answers from your data and sets up actions; nothing runs until you confirm.
 */
export function CommandCenter() {
  const ask = useAction(api.aiQueryAction.runAskAi);
  const confirm = useAction(api.assistantActions.confirmProposal);
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const spokenBase = useRef("");
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const r = getRecognition();
    if (!r) return;
    r.lang = navigator.language || "en-US";
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      setInput(`${spokenBase.current}${spokenBase.current && text ? " " : ""}${text}`.trimStart());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recognition.current = r;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection has to run on the client after mount
    setCanListen(true);
    return () => r.stop();
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  const toggleMic = useCallback(() => {
    const r = recognition.current;
    if (!r) return;
    if (listening) {
      r.stop();
      return;
    }
    spokenBase.current = input.trim();
    try {
      r.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }, [input, listening]);

  const send = useCallback(
    async (raw: string) => {
      const message = raw.trim();
      if (!message || busy) return;
      recognition.current?.stop();
      setError(null);
      setInput("");
      const history = turns.map((t) => ({ role: t.role, content: t.content }));
      setTurns((prev) => [...prev, { role: "user", content: message }]);
      setBusy(true);
      try {
        const result = await ask({ message, history });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setTurns((prev) => [
          ...prev,
          {
            role: "assistant",
            content: result.answer,
            proposals: result.proposals.map((p) => ({ ...p, status: "waiting" as const })),
          },
        ]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
      } finally {
        setBusy(false);
      }
    },
    [ask, busy, turns],
  );

  const patchProposal = (turnIndex: number, index: number, patch: Partial<ProposalState>) =>
    setTurns((prev) =>
      prev.map((t, ti) =>
        ti === turnIndex && t.role === "assistant"
          ? { ...t, proposals: t.proposals.map((p, pi) => (pi === index ? { ...p, ...patch } : p)) }
          : t,
      ),
    );

  async function runProposal(turnIndex: number, index: number, p: ProposalState) {
    patchProposal(turnIndex, index, { status: "running" });
    try {
      const res = await confirm({ kind: p.kind, args: p.args });
      patchProposal(turnIndex, index, { status: res.ok ? "done" : "failed", message: res.message, href: res.href });
    } catch (e) {
      patchProposal(turnIndex, index, { status: "failed", message: e instanceof Error ? e.message : "It did not go through." });
    }
  }

  return (
    <section className="rounded-xl border border-border/60 bg-card p-4 md:p-5" aria-labelledby="command-h">
      <h2 id="command-h" className="text-base font-semibold tracking-tight text-foreground">
        Tell your workforce what to do
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        Ask about your calls and contacts, or hand off work: a call, a web lookup, an email, a booking. You confirm before anything runs.
      </p>

      {turns.length > 0 || busy ? (
        <div ref={scroller} className="mt-4 max-h-[min(460px,55vh)] space-y-3 overflow-y-auto pr-1" aria-live="polite">
          {turns.map((turn, ti) =>
            turn.role === "user" ? (
              <p key={ti} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-lg bg-primary/10 px-3 py-2 text-sm text-foreground">
                {turn.content}
              </p>
            ) : (
              <div key={ti} className="space-y-2">
                <div className="max-w-none text-sm leading-relaxed text-foreground [&_a]:underline [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-semibold [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
                  <ReactMarkdown>{turn.content}</ReactMarkdown>
                </div>
                {turn.proposals.map((p, pi) => {
                  const Icon = ICON[p.kind];
                  if (p.status === "dismissed") return null;
                  return (
                    <div
                      key={pi}
                      className={cn(
                        "rounded-lg border px-3 py-2.5",
                        p.status === "done"
                          ? "border-emerald-500/40 bg-emerald-500/5"
                          : p.status === "failed"
                            ? "border-destructive/40 bg-destructive/5"
                            : "border-border/70 bg-background",
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground">{p.title}</p>
                          {p.detail ? (
                            <p className="mt-0.5 max-h-32 overflow-y-auto whitespace-pre-wrap text-sm text-muted-foreground">{p.detail}</p>
                          ) : null}
                          {p.message ? (
                            <p className={cn("mt-1.5 text-sm", p.status === "failed" ? "text-destructive" : "text-foreground")}>
                              {p.message}{" "}
                              {p.href ? (
                                <Link href={p.href} className="font-medium underline underline-offset-2">
                                  Open
                                </Link>
                              ) : null}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      {p.status === "waiting" || p.status === "running" || p.status === "failed" ? (
                        <div className="mt-2.5 flex gap-2 pl-6">
                          <Button
                            type="button"
                            size="sm"
                            className="gap-1.5"
                            disabled={p.status === "running"}
                            onClick={() => void runProposal(ti, pi, p)}
                          >
                            {p.status === "running" ? (
                              <Loader2 className="size-3.5 animate-spin" aria-hidden />
                            ) : (
                              <Check className="size-3.5" aria-hidden />
                            )}
                            {p.status === "failed" ? "Try again" : CONFIRM_LABEL[p.kind]}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="gap-1.5"
                            disabled={p.status === "running"}
                            onClick={() => patchProposal(ti, pi, { status: "dismissed" })}
                          >
                            <X className="size-3.5" aria-hidden />
                            Dismiss
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ),
          )}
          {busy ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Working on it…
            </p>
          ) : null}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="rounded-full border border-border/70 px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
              onClick={() => void send(ex)}
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}

      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">What should your workforce do?</span>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={2}
            placeholder={listening ? "Listening…" : "Call John about the quote, then book him for Tuesday at 2"}
            className="w-full resize-none rounded-lg border border-border/70 bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        </label>
        {canListen ? (
          <Button
            type="button"
            variant={listening ? "default" : "outline"}
            size="icon"
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Speak instead of typing"}
            title={listening ? "Stop listening" : "Speak instead of typing"}
            onClick={toggleMic}
          >
            {listening ? <MicOff className="size-4" aria-hidden /> : <Mic className="size-4" aria-hidden />}
          </Button>
        ) : null}
        <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Send">
          <SendHorizontal className="size-4" aria-hidden />
        </Button>
      </form>
    </section>
  );
}
