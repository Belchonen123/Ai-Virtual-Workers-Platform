import type { Doc } from "@/convex/_generated/dataModel";

export function CapturedStructuredSection({
  row,
}: {
  row: Doc<"capturedData">;
}) {
  const fields = row.structuredFields;
  const entries = fields ? Object.entries(fields) : [];
  const hasFields = entries.length > 0;

  if (!row.extractionSummary?.trim() && !hasFields) {
    return null;
  }

  return (
    <div className="space-y-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">
        Structured extract
      </p>
      {row.extractionSummary?.trim() ? (
        <p className="text-[13px] leading-snug text-foreground">
          {row.extractionSummary.trim()}
        </p>
      ) : null}
      {hasFields ? (
        <dl className="grid gap-2 sm:grid-cols-2">
          {entries.map(([k, v]) => (
            <div
              key={k}
              className="rounded border border-border/50 bg-background/80 px-2.5 py-1.5"
            >
              <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                {k}
              </dt>
              <dd className="mt-0.5 text-[13px] leading-snug text-foreground whitespace-pre-wrap">
                {v}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
