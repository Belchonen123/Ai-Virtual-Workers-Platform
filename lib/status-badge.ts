import { cn } from "@/lib/utils";

export type StatusTone =
  | "completed"
  | "in_progress"
  | "failed"
  | "queued"
  | "neutral";

/** Map free-form status strings to a display tone. */
export function resolveStatusTone(status: string): StatusTone {
  const s = status.toLowerCase().trim();

  if (
    /\b(fail|failed|failure|error|errored)\b/.test(s) ||
    s === "error"
  ) {
    return "failed";
  }

  if (
    /\b(completed?|succeeded|success|done)\b/.test(s) ||
    s === "ok"
  ) {
    return "completed";
  }

  if (
    /\b(queued|queue|pending|scheduled|waiting|idle|draft)\b/.test(s) ||
    s === "paused" ||
    s === "pause" ||
    s === "stopped" ||
    s === "cancelled" ||
    s === "canceled"
  ) {
    return "queued";
  }

  if (
    /\b(running|in_progress|active|busy|processing|live)\b/.test(s) ||
    s.includes("in progress") ||
    /\bprogress\b/.test(s)
  ) {
    return "in_progress";
  }

  return "neutral";
}

/** True when status should show as actively running (e.g. Live indicator on tasks). */
export function isInProgressStatus(status: string): boolean {
  return resolveStatusTone(status) === "in_progress";
}

/** Background / border / text only (no layout). */
export function statusBadgeSurfaceClass(tone: StatusTone): string {
  switch (tone) {
    case "completed":
      return "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400";
    case "in_progress":
      return "border-amber-500/40 bg-amber-500/12 text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300";
    case "failed":
      return "border-destructive/35 bg-destructive/12 text-destructive";
    case "queued":
      return "border-border bg-muted text-muted-foreground";
    case "neutral":
    default:
      return "border-border bg-muted/80 text-foreground";
  }
}

export function statusBadgeSurfaceClassFromStatus(status: string): string {
  return statusBadgeSurfaceClass(resolveStatusTone(status));
}

/**
 * Standard status pill (uppercase label). Use everywhere task/worker status is shown.
 */
export function statusBadgeClassName(status: string) {
  return cn(
    "inline-flex shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide",
    statusBadgeSurfaceClassFromStatus(status),
  );
}
