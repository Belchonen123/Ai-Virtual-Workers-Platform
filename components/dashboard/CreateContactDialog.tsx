"use client";

import { useRouter } from "next/navigation";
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
  return "Could not create contact.";
}

export type CreateContactDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateContactDialog({
  open,
  onOpenChange,
}: CreateContactDialogProps) {
  const router = useRouter();
  const formId = useId();
  const create = useMutation(api.contacts.create);

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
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
      setDisplayName("");
      setEmail("");
      setPhone("");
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
    const name = displayName.trim();
    if (!name) {
      setError("Display name is required.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await create({
        displayName: name,
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
      });
      if (result.conflict) {
        setError("A contact with this phone or email already exists.");
        return;
      }
      onOpenChange(false);
      router.push(`/dashboard/contacts/${result.contactId}`);
    } catch (err) {
      setError(getConvexErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      data-dashboard-modal
    >
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-background/70 backdrop-blur-[2px]"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-title`}
        className="relative z-10 w-full max-w-md rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={`${formId}-title`}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          New contact
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Create a person record. Add more detail on the contact page after
          saving.
        </p>
        <form className="mt-5 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-foreground">
              Display name <span className="text-destructive">*</span>
            </span>
            <input
              id={`${formId}-name`}
              className={cn(fieldClass, "h-9")}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Jane Doe"
              required
              disabled={submitting}
              autoFocus
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-foreground">Email</span>
            <input
              id={`${formId}-email`}
              type="email"
              className={cn(fieldClass, "h-9")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-foreground">Phone</span>
            <input
              id={`${formId}-phone`}
              type="tel"
              className={cn(fieldClass, "h-9")}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={submitting}
            />
          </label>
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
            <button
              type="submit"
              disabled={submitting}
              className={cn(buttonVariants())}
            >
              {submitting ? "Creating…" : "Create contact"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
