"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ImportResult = {
  totalRows: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: string[];
  results: Array<{
    row: number;
    action: string;
    reason?: string;
    contactId?: string;
  }>;
};

export function ImportContactsCsvDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [_drag, setDrag] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [httpError, setHttpError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const downloadUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setResult(null);
      setHttpError(null);
      setBusy(false);
      setDrag(false);
      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
        downloadUrlRef.current = null;
      }
      setDownloadUrl(null);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const upload = useCallback(async (file: File) => {
    setHttpError(null);
    setResult(null);
    if (downloadUrlRef.current) {
      URL.revokeObjectURL(downloadUrlRef.current);
      downloadUrlRef.current = null;
    }
    setDownloadUrl(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/v1/import/contacts", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as ImportResult & { error?: string };
      if (!res.ok) {
        setHttpError(json.error ?? res.statusText);
        return;
      }
      setResult(json);
      const blob = new Blob([JSON.stringify(json, null, 2)], {
        type: "application/json",
      });
      const u = URL.createObjectURL(blob);
      downloadUrlRef.current = u;
      setDownloadUrl(u);
    } catch (e) {
      setHttpError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }, []);

  if (!open) return null;

  const resultsName = `contacts-import-results-${new Date().toISOString().slice(0, 10)}.json`;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-background/70 backdrop-blur-[2px]"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 max-h-[min(90vh,720px)] w-full max-w-lg overflow-y-auto rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={titleId}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          Import contacts (CSV)
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Required column:{" "}
          <span className="font-mono text-foreground">displayName</span>.
          Optional: firstName, lastName, email, phone, company, jobTitle,
          leadStage, tags (comma-separated), notes.
        </p>
        <p className="mt-2 text-sm">
          <a
            href="/api/v1/import/contacts"
            className="font-medium text-primary underline-offset-2 hover:underline"
            download
          >
            Download template CSV
          </a>
        </p>

        <div
          className={cn(
            "mt-4 rounded-lg border border-dashed border-border/80 bg-muted/15 px-4 py-8 text-center transition-colors",
            _drag && "border-primary/50 bg-primary/[0.04]",
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files[0];
            if (f && f.name.toLowerCase().endsWith(".csv")) {
              void upload(f);
            }
          }}
        >
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            id={`${titleId}-file`}
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = "";
            }}
          />
          <label
            htmlFor={`${titleId}-file`}
            className="cursor-pointer text-sm text-muted-foreground"
          >
            {busy ? "Uploading…" : "Drop a .csv here or click to choose"}
          </label>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </div>

        {httpError ? (
          <p className="mt-4 text-sm text-destructive" role="alert">
            {httpError}
          </p>
        ) : null}

        {result ? (
          <div className="mt-4 space-y-3 rounded-lg border border-border/60 bg-muted/10 p-3 text-sm">
            <p className="font-medium text-foreground">Import summary</p>
            <ul className="space-y-1 text-muted-foreground">
              <li>
                Rows processed:{" "}
                <span className="tabular-nums text-foreground">
                  {result.totalRows}
                </span>
              </li>
              <li>
                Inserted:{" "}
                <span className="tabular-nums text-foreground">
                  {result.inserted}
                </span>
              </li>
              <li>
                Updated:{" "}
                <span className="tabular-nums text-foreground">
                  {result.updated}
                </span>
              </li>
              <li>
                Skipped:{" "}
                <span className="tabular-nums text-foreground">
                  {result.skipped}
                </span>
              </li>
            </ul>
            {result.errors.length > 0 ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Parser / other messages
                </p>
                <ul className="mt-1 max-h-24 list-inside list-disc overflow-y-auto text-xs text-amber-700 dark:text-amber-400">
                  {result.errors.slice(0, 20).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {downloadUrl ? (
              <a
                href={downloadUrl}
                download={resultsName}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "inline-flex",
                )}
              >
                Download per-row results (JSON)
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
