"use client";

import type { Doc } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";

type LiveSession = Doc<"browserLiveSessions">;
type Task = Doc<"tasks">;

type CapturedRow = Doc<"capturedData">;

function payloadPreview(payload: unknown): string {
  if (payload === null || payload === undefined) return "—";
  try {
    const s = JSON.stringify(payload, null, 0);
    return s.length > 280 ? `${s.slice(0, 277)}…` : s;
  } catch {
    return String(payload);
  }
}

export function BrowserRunCrmPreview({
  captured,
  session,
  task,
  running,
  loading,
}: {
  captured: CapturedRow[] | undefined;
  session: LiveSession;
  task: Task;
  running: boolean;
  loading: boolean;
}) {
  const liveRows: { key: string; field: string; value: string }[] = [
    {
      key: "step",
      field: "Automation step",
      value:
        session.stepNumber != null ? `Step ${session.stepNumber}` : "Starting…",
    },
    {
      key: "page",
      field: "Page",
      value:
        session.currentTitle?.trim() ||
        (running ? "Loading…" : "—"),
    },
    {
      key: "action",
      field: "Last action",
      value:
        session.actionLine?.trim() ||
        (running ? "In progress…" : "—"),
    },
    {
      key: "url",
      field: "URL",
      value:
        session.currentUrl?.trim() ||
        (running ? "…" : "—"),
    },
  ];

  const capturedSorted =
    captured?.slice().sort((a, b) => a.capturedAt - b.capturedAt) ?? [];

  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-sm">
      <div className="flex items-center justify-between border-b border-border/60 bg-muted/30 px-4 py-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          CRM preview — this run
        </p>
        {running ? (
          <span className="text-[10px] font-medium uppercase tracking-wide text-primary">
            Syncing…
          </span>
        ) : task.status === "completed" ? (
          <span className="text-[10px] font-medium uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
            Run complete
          </span>
        ) : null}
      </div>
      <div className="max-h-[min(52vh,420px)] overflow-auto">
        {loading ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">Loading captures…</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border/50 bg-muted/20 text-[10px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 font-medium">Field</th>
                <th className="px-4 py-2 font-medium">Value</th>
              </tr>
            </thead>
            <tbody>
              {liveRows.map((r) => (
                <tr key={r.key} className="border-b border-border/40">
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                    {r.field}
                  </td>
                  <td className="max-w-[min(52vw,320px)] break-words px-4 py-2.5 font-medium text-foreground">
                    {r.value}
                  </td>
                </tr>
              ))}
              {capturedSorted.map((row) => (
                <tr
                  key={row._id}
                  className="border-b border-border/40 bg-primary/[0.03]"
                >
                  <td className="px-4 py-2.5 align-top">
                    <span className="font-medium text-foreground">
                      {row.label?.trim() || row.kind}
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] text-muted-foreground">
                      {row.kind}
                    </span>
                  </td>
                  <td className="max-w-[min(52vw,360px)] break-words px-4 py-2.5 align-top text-xs leading-relaxed text-foreground">
                    {payloadPreview(row.payload)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="border-t border-border/50 px-4 py-2 text-[10px] leading-relaxed text-muted-foreground">
        Rows mirror <code className="rounded bg-muted px-1">capturedData</code>{" "}
        for this task—the same payloads you&apos;d POST to Salesforce, HubSpot, or
        your warehouse.
      </p>
    </div>
  );
}

/** Faux browser chrome with a CSS-animated cursor (no screenshot APIs). */
export function BrowserChromeWithAnimatedCursor({
  session,
  running,
}: {
  session: LiveSession;
  running: boolean;
}) {
  const url =
    session.currentUrl?.trim() ||
    "https://portal.example-clinic.health/schedule";
  const shortUrl = url.length > 42 ? `${url.slice(0, 40)}…` : url;

  return (
    <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/20 shadow-sm">
      <p className="border-b border-border/50 bg-muted/35 px-3 py-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        Automation viewport (demo motion)
      </p>
      <div className="relative flex aspect-video w-full flex-col overflow-hidden bg-gradient-to-b from-muted/50 to-muted/80">
        <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-border/40 bg-background/90 px-2">
          <span className="size-2 rounded-full bg-red-400/90" aria-hidden />
          <span className="size-2 rounded-full bg-amber-400/90" aria-hidden />
          <span className="size-2 rounded-full bg-emerald-400/90" aria-hidden />
          <div className="ml-2 min-w-0 flex-1 truncate rounded-md border border-border/50 bg-muted/40 px-2 py-1 font-mono text-[10px] text-foreground/90">
            {shortUrl}
          </div>
        </div>
        <div className="relative min-h-0 flex-1 p-3 sm:p-4">
          <div className="mx-auto flex h-full min-h-[140px] max-w-[92%] flex-col rounded-lg border border-border/50 bg-card/95 p-3 shadow-sm">
            <div className="h-2 w-2/5 rounded bg-muted" />
            <div className="mt-3 grid gap-2">
              <div
                className={cn(
                  "h-9 rounded-md border border-dashed bg-background/60",
                  running && "border-primary/35 ring-1 ring-primary/15",
                )}
              />
              <div className="h-9 rounded-md border bg-background/80" />
            </div>
            <div className="mt-4 flex items-center gap-2">
              <span
                className={cn(
                  "inline-flex h-8 items-center rounded-md bg-primary px-3 text-[11px] font-medium text-primary-foreground shadow-sm",
                  running && "ring-2 ring-primary/30",
                )}
              >
                Confirm booking
              </span>
              <span className="text-[10px] text-muted-foreground">
                {running ? "Pointer follows scripted path" : "Idle"}
              </span>
            </div>
          </div>

          <div
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-b-xl"
            aria-hidden
          >
            <div
              className={cn(
                "absolute left-0 top-0 h-7 w-7",
                running ? "browser-demo-cursor-motion" : "",
              )}
              style={
                running
                  ? undefined
                  : { transform: "translate(calc(42% - 0px), calc(58% - 0px))" }
              }
            >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              className="overflow-visible text-foreground drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)]"
              fill="none"
              aria-hidden
            >
              <path
                d="M5.5 3.5L19.5 14.25H11.25L8.25 21.5L5.5 3.5Z"
                fill="currentColor"
                stroke="var(--background)"
                strokeWidth="1.15"
                strokeLinejoin="round"
              />
            </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
