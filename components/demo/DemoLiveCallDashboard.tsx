"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { Mic, PhoneIncoming, Radio } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";

import { CapturedStructuredSection } from "@/components/dashboard/CapturedDataDisplay";
import { DemoCrmJourneyStrip } from "@/components/demo/DemoCrmJourneyStrip";
import { buttonVariants } from "@/components/ui/button";
import { toE164 } from "@/lib/phone";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

/** Flatten capture payload for a CRM-style preview (shallow + one nested level). */
function crmPreviewRows(
  payload: unknown,
  maxRows = 14,
): { field: string; value: string }[] {
  if (payload === null || payload === undefined) {
    return [];
  }
  if (typeof payload !== "object" || Array.isArray(payload)) {
    return [{ field: "value", value: JSON.stringify(payload) }];
  }
  const rows: { field: string; value: string }[] = [];
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (rows.length >= maxRows) break;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
        if (rows.length >= maxRows) break;
        rows.push({
          field: `${k}.${k2}`,
          value:
            v2 !== null && typeof v2 === "object"
              ? JSON.stringify(v2)
              : String(v2 ?? ""),
        });
      }
    } else {
      rows.push({
        field: k,
        value:
          v !== null && typeof v === "object"
            ? JSON.stringify(v)
            : String(v ?? ""),
      });
    }
  }
  return rows;
}

/** Prefer Claude `structuredFields` when present so CRM preview matches extraction. */
function captureCrmPreviewRows(
  row: Doc<"capturedData">,
  maxRows = 14,
): { field: string; value: string }[] {
  const sf = row.structuredFields;
  if (sf && Object.keys(sf).length > 0) {
    return Object.entries(sf)
      .slice(0, maxRows)
      .map(([field, value]) => ({ field, value }));
  }
  return crmPreviewRows(row.payload, maxRows);
}

type DemoLiveCallDashboardProps = {
  retellCallId: string;
  taskId: Id<"tasks">;
  workerLabel: string;
  visitorPhone: string;
  onRunAnother: () => void;
};

function phaseDisplayLabel(uiPhase: string): string {
  switch (uiPhase) {
    case "dialing":
      return "Dialing your number";
    case "connected":
      return "Connected";
    case "talking":
      return "Live conversation";
    case "completed":
      return "Call ended";
    default:
      return uiPhase;
  }
}

function statusToneForPhase(uiPhase: string): string {
  if (uiPhase === "completed") return "completed";
  if (uiPhase === "dialing") return "queued";
  return "in_progress";
}

