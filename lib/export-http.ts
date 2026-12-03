/** Query params for `/api/v1/export/*` GET handlers. */

export function parseExportLimit(searchParams: URLSearchParams): number {
  const raw = searchParams.get("limit");
  if (!raw) return 5000;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 5000;
  return Math.min(Math.floor(n), 50000);
}

/** Comma-separated Convex contact ids for targeted export. */
export function parseExportContactIds(
  searchParams: URLSearchParams,
): string[] | undefined {
  const raw = searchParams.get("ids");
  if (raw == null || raw === "") {
    return undefined;
  }
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return parts.length > 0 ? parts : undefined;
}

export function parseExportFromTo(searchParams: URLSearchParams): {
  from?: number;
  to?: number;
} {
  const parse = (key: string): number | undefined => {
    const raw = searchParams.get(key);
    if (raw == null || raw === "") return undefined;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return Math.floor(n);
  };
  return { from: parse("from"), to: parse("to") };
}

export function csvExportFilename(prefix: string, date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${prefix}-${y}-${m}-${d}.csv`;
}
