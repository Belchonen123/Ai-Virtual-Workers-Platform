"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { buttonVariants } from "@/components/ui/button";
import { DashboardEmptyState } from "@/components/dashboard/dashboard-states";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

function phaseDisplayLabel(uiPhase: string): string {
  switch (uiPhase) {
    case "dialing":
      return "Dialing";
    case "connected":
      return "Connected";
    case "talking":
      return "Talking";
    case "completed":
      return "Completed";
    default:
      return uiPhase;
  }
}

function statusToneForPhase(uiPhase: string): string {
  if (uiPhase === "completed") return "completed";
  if (uiPhase === "dialing") return "queued";
  return "in_progress";
}

type LiveVoiceCallViewProps = {
  retellCallId: string;
};

export function LiveVoiceCallView({ retellCallId }: LiveVoiceCallViewProps) {
  const session = useQuery(api.liveVoiceCall.getByRetellCallId, {
    retellCallId,
  });
  const worker = useQuery(
    api.workers.get,
    session?.workerId ? { id: session.workerId } : "skip",
  );

  const sync = useAction(api.liveVoiceCallActions.syncRetellCallForLiveView);
  const hangUp = useAction(api.liveVoiceCallActions.hangUpRetellCall);

  const endRef = useRef<HTMLDivElement>(null);
  const [hangUpBusy, setHangUpBusy] = useState(false);

  useEffect(() => {
    if (session === undefined || session === null) {
      return;
    }
    if (session.uiPhase === "completed") {
      return;
    }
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
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [session?.transcript]);

  if (session === undefined) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 motion-safe:animate-pulse">
        <div className="h-8 w-40 rounded-md bg-muted" />
        <div className="h-48 rounded-xl border border-border/60 bg-muted/30" />
      </div>
    );
  }

  if (session === null) {
    return (
      <div className="mx-auto max-w-2xl">
        <DashboardEmptyState
          title="Call not found"
          description="This live session may have expired or the link is invalid. Start a new test call from a voice worker."
        />
        <Link
          href="/dashboard/workers"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "mt-4 inline-flex",
          )}
        >
          ← Workers
        </Link>
      </div>
    );
  }

  const done = session.uiPhase === "completed";

  async function onHangUp() {
    setHangUpBusy(true);
    try {
      await hangUp({ retellCallId });
    } finally {
      setHangUpBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={
            worker
              ? `/dashboard/workers/${worker._id}`
              : "/dashboard/workers"
          }
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← {worker?.name ?? "Workers"}
        </Link>
      </div>

      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border/60 pb-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Live call
          </h1>
          <p className="font-mono text-xs text-muted-foreground">
            {session.retellCallId}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={statusBadgeClassName(statusToneForPhase(session.uiPhase))}
          >
            {phaseDisplayLabel(session.uiPhase)}
          </span>
          <button
            type="button"
            disabled={done || hangUpBusy}
            className={cn(buttonVariants({ variant: "destructive", size: "sm" }))}
            onClick={() => void onHangUp()}
          >
            {hangUpBusy ? "Hanging up…" : "Hang up"}
          </button>
        </div>
      </header>

      <p className="text-xs text-muted-foreground">
        Status updates from Retell webhooks when{" "}
        <code className="rounded bg-muted px-1 py-px text-[11px]">
          RETELL_WEBHOOK_URL
        </code>{" "}
        is set; this page also polls every few seconds so local dev works without
        a tunnel.
      </p>

      <div
        className={cn(
          "rounded-xl border border-border/60 bg-muted/15 px-4 py-3",
          "min-h-[280px] max-h-[min(60vh,520px)] overflow-y-auto",
        )}
      >
        {session.transcript.trim() ? (
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-foreground">
            {session.transcript}
          </pre>
        ) : (
          <p className="text-sm text-muted-foreground">
            {done
              ? "No transcript text was returned for this call."
              : "Waiting for audio and transcription…"}
          </p>
        )}
        <div ref={endRef} />
      </div>

      {session.disconnectionReason ? (
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Reason: </span>
          {session.disconnectionReason}
        </p>
      ) : null}
    </div>
  );
}