export function DemoLiveCallDashboard({
  retellCallId,
  taskId,
  workerLabel,
  visitorPhone,
  onRunAnother,
}: DemoLiveCallDashboardProps) {
  const session = useQuery(api.liveVoiceCall.getByRetellCallId, {
    retellCallId,
  });
  const expansion = useQuery(api.tasks.expansionData, { taskId });
  const task = useQuery(api.tasks.get, { id: taskId });
  const contacts = useQuery(api.contacts.listForTable, { includeDemo: true });

  const sync = useAction(api.liveVoiceCallActions.syncRetellCallForLiveView);
  const hangUp = useAction(api.liveVoiceCallActions.hangUpRetellCall);

  const endTranscriptRef = useRef<HTMLDivElement>(null);
  const [hangUpBusy, setHangUpBusy] = useState(false);

  useEffect(() => {
    if (session === undefined || session === null) return;
    if (session.uiPhase === "completed") return;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      sync({ retellCallId }).catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [session, retellCallId, sync]);

  useEffect(() => {
    endTranscriptRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [session?.transcript]);

  const captures = useMemo(() => {
    const rows = expansion?.captured ?? [];
    return [...rows].sort((a, b) => b.capturedAt - a.capturedAt);
  }, [expansion?.captured]);

  const latestCaptureId = captures[0]?._id;
  const done = session?.uiPhase === "completed";

  const crmContact = useMemo(() => {
    if (!done || !visitorPhone.trim() || !contacts?.length) {
      return null;
    }
    const visitorNorm = toE164(visitorPhone);
    const rawCompact = visitorPhone.trim().replace(/\s+/g, "");
    return (
      contacts.find((c) => {
        if (visitorNorm !== null) {
          if (c.phoneE164 === visitorNorm) return true;
          if (toE164(c.phone ?? "") === visitorNorm) return true;
        }
        return (c.phone?.replace(/\s+/g, "") ?? "") === rawCompact;
      }) ?? null
    );
  }, [contacts, done, visitorPhone]);

  async function onHangUp() {
    setHangUpBusy(true);
    try {
      await hangUp({ retellCallId });
    } finally {
      setHangUpBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <DemoCrmJourneyStrip />

      {done ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.07] px-4 py-4 text-sm dark:bg-emerald-500/[0.09]"
        >
          <p className="font-medium text-foreground">
            Call finished — your CRM is updated
          </p>
          <p className="mt-1 text-muted-foreground leading-relaxed">
            Actualizer creates or updates the contact for{" "}
            <span className="font-mono text-foreground">{visitorPhone}</span>{" "}
            when the call completes, links the call log, and attaches transcript /
            extraction rows. Refresh{" "}
            <Link
              className="font-medium text-primary underline-offset-4 hover:underline"
              href="/crm"
            >
              CRM
            </Link>{" "}
            if you don&apos;t see them immediately—structured extract may take a
            few seconds.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              className={cn(buttonVariants({ size: "sm" }))}
              href="/crm"
            >
              Open CRM
            </Link>
            {crmContact ? (
              <Link
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                )}
                href={`/dashboard/contacts/${crmContact._id}`}
              >
                Open contact record
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-b from-card to-muted/20 shadow-lg">
        <div className="border-b border-border/50 bg-muted/30 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              {done ? (
                <span className="relative flex size-3 shrink-0 rounded-full bg-muted-foreground/50" />
              ) : (
                <span className="relative flex size-3 shrink-0">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/40 opacity-75" />
                  <span className="relative inline-flex size-3 rounded-full bg-primary" />
                </span>
              )}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">
                  Live demo dashboard
                </p>
                <h2 className="mt-0.5 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {workerLabel}
                </h2>
              </div>
              {session ? (
                <span
                  className={cn(
                    "shrink-0",
                    statusBadgeClassName(statusToneForPhase(session.uiPhase)),
                  )}
                >
                  {phaseDisplayLabel(session.uiPhase)}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {session ? (
                <span className="rounded-md border border-border/60 bg-background/80 px-2.5 py-1 text-[11px] text-muted-foreground">
                  Retell:{" "}
                  <span className="font-medium text-foreground">
                    {session.retellCallStatus}
                  </span>
                </span>
              ) : null}
              {task ? (
                <span className="rounded-md border border-border/60 bg-background/80 px-2.5 py-1 text-[11px] text-muted-foreground">
                  Task:{" "}
                  <span className="font-medium capitalize text-foreground">
                    {task.status}
                  </span>
                </span>
              ) : null}
              <button
                type="button"
                disabled={done || hangUpBusy}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                onClick={() => void onHangUp()}
              >
                {hangUpBusy ? "Hanging up…" : "Hang up"}
              </button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-background/60 px-4 py-3">
              <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <PhoneIncoming className="size-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Your line
                </p>
                <p className="font-mono text-sm font-medium text-foreground">
                  {visitorPhone || "—"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {session?.uiPhase === "dialing"
                    ? "Ringing you now—answer to hear the virtual worker."
                    : session?.uiPhase === "completed"
                      ? "Session finished. You can start another demo below."
                      : "Audio flows through Retell; transcript updates below."}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-background/60 px-4 py-3">
              <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Radio className="size-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Session
                </p>
                <p className="truncate font-mono text-xs text-foreground">
                  {retellCallId}
                </p>
                {session?.disconnectionReason ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {session.disconnectionReason}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Status syncs via webhook or short polling for local dev.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-0 lg:grid-cols-12 lg:divide-x lg:divide-border/50">
          <div className="lg:col-span-7">
            <div className="flex flex-col gap-0.5 border-b border-border/40 px-4 py-3 sm:px-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mic className="size-4 text-primary" strokeWidth={1.75} />
                  <h3 className="text-sm font-semibold text-foreground">
                    How you talk to it
                  </h3>
                </div>
                {session === undefined ? (
                  <span className="text-xs text-muted-foreground">Loading…</span>
                ) : null}
              </div>
              <p className="pl-6 text-xs text-muted-foreground leading-relaxed">
                Everything the agent hears shows up here. That same conversation
                drives the CRM-ready fields on the right.
              </p>
            </div>
            <div
              className={cn(
                "max-h-[min(52vh,560px)] overflow-y-auto px-4 py-4 sm:px-6 sm:py-5",
                "bg-gradient-to-b from-background/30 to-muted/10",
              )}
            >
              {session === undefined ? (
                <div className="space-y-3 motion-safe:animate-pulse">
                  <div className="h-4 w-full max-w-md rounded bg-muted" />
                  <div className="h-4 w-full max-w-sm rounded bg-muted" />
                  <div className="h-4 w-full max-w-lg rounded bg-muted" />
                </div>
              ) : session === null ? (
                <p className="text-sm text-muted-foreground">
                  Call session is not available yet. It should appear within a few
                  seconds.
                </p>
              ) : session.transcript.trim() ? (
                <pre className="whitespace-pre-wrap font-sans text-[15px] leading-relaxed text-foreground">
                  {session.transcript}
                </pre>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {done
                    ? "No transcript text was returned for this call."
                    : "Waiting for speech—transcript lines appear here word by word."}
                </p>
              )}
              <div ref={endTranscriptRef} />
            </div>
          </div>

          <div className="border-t border-border/50 lg:col-span-5 lg:border-t-0">
            <div className="flex flex-col gap-0.5 border-b border-border/40 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-2">
                <span className="relative flex size-2">
                  {!done && expansion !== undefined ? (
                    <>
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/35" />
                      <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                    </>
                  ) : (
                    <span className="relative inline-flex size-2 rounded-full bg-muted-foreground/40" />
                  )}
                </span>
                <h3 className="text-sm font-semibold text-foreground">
                  What appears in your CRM
                </h3>
              </div>
              <p className="pl-4 text-xs text-muted-foreground leading-relaxed">
                During the call you may see live tool rows; when the call ends we
                finalize and link everything to your contact in CRM. Each block is
                stored in Convex and matches what you&apos;d map to leads or custom
                objects—or POST to your API.
              </p>
            </div>
            <div className="max-h-[min(52vh,560px)] overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
              {expansion === undefined ? (
                <p className="text-sm text-muted-foreground">Loading captures…</p>
              ) : captures.length === 0 ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-dashed border-primary/25 bg-primary/[0.04] px-4 py-6 text-center">
                    <p className="text-sm font-medium text-foreground">
                      Waiting for structured extractions
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                      When the agent (or post-call extraction) writes fields, they
                      show up here in real time—the same payloads your CRM
                      integration consumes via webhook or scheduled sync.
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card px-4 py-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Example CRM row shape
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                      Your mapper might tie{" "}
                      <code className="rounded bg-muted px-1 text-[10px]">
                        kind
                      </code>{" "}
                      +{" "}
                      <code className="rounded bg-muted px-1 text-[10px]">
                        payload
                      </code>{" "}
                      to Lead fields—e.g. name, phone, follow-up date, survey
                      score.
                    </p>
                    <dl className="mt-3 grid gap-1.5 text-xs">
                      {[
                        ["payload.full_name", "Contact Name"],
                        ["payload.phone_e164", "Mobile"],
                        ["payload.callback_window", "Preferred time"],
                        ["payload.notes", "Description"],
                      ].map(([src, crm]) => (
                        <div
                          key={src}
                          className="flex justify-between gap-2 border-b border-border/30 pb-1.5 last:border-0"
                        >
                          <dt className="font-mono text-[10px] text-muted-foreground">
                            {src}
                          </dt>
                          <dd className="shrink-0 text-foreground">{crm}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
              ) : (
                <ul className="space-y-4">
                  {captures.map((c) => {
                    const crmRows = captureCrmPreviewRows(c);
                    return (
                    <li
                      key={c._id}
                      className={cn(
                        "rounded-xl border bg-card p-4 shadow-xs transition-[box-shadow,border-color] duration-300",
                        c._id === latestCaptureId && !done
                          ? "border-primary/35 ring-1 ring-primary/15"
                          : "border-border/60",
                      )}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {c.kind}
                        </p>
                        <time
                          className="tabular-nums text-[10px] text-muted-foreground"
                          dateTime={new Date(c.capturedAt).toISOString()}
                        >
                          {new Date(c.capturedAt).toLocaleTimeString(undefined, {
                            hour: "numeric",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </time>
                      </div>
                      {c.label ? (
                        <p className="mt-1 text-sm font-medium text-foreground">
                          {c.label}
                        </p>
                      ) : null}
                      <div className="mt-2 space-y-2">
                        <CapturedStructuredSection row={c} />
                        {crmRows.length > 0 ? (
                          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-200/90">
                              CRM-style preview
                            </p>
                            <table className="mt-2 w-full text-left text-[11px]">
                              <tbody>
                                {crmRows.map((row) => (
                                  <tr
                                    key={row.field}
                                    className="border-t border-border/40 first:border-0"
                                  >
                                    <th className="max-w-[45%] py-1 pr-2 font-mono font-normal text-muted-foreground">
                                      {row.field}
                                    </th>
                                    <td className="py-1 text-foreground break-all">
                                      {row.value}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : null}
                        <pre className="max-h-36 overflow-auto rounded-lg border border-border/40 bg-muted/20 p-2 text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
                          {JSON.stringify(c.payload, null, 2)}
                        </pre>
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Same stack as the product dashboard: transcript + captured rows are
          what you wire to CRM, data warehouse, or ticketing.
        </p>
        <button
          type="button"
          className={cn(buttonVariants({ variant: "outline" }))}
          onClick={onRunAnother}
        >
          Run another demo
        </button>
      </div>
    </div>
  );
}
