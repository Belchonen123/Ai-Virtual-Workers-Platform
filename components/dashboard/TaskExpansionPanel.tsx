"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { Button } from "@/components/ui/button";
import { statusBadgeClassName } from "@/lib/status-badge";
import { cn } from "@/lib/utils";

import { CapturedStructuredSection } from "@/components/dashboard/CapturedDataDisplay";

/** Align with failure summaries written in `convex/taskStructuredExtract.ts`. */
function isRetryableStructuredExtractSummary(summary: string | undefined): boolean {
  const s = summary?.trim() ?? "";
  if (!s) return false;
  const lower = s.toLowerCase();
  return (
    s.startsWith("Could not parse") ||
    s.startsWith("Extraction request failed") ||
    lower.startsWith("skipped") ||
    lower.startsWith("structured extraction skipped")
  );
}

type TaskExpansionPanelProps = {
  taskId: Id<"tasks">;
  transcript: string | undefined;
  errorMessage: string | undefined;
};

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-72 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function TaskExpansionPanel({
  taskId,
  transcript,
  errorMessage,
}: TaskExpansionPanelProps) {
  const data = useQuery(api.tasks.expansionData, { taskId });
  const triggerExtract = useMutation(api.tasks.triggerStructuredExtraction);
  const [retryBusy, setRetryBusy] = useState(false);

  const capturedSorted =
    data?.captured
      .slice()
      .sort((a, b) => {
        const pri = (k: string) => (k === "task_structured_extract" ? 0 : 1);
        const d = pri(a.kind) - pri(b.kind);
        if (d !== 0) return d;
        return b.capturedAt - a.capturedAt;
      }) ?? [];

  return (
    <div className="space-y-5 border-t border-border/50 px-4 py-4 motion-safe:transition-opacity motion-safe:duration-200 md:px-5 md:py-4">
      <section className="space-y-2 motion-safe:transition-opacity motion-safe:duration-200">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Transcript
        </h3>
        {transcript ? (
          <div className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-border/60 bg-background px-3 py-2.5 text-[13px] leading-relaxed text-foreground">
            {transcript}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No transcript for this task.</p>
        )}
      </section>

      {errorMessage ? (
        <section className="space-y-2 motion-safe:transition-opacity motion-safe:duration-200">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-destructive">
            Task error
          </h3>
          <p className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {errorMessage}
          </p>
        </section>
      ) : null}

      <section className="space-y-2 motion-safe:transition-opacity motion-safe:duration-200">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Captured data
        </h3>
        {data === undefined ? (
          <div className="h-16 animate-pulse rounded-md bg-muted/40" />
        ) : capturedSorted.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/70 bg-muted/10 px-4 py-8 text-center text-sm text-muted-foreground transition-colors duration-200">
            No captured fields linked to this task.
          </div>
        ) : (
          <ul className="space-y-3">
            {capturedSorted.map((doc) => (
              <li
                key={doc._id}
                className="rounded-md border border-border/60 bg-background px-3 py-2.5 transition-[border-color,background-color] duration-200"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-foreground">{doc.kind}</span>
                  {doc.label ? (
                    <span className="text-xs text-muted-foreground">· {doc.label}</span>
                  ) : null}
                  <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                    {doc.kind === "task_structured_extract" &&
                    isRetryableStructuredExtractSummary(doc.extractionSummary) ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        disabled={retryBusy}
                        onClick={(e) => {
                          e.stopPropagation();
                          setRetryBusy(true);
                          void triggerExtract({ taskId })
                            .catch(() => {})
                            .finally(() => setRetryBusy(false));
                        }}
                      >
                        {retryBusy ? "Scheduling…" : "Retry extraction"}
                      </Button>
                    ) : null}
                    {doc.sourceUrl ? (
                      <a
                        href={doc.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate text-xs text-primary underline-offset-2 hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Source
                      </a>
                    ) : null}
                  </div>
                </div>
                <div className="mt-2 space-y-2">
                  <CapturedStructuredSection row={doc} />
                  <JsonBlock value={doc.payload} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2 motion-safe:transition-opacity motion-safe:duration-200">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Exceptions
        </h3>
        {data === undefined ? (
          <div className="h-16 animate-pulse rounded-md bg-muted/40" />
        ) : data.exceptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No exceptions for this task.</p>
        ) : (
          <ul className="space-y-3">
            {data.exceptions.map((ex) => (
              <li
                key={ex._id}
                className="rounded-md border border-border/60 bg-background px-3 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">{ex.title}</span>
                  <span
                    className={cn(
                      "rounded border px-1.5 py-px text-[10px] font-medium uppercase",
                      ex.severity === "critical" || ex.severity === "high"
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : ex.severity === "medium"
                          ? "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-300"
                          : "border-border bg-muted text-muted-foreground",
                    )}
                  >
                    {ex.severity}
                  </span>
                  <span className={statusBadgeClassName(ex.status)}>{ex.status}</span>
                  <span className="text-[11px] text-muted-foreground">{ex.category}</span>
                </div>
                {ex.detail ? (
                  <p className="mt-2 text-sm text-muted-foreground">{ex.detail}</p>
                ) : null}
                {ex.errorMessage ? (
                  <p className="mt-1 text-sm text-destructive">{ex.errorMessage}</p>
                ) : null}
                {ex.context ? (
                  <div className="mt-2">
                    <p className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">
                      Context
                    </p>
                    <JsonBlock value={ex.context} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
