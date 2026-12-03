"use client";

import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import { useQuery } from "convex/react";

type PublicFormViewProps = {
  formSlug: string;
  /** Minimal chrome for iframe embeds */
  embed?: boolean;
};

function fieldStepIndex(f: Record<string, unknown>): number {
  const s = f.step;
  if (typeof s === "number" && Number.isFinite(s) && s >= 0) {
    return Math.floor(s);
  }
  return 0;
}

function captureUtmFromUrl(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const p = new URLSearchParams(window.location.search);
  const keys = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
  ];
  const o: Record<string, string> = {};
  for (const k of keys) {
    const v = p.get(k);
    if (v) o[k] = v.trim().slice(0, 200);
  }
  return o;
}

export function PublicFormView({ formSlug, embed = false }: PublicFormViewProps) {
  const form = useQuery(api.forms.getPublicBySlug, { slug: formSlug });
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [attribution, setAttribution] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{
    kind: string;
    value: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Branch path: indices of steps visited in order (last = current screen). */
  const [stepPath, setStepPath] = useState<number[]>([0]);

  const fields = useMemo(() => {
    if (!form?.fields) return [];
    return form.fields as Record<string, unknown>[];
  }, [form?.fields]);

  const isMulti = form?.multiStep === true;
  const maxStepIndex = isMulti ? (form?.maxStepIndex ?? 0) : 0;
  const stepCount = isMulti ? maxStepIndex + 1 : 1;
  const currentStep = isMulti ? stepPath[stepPath.length - 1]! : 0;

  useEffect(() => {
    setAttribution(captureUtmFromUrl());
  }, [formSlug]);

  const visibleFields = useMemo(() => {
    if (!isMulti) return fields;
    return fields.filter((f) => {
      const t = String(f.type ?? "text");
      if (t === "hidden") return true;
      return fieldStepIndex(f) === currentStep;
    });
  }, [fields, isMulti, currentStep]);

  if (form === undefined) {
    return (
      <div
        className={cn(
          "p-6 text-sm text-muted-foreground",
          embed ? "min-h-0" : "min-h-[40vh]",
        )}
      >
        Loading…
      </div>
    );
  }

  if (form === null) {
    return (
      <div className="p-6 text-sm text-destructive">
        This form is not available.
      </div>
    );
  }

  if (done) {
    if (done.kind === "redirect" && done.value.startsWith("http")) {
      if (typeof window !== "undefined") {
        window.location.assign(done.value);
      }
      return (
        <div className="p-6 text-sm text-muted-foreground">Redirecting…</div>
      );
    }
    return (
      <div
        className={cn(
          "rounded-lg border border-border/60 bg-muted/15 p-6 text-center text-sm text-foreground",
          embed ? "" : "mx-auto max-w-lg",
        )}
        role="status"
      >
        {done.value}
      </div>
    );
  }

  function setField(key: string, v: unknown) {
    setValues((prev) => ({ ...prev, [key]: v }));
  }

  async function finalizeSubmit(mergedValues: Record<string, unknown>, visitedSteps: number[]) {
    const res = await fetch("/api/v1/forms/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: formSlug,
        data: mergedValues,
        visitedSteps,
        ...(Object.keys(attribution).length > 0 ? { attribution } : {}),
      }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      error?: string;
      confirmationKind?: string;
      confirmationValue?: string;
    };
    if (!res.ok) {
      throw new Error(json.error || "Submit failed");
    }
    const kind = json.confirmationKind ?? "message";
    const value = json.confirmationValue ?? "Thanks!";
    setDone({ kind, value });
    if (kind === "redirect" && value.startsWith("http")) {
      window.location.assign(value);
    }
  }

  async function onSubmitSingle(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await finalizeSubmit(values, []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submit failed");
    } finally {
      setBusy(false);
    }
  }

  async function advanceOrFinish() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/forms/step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: formSlug,
          currentStep,
          data: values,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        nextStep?: number | null;
        stepData?: Record<string, unknown>;
      };
      if (!res.ok) {
        throw new Error(json.error || "Could not validate this step");
      }
      const stepData = json.stepData ?? {};
      const merged = { ...values, ...stepData };
      setValues(merged);
      const next = json.nextStep;

      if (next === null || next === undefined) {
        const visited = [...new Set(stepPath)];
        await finalizeSubmit(merged, visited);
      } else {
        setStepPath((p) => [...p, next]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  function goBack() {
    setError(null);
    setStepPath((p) => (p.length <= 1 ? p : p.slice(0, -1)));
  }

  const progressPct =
    isMulti && stepCount > 0
      ? Math.min(100, Math.round(((currentStep + 1) / stepCount) * 100))
      : 100;

  return (
    <div className={cn(embed ? "p-3" : "mx-auto max-w-lg p-6")}>
      {!embed ? (
        <h1 className="mb-1 text-lg font-semibold text-foreground">{form.name}</h1>
      ) : null}

      {isMulti ? (
        <div className="mb-4 space-y-2">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              Step {currentStep + 1} of {stepCount}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted/60">
            <div
              className="h-full rounded-full bg-primary motion-safe:transition-[width] motion-safe:duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      ) : null}

      <form
        className="space-y-4"
        onSubmit={isMulti ? (e) => e.preventDefault() : onSubmitSingle}
      >
        {visibleFields.map((f) => {
          const key = String(f.key ?? "");
          const label = String(f.label ?? key);
          const type = String(f.type ?? "text");
          const required = f.required === true;

          if (type === "hidden") {
            return (
              <input
                key={key}
                type="hidden"
                name={key}
                value={
                  typeof f.defaultValue === "string"
                    ? f.defaultValue
                    : String(f.defaultValue ?? "")
                }
              />
            );
          }

          return (
            <div key={key} className="space-y-1.5">
              {type === "checkbox" ? null : (
                <label
                  className="block text-sm font-medium text-foreground"
                  htmlFor={`f-${key}`}
                >
                  {label}
                  {required ? <span className="text-destructive"> *</span> : null}
                </label>
              )}
              {type === "textarea" ? (
                <textarea
                  id={`f-${key}`}
                  name={key}
                  required={required}
                  rows={4}
                  className="w-full rounded-md border border-border/70 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  value={String(values[key] ?? "")}
                  onChange={(ev) => setField(key, ev.target.value)}
                />
              ) : type === "select" ? (
                <select
                  id={`f-${key}`}
                  name={key}
                  required={required}
                  className="w-full rounded-md border border-border/70 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  value={String(values[key] ?? "")}
                  onChange={(ev) => setField(key, ev.target.value)}
                >
                  <option value="">Choose…</option>
                  {(Array.isArray(f.options) ? f.options : []).map((o) => {
                    const s = String(o);
                    return (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    );
                  })}
                </select>
              ) : type === "multiselect" ? (
                <select
                  id={`f-${key}`}
                  name={key}
                  required={required}
                  multiple
                  size={Math.min(8, Math.max(3, (f.options as unknown[])?.length ?? 3))}
                  className="w-full rounded-md border border-border/70 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  value={
                    Array.isArray(values[key]) ? (values[key] as string[]) : []
                  }
                  onChange={(ev) => {
                    const selected = Array.from(ev.target.selectedOptions).map(
                      (o) => o.value,
                    );
                    setField(key, selected);
                  }}
                >
                  {(Array.isArray(f.options) ? f.options : []).map((o) => {
                    const s = String(o);
                    return (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    );
                  })}
                </select>
              ) : type === "checkbox" ? (
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    id={`f-${key}`}
                    name={key}
                    type="checkbox"
                    checked={values[key] === true}
                    onChange={(ev) => setField(key, ev.target.checked)}
                  />
                  <span>
                    {label}
                    {required ? (
                      <span className="text-destructive"> *</span>
                    ) : null}
                  </span>
                </label>
              ) : (
                <input
                  id={`f-${key}`}
                  name={key}
                  type={
                    type === "email"
                      ? "email"
                      : type === "phone"
                        ? "tel"
                        : type === "number"
                          ? "number"
                          : type === "date"
                            ? "date"
                            : "text"
                  }
                  required={required}
                  className="w-full rounded-md border border-border/70 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  value={String(values[key] ?? "")}
                  onChange={(ev) => setField(key, ev.target.value)}
                />
              )}
            </div>
          );
        })}

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        {isMulti ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy || stepPath.length <= 1}
              onClick={() => goBack()}
            >
              Back
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void advanceOrFinish()}
            >
              {busy
                ? "…"
                : currentStep >= maxStepIndex
                  ? form.submitButtonText
                  : "Next"}
            </Button>
          </div>
        ) : (
          <Button type="submit" disabled={busy} className="w-full sm:w-auto">
            {busy ? "Sending…" : form.submitButtonText}
          </Button>
        )}
      </form>
    </div>
  );
}
