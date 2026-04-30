"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";

const notesFieldClass = cn(
  "w-full min-h-[120px] resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow]",
  "placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

type ExceptionDetailPageProps = {
  exceptionId: string;
};

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-72 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function severityBadgeClass(severity: string): string {
  const s = severity.toLowerCase();
  if (s === "critical" || s === "high") {
    return "border-destructive/30 bg-destructive/10 text-destructive";
  }
  if (s === "medium") {
    return "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-300";
  }
  return "border-border bg-muted text-muted-foreground";
}

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function ExceptionDetailPage({ exceptionId }: ExceptionDetailPageProps) {
  const data = useQuery(
    api.exceptions.detail,
    exceptionId ? { exceptionId: exceptionId as Id<"exceptions"> } : "skip",
  );

  const saveNotes = useMutation(api.exceptions.saveResolutionNotes);
  const resolveExc = useMutation(api.exceptions.resolve);

  const [notesDraft, setNotesDraft] = useState("");
  const [notesSaved, setNotesSaved] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [resolveBusy, setResolveBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setNotesDraft(data.exception.resolutionNotes ?? "");
  }, [data?.exception._id]);

  async function handleSaveNotes() {
    if (!data) return;
    setNotesSaving(true);
    setNotesSaved(false);
    try {
      await saveNotes({
        exceptionId: data.exception._id,
        notes: notesDraft,
      });
      setNotesSaved(true);
      window.setTimeout(() => setNotesSaved(false), 2000);
    } finally {
      setNotesSaving(false);
    }
  }

  async function handleResolve() {
    if (!data) return;
    const st = data.exception.status.toLowerCase().trim();
    if (st === "resolved" || st === "dismissed") return;
    setResolveBusy(true);
    try {
      await resolveExc({
        exceptionId: data.exception._id,
        resolutionNotes: notesDraft,
      });
    } finally {
      setResolveBusy(false);
    }
  }

  if (data === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (data === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/dashboard/exceptions"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Exceptions
        </Link>
        <DashboardEmptyState
          title="Exception not found"
          description="This record may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const { exception, task } = data;
  const st = exception.status.toLowerCase().trim();
  const isClosed = st === "resolved" || st === "dismissed";

  return (
    <div className="mx-auto max-w-3xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <div className="flex flex-wrap items-center gap-2.5">
        <Link
          href="/dashboard/exceptions"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Exceptions
        </Link>
        {!isClosed ? (
          <button
            type="button"
            disabled={resolveBusy}
            onClick={handleResolve}
            className={cn(
              buttonVariants({ size: "sm" }),
              "min-w-[7.5rem] transition-opacity duration-200",
            )}
          >
            {resolveBusy ? "Working…" : "Mark resolved"}
          </button>
        ) : null}
      </div>

      <header className="space-y-2 border-b border-border/60 pb-4">
        <div className="flex flex-wrap items-start gap-3">
          <h1 className="flex-1 text-xl font-semibold tracking-tight text-foreground md:text-2xl">
            {exception.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide",
                severityBadgeClass(exception.severity),
              )}
            >
              {exception.severity}
            </span>
            <span className={statusBadgeClassName(exception.status)}>
              {exception.status}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="capitalize">
            Issue type · {exception.category.replace(/_/g, " ")}
          </span>
          <span className="tabular-nums">Logged · {formatWhen(exception.createdAt)}</span>
          {exception.workerId ? (
            <span>
              Worker ·{" "}
              <Link
                href={`/dashboard/workers/${exception.workerId}`}
                className="font-medium text-primary underline-offset-2 hover:underline"
              >
                {exception.workerName}
              </Link>
            </span>
          ) : (
            <span>Worker · {exception.workerName}</span>
          )}
        </div>
      </header>

      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Task transcript
        </h2>
        {task?.transcript ? (
          <div className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-background px-3 py-2.5 text-[13px] leading-relaxed text-foreground">
            {task.transcript}
          </div>
        ) : (
          <DashboardEmptyState
            className="border-none bg-transparent py-4"
            title="No transcript"
            description={
              task
                ? task.taskType === "voice"
                  ? "No transcript was stored for this voice task."
                  : "Transcripts apply to voice tasks; this run was browser automation."
                : "No task is linked to this exception, so there is no transcript."
            }
          />
        )}
      </section>

      <section
        className={cn(
          "space-y-2.5 rounded-lg border border-border/60 bg-muted/15 p-3.5",
          dashSurface,
        )}
      >
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          What went wrong
        </h2>
        {exception.detail ? (
          <p className="text-sm leading-relaxed text-foreground">{exception.detail}</p>
        ) : null}
        {exception.errorMessage ? (
          <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {exception.errorMessage}
          </p>
        ) : null}
        {!exception.detail && !exception.errorMessage ? (
          <p className="text-sm leading-snug text-muted-foreground">
            No extra detail beyond the title and category.
          </p>
        ) : null}
        {exception.context ? (
          <div className="space-y-1">
            <p className="text-[10px] font-medium uppercase text-muted-foreground">
              Context
            </p>
            <JsonBlock value={exception.context} />
          </div>
        ) : null}
      </section>

      <section className="space-y-2">
        <label
          htmlFor="resolution-notes"
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Resolution notes
        </label>
        <p className="text-xs text-muted-foreground">
          Describe what you did or decided. Save with{" "}
          <span className="font-medium text-foreground">Save notes</span>. Use{" "}
          <span className="font-medium text-foreground">Mark resolved</span> when
          the item is closed (your current note text is saved with it).
        </p>
        <textarea
          id="resolution-notes"
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          placeholder="e.g. Called customer back, corrected the record in CRM, retried task…"
          rows={5}
          className={notesFieldClass}
          disabled={notesSaving}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={notesSaving}
            onClick={handleSaveNotes}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            {notesSaving ? "Saving…" : "Save notes"}
          </button>
          {notesSaved ? (
            <span className="text-xs text-muted-foreground transition-opacity duration-200">
              Saved.
            </span>
          ) : null}
        </div>
      </section>

      {exception.resolvedAt ? (
        <p className="text-xs text-muted-foreground">
          Resolved {formatWhen(exception.resolvedAt)}
          {exception.resolvedBy ? ` · ${exception.resolvedBy}` : null}
        </p>
      ) : null}
    </div>
  );
}
