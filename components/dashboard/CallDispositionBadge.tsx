import { cn } from "@/lib/utils";

/** Canonical values aligned with `convex/taskStructuredExtract` extract whitelist. */
const CANONICAL_KEYS = [
  "booked",
  "callback_requested",
  "info_only",
  "objection",
  "voicemail",
  "failed",
  "other",
] as const;

export type CallDispositionKey = (typeof CANONICAL_KEYS)[number];

/** Map raw stored disposition to a canonical key for styling (unknown → other). */
export function normalizeCallDispositionKey(
  raw: string | null | undefined,
): CallDispositionKey {
  if (!raw?.trim()) {
    return "other";
  }
  const t = raw.trim().toLowerCase().replace(/\s+/g, "_");
  if ((CANONICAL_KEYS as readonly string[]).includes(t)) {
    return t as CallDispositionKey;
  }
  return "other";
}

const DISPOSITION_META: Record<
  CallDispositionKey,
  { label: string; surface: string }
> = {
  booked: {
    label: "Booked",
    surface:
      "border-green-200/90 bg-green-100 text-green-800 dark:border-green-800/55 dark:bg-green-950 dark:text-green-200",
  },
  callback_requested: {
    label: "Callback",
    surface:
      "border-blue-200/90 bg-blue-100 text-blue-800 dark:border-blue-800/55 dark:bg-blue-950 dark:text-blue-200",
  },
  info_only: {
    label: "Info",
    surface:
      "border-slate-200/90 bg-slate-100 text-slate-800 dark:border-slate-700/80 dark:bg-slate-950 dark:text-slate-200",
  },
  objection: {
    label: "Objection",
    surface:
      "border-amber-200/90 bg-amber-100 text-amber-800 dark:border-amber-800/55 dark:bg-amber-950 dark:text-amber-200",
  },
  voicemail: {
    label: "Voicemail",
    surface:
      "border-violet-200/90 bg-violet-100 text-violet-800 dark:border-violet-800/55 dark:bg-violet-950 dark:text-violet-200",
  },
  failed: {
    label: "Failed",
    surface:
      "border-red-200/90 bg-red-100 text-red-800 dark:border-red-800/55 dark:bg-red-950 dark:text-red-200",
  },
  other: {
    label: "Other",
    surface:
      "border-gray-200/90 bg-gray-100 text-gray-800 dark:border-gray-700/80 dark:bg-gray-950 dark:text-gray-200",
  },
};

export function callDispositionSurfaceClass(
  raw: string | null | undefined,
): string {
  const key = normalizeCallDispositionKey(raw);
  return DISPOSITION_META[key].surface;
}

export function callDispositionLabel(raw: string | null | undefined): string {
  const key = normalizeCallDispositionKey(raw);
  return DISPOSITION_META[key].label;
}

type CallDispositionBadgeProps = {
  disposition: string | null | undefined;
  className?: string;
};

/** Colored pill for call disposition; unknown strings resolve to Other. */
export function CallDispositionBadge({
  disposition,
  className,
}: CallDispositionBadgeProps) {
  const key = normalizeCallDispositionKey(disposition);
  const { label, surface } = DISPOSITION_META[key];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide",
        surface,
        className,
      )}
      title={disposition?.trim() || "—"}
    >
      {label}
    </span>
  );
}
