import { cn } from "@/lib/utils";

export type LeadStageListEntry = {
  _id?: string | null;
  key: string;
  label: string;
  color: string;
  order: number;
};

const COLOR_SURFACE: Record<string, string> = {
  slate:
    "border-slate-200/90 bg-slate-100 text-slate-800 dark:border-slate-700/80 dark:bg-slate-950 dark:text-slate-200",
  blue: "border-blue-200/90 bg-blue-100 text-blue-800 dark:border-blue-800/55 dark:bg-blue-950 dark:text-blue-200",
  cyan: "border-cyan-200/90 bg-cyan-100 text-cyan-800 dark:border-cyan-800/55 dark:bg-cyan-950 dark:text-cyan-200",
  violet:
    "border-violet-200/90 bg-violet-100 text-violet-800 dark:border-violet-800/55 dark:bg-violet-950 dark:text-violet-200",
  green:
    "border-green-200/90 bg-green-100 text-green-800 dark:border-green-800/55 dark:bg-green-950 dark:text-green-200",
  red: "border-red-200/90 bg-red-100 text-red-800 dark:border-red-800/55 dark:bg-red-950 dark:text-red-200",
  amber:
    "border-amber-200/90 bg-amber-100 text-amber-800 dark:border-amber-800/55 dark:bg-amber-950 dark:text-amber-200",
  orange:
    "border-orange-200/90 bg-orange-100 text-orange-800 dark:border-orange-800/55 dark:bg-orange-950 dark:text-orange-200",
  pink: "border-pink-200/90 bg-pink-100 text-pink-800 dark:border-pink-800/55 dark:bg-pink-950 dark:text-pink-200",
  teal: "border-teal-200/90 bg-teal-100 text-teal-800 dark:border-teal-800/55 dark:bg-teal-950 dark:text-teal-200",
  gray: "border-gray-200/90 bg-gray-100 text-gray-800 dark:border-gray-700/80 dark:bg-gray-950 dark:text-gray-200",
};

function humanizeKey(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function leadStageSurfaceClass(color: string | undefined): string {
  const c = color?.trim().toLowerCase() ?? "";
  return COLOR_SURFACE[c] ?? COLOR_SURFACE.slate;
}

type LeadStageBadgeProps = {
  stageKey: string | null | undefined;
  stages?: LeadStageListEntry[] | undefined;
  className?: string;
};

export function LeadStageBadge({
  stageKey,
  stages,
  className,
}: LeadStageBadgeProps) {
  const k = stageKey?.trim();
  if (!k) {
    return (
      <span
        className={cn(
          "inline-flex shrink-0 items-center rounded-md border border-border/60 bg-muted/25 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground",
          className,
        )}
      >
        —
      </span>
    );
  }
  const meta = stages?.find((s) => s.key === k);
  const label = meta?.label ?? humanizeKey(k);
  const surface = leadStageSurfaceClass(meta?.color);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide",
        surface,
        className,
      )}
      title={k}
    >
      {label}
    </span>
  );
}
