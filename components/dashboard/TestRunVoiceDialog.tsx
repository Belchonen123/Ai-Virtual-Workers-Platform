"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useAction } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

const E164 = /^\+\d{10,15}$/;

function getConvexErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "Call could not be started. Check Convex env (Retell keys, caller number) and try again.";
}

type TestRunVoiceDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workerId: Id<"workers">;
  workerName: string;
};

export function TestRunVoiceDialog({
  open,
  onOpenChange,
  workerId,
  workerName,
}: TestRunVoiceDialogProps) {
  const router = useRouter();
  const formId = useId();
  const phoneId = `${formId}-phone`;

  const startOutbound = useAction(api.outboundCalls.startOutboundRetellCall);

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
    const trimmed = phone.trim();
    if (!trimmed) {
      setError("Enter a phone number.");
      return;
    }
    if (!E164.test(trimmed)) {
      setError("Use E.164 format with country code (e.g. +14155552671).");
      return;
    }

    setSubmitting(true);
    try {
      const result = await startOutbound({
        workerId,
        toNumber: trimmed,
      });
      toast.success("Outbound call started", {
        description: `${workerName} · task ${result.taskId.slice(0, 8)}…`,
      });
      onOpenChange(false);
      router.push(
        `/dashboard/calls/live/${encodeURIComponent(result.retellCallId)}`,
      );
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
        className="relative z-10 w-full max-w-md rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={`${formId}-title`}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          Test run — {workerName}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Dial a number with this worker&apos;s Retell agent. The run appears as
          a queued voice task. Use E.164 (include + and country code).
        </p>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <label
              htmlFor={phoneId}
              className="text-sm font-medium text-foreground"
            >
              Phone number
            </label>
            <input
              id={phoneId}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+14155552671"
              className={cn(fieldClass, "h-9 font-mono text-[13px]")}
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
            <button
              type="submit"
              disabled={submitting}
              className={cn(buttonVariants())}
            >
              {submitting ? "Calling…" : "Start call"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
