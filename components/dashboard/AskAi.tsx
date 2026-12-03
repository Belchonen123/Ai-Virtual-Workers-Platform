"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useAction } from "convex/react";
import ReactMarkdown from "react-markdown";
import { Loader2, MessageCircleQuestion, Sparkles } from "lucide-react";

import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { dashSurface } from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

type LinkItem = { label: string; href: string };

function collectLinksFromTrace(
  trace: { output: unknown }[] | undefined,
): LinkItem[] {
  if (!trace?.length) return [];
  const seen = new Set<string>();
  const out: LinkItem[] = [];
  for (const step of trace) {
    const o = step.output;
    if (!o || typeof o !== "object") continue;
    const links = (o as { links?: unknown }).links;
    if (!Array.isArray(links)) continue;
    for (const L of links) {
      if (!L || typeof L !== "object") continue;
      const label = (L as { label?: unknown }).label;
      const href = (L as { href?: unknown }).href;
      if (typeof label !== "string" || typeof href !== "string") continue;
      const key = `${href}\t${label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label, href });
    }
  }
  return out.slice(0, 12);
}

type ChatTurn = {
  role: "user" | "assistant";
  content: string;
  toolTrace?: { name: string; input: unknown; output: unknown }[];
};

export function AskAi({
  workspaceSlug = "default",
  className,
}: {
  workspaceSlug?: string;
  className?: string;
}) {
  const runAsk = useAction(api.aiQueryAction.runAskAi);
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const lastLinks = useMemo(
    () =>
      collectLinksFromTrace(
        turns.filter((t) => t.role === "assistant").at(-1)?.toolTrace,
      ),
    [turns],
  );

  const submit = useCallback(async () => {
    const q = input.trim();
    if (!q || loading) return;
    setErr(null);
    setInput("");
    setTurns((t) => [...t, { role: "user", content: q }]);
    setLoading(true);
    try {
      const res = await runAsk({
        message: q,
        workspaceSlug: workspaceSlug.trim().toLowerCase() || "default",
      });
      if (!res.ok) {
        setErr(res.error);
        setTurns((t) => [
          ...t,
          { role: "assistant", content: `**Error:** ${res.error}` },
        ]);
        return;
      }
      setTurns((t) => [
        ...t,
        {
          role: "assistant",
          content: res.answer,
          toolTrace: res.toolTrace,
        },
      ]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setErr(msg);
      setTurns((t) => [
        ...t,
        { role: "assistant", content: `**Error:** ${msg}` },
      ]);
    } finally {
      setLoading(false);
    }
  }, [input, loading, runAsk, workspaceSlug]);

  return (
    <section
      className={cn(
        "rounded-xl border border-border/60 bg-card p-4 shadow-xs",
        dashSurface,
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" aria-hidden />
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-foreground">
              Ask your data
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Natural-language questions grounded in your CRM (Claude + tools).{" "}
              <MessageCircleQuestion
                className="inline size-3.5 align-text-bottom opacity-70"
                aria-hidden
              />
            </p>
          </div>
        </div>
      </div>

      <div className="mt-3 max-h-[min(420px,55vh)] space-y-3 overflow-y-auto pr-1">
        {turns.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Try:{" "}
            <button
              type="button"
              className="font-medium text-primary underline-offset-2 hover:underline"
              onClick={() => {
                setInput("How many calls last week ended booked?");
              }}
            >
              How many calls last week ended booked?
            </button>
            {" · "}
            <button
              type="button"
              className="font-medium text-primary underline-offset-2 hover:underline"
              onClick={() => {
                setInput("Which workflow has the highest completion rate?");
              }}
            >
              Workflow completion rates
            </button>
          </p>
        ) : null}
        {turns.map((turn, i) => (
          <div
            key={i}
            className={cn(
              "rounded-lg border border-border/50 px-3 py-2 text-sm",
              turn.role === "user"
                ? "border-primary/20 bg-primary/[0.06]"
                : "bg-muted/25",
            )}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {turn.role === "user" ? "You" : "Assistant"}
            </p>
            {turn.role === "assistant" ? (
              <div className="mt-1 max-w-none text-sm leading-relaxed text-foreground [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-semibold">
                <ReactMarkdown>{turn.content}</ReactMarkdown>
              </div>
            ) : (
              <p className="mt-1 whitespace-pre-wrap text-foreground">
                {turn.content}
              </p>
            )}
            {turn.toolTrace && turn.toolTrace.length > 0 ? (
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  {turn.toolTrace.length} tool call
                  {turn.toolTrace.length === 1 ? "" : "s"}
                </summary>
                <ul className="mt-1 space-y-2 border-t border-border/40 pt-2 font-mono text-[11px] text-muted-foreground">
                  {turn.toolTrace.map((step, j) => (
                    <li key={j}>
                      <span className="font-semibold text-foreground">
                        {step.name}
                      </span>
                      <pre className="mt-0.5 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/40 p-2">
                        {JSON.stringify(step.output, null, 2).slice(0, 4000)}
                        {JSON.stringify(step.output).length > 4000 ? "…" : ""}
                      </pre>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ))}
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Thinking…
          </div>
        ) : null}
      </div>

      {lastLinks.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-border/40 pt-3">
          <span className="w-full text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Quick links
          </span>
          {lastLinks.map((l) => (
            <Link
              key={l.href + l.label}
              href={l.href}
              className={cn(
                "rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-medium",
                "text-primary underline-offset-2 hover:underline",
              )}
            >
              {l.label}
            </Link>
          ))}
        </div>
      ) : null}

      {err ? <p className="mt-2 text-sm text-destructive">{err}</p> : null}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 space-y-1">
          <span className="sr-only">Question</span>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={2}
            placeholder='e.g. "Show hot leads from last week"…'
            className={cn(
              "w-full resize-y rounded-md border border-border/60 bg-background px-3 py-2 text-sm",
              "text-foreground placeholder:text-muted-foreground outline-none",
              "focus-visible:ring-2 focus-visible:ring-ring/40",
            )}
          />
        </label>
        <Button
          type="button"
          size="sm"
          className="shrink-0"
          disabled={loading || !input.trim()}
          onClick={() => void submit()}
        >
          Ask
        </Button>
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground">
        ⌘/Ctrl+Enter to send. Uses your default workspace unless you add multi-tenant slug later.
      </p>
    </section>
  );
}
