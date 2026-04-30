"use client";

import { useEffect, useId, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

function getConvexErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "Could not create customer.";
}

type CreateCustomerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateCustomerDialog({
  open,
  onOpenChange,
}: CreateCustomerDialogProps) {
  const formId = useId();
  const create = useMutation(api.customers.create);

  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [industry, setIndustry] = useState("");
  const [status, setStatus] = useState("prospect");
  const [planTier, setPlanTier] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setName("");
      setDomain("");
      setIndustry("");
      setStatus("prospect");
      setPlanTier("");
      setNotes("");
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const n = name.trim();
    if (!n) {
      setError("Name is required.");
      return;
    }
    setSubmitting(true);
    try {
      await create({
        name: n,
        ...(domain.trim() ? { domain: domain.trim() } : {}),
        ...(industry.trim() ? { industry: industry.trim() } : {}),
        status: status.trim() || "prospect",
        ...(planTier.trim() ? { planTier: planTier.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      onOpenChange(false);
    } catch (err) {
      setError(getConvexErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-background/70 backdrop-blur-[2px] transition-opacity"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-title`}
        className="relative z-10 max-h-[min(90vh,720px)] w-full max-w-md overflow-y-auto rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={`${formId}-title`}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          New customer
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a company or account your workers engage with.
        </p>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-name`}>
              Name <span className="text-destructive">*</span>
            </label>
            <input
              id={`${formId}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="Acme Health"
              disabled={submitting}
              required
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-domain`}>
              Domain
            </label>
            <input
              id={`${formId}-domain`}
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="acme.com"
              disabled={submitting}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-industry`}>
              Industry
            </label>
            <input
              id={`${formId}-industry`}
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="Home health"
              disabled={submitting}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-status`}>
              Status
            </label>
            <select
              id={`${formId}-status`}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={cn(fieldClass, "h-9")}
              disabled={submitting}
            >
              <option value="prospect">Prospect</option>
              <option value="active">Active</option>
              <option value="churned">Churned</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-plan`}>
              Plan tier
            </label>
            <input
              id={`${formId}-plan`}
              value={planTier}
              onChange={(e) => setPlanTier(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="Enterprise"
              disabled={submitting}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor={`${formId}-notes`}>
              Notes
            </label>
            <textarea
              id={`${formId}-notes`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              className={cn(fieldClass, "min-h-[96px] resize-y")}
              placeholder="Context for your team"
              disabled={submitting}
            />
          </div>

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              className={cn(buttonVariants({ variant: "outline" }))}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={cn(buttonVariants())}>
              {submitting ? "Saving…" : "Create"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
