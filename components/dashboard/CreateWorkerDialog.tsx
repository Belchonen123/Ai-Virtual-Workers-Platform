"use client";

import { useEffect, useId, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  WORKER_TEMPLATES,
  getTemplateById,
  type WorkerTemplate,
} from "@/lib/worker-templates";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { studioBrowserConfig } from "@/lib/studio-browser-brief";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

function getConvexErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "Could not create worker. Check that Convex is running and deployed.";
}

type WorkerChannel = "voice" | "browser";

type CreateWorkerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateWorkerDialog({
  open,
  onOpenChange,
}: CreateWorkerDialogProps) {
  const formId = useId();
  const nameId = `${formId}-name`;
  const descId = `${formId}-desc`;

  const createWorker = useMutation(api.workers.create);

  const [name, setName] = useState("");
  const [channel, setChannel] = useState<WorkerChannel>("voice");
  const [description, setDescription] = useState("");
  const [templateId, setTemplateId] = useState<string>("");
  const [editedBrief, setEditedBrief] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const template = getTemplateById(templateId);
  const browserConfig = studioBrowserConfig(template, description, editedBrief);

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
      setChannel("voice");
      setDescription("");
      setEditedBrief(null);
      setTemplateId("");
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!templateId) return;
    const t = getTemplateById(templateId);
    if (t && t.type !== channel) {
      setTemplateId("");
    }
  }, [channel, templateId]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  function startFromScratch() {
    setEditedBrief(null);
    setTemplateId("");
    setName("");
    setDescription("");
    setChannel("voice");
  }

  function applyTemplate(t: WorkerTemplate) {
    setEditedBrief(null);
    setTemplateId(t.id);
    setName(t.name);
    setChannel(t.type);
    setDescription(t.description);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    if (!trimmedName || !trimmedDesc) {
      setError("Name and description are required.");
      return;
    }
    if (channel === "browser" && !browserConfig.naturalLanguageTask.trim()) {
      setError("Enter the task brief this browser worker should use.");
      return;
    }

    setSubmitting(true);
    try {
      const configuration: Record<string, unknown> = {
        ...(channel === "voice"
          ? { channel: "retell", provider: "Retell AI" }
          : { channel: "browser_use", provider: "Browser Use" }),
        ...(template?.starterConfiguration ?? {}),
      };
      if (templateId) {
        configuration.templateId = templateId;
      }

      await createWorker({
        name: trimmedName,
        type: channel,
        status: "idle",
        description: trimmedDesc,
        configuration,
        ...(channel === "browser" && {
          browserUseConfig: {
            ...browserConfig,
            naturalLanguageTask: browserConfig.naturalLanguageTask.trim(),
          },
        }),
      });
      // Convex sync updates useQuery(api.workers.listWithStats) in WorkersGrid; new card appears at top (createdAt desc).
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
        className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl border border-border/80 bg-card p-6 shadow-lg"
      >
        <h2
          id={`${formId}-title`}
          className="text-base font-semibold tracking-tight text-foreground"
        >
          Actualizer Studio
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Create a worker from a template or a blank brief. It will be saved idle.
        </p>

        <div className="mt-4">
          <p
            id={`${formId}-templates-label`}
            className="text-sm font-medium text-foreground"
          >
            Templates
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Choose a starter or begin empty. Templates fill description and default configuration.
          </p>
          <div
            className="mt-3 grid max-h-[220px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2"
            role="list"
            aria-labelledby={`${formId}-templates-label`}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => startFromScratch()}
              className={cn(
                "rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                "hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                templateId === "" && !submitting
                  ? "border-primary/60 bg-primary/[0.06] ring-1 ring-primary/25"
                  : "border-border/70 bg-muted/15",
              )}
            >
              <span className="font-medium text-foreground">
                Start from scratch
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                No template — you choose type and wording below.
              </span>
            </button>
            {WORKER_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={submitting}
                onClick={() => applyTemplate(t)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                  "hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                  templateId === t.id && !submitting
                    ? "border-primary/60 bg-primary/[0.06] ring-1 ring-primary/25"
                    : "border-border/70 bg-muted/15",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{t.name}</span>
                  <span className="shrink-0 rounded bg-background/80 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    {t.type}
                  </span>
                </span>
                <span className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {t.description}
                </span>
              </button>
            ))}
          </div>
        </div>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <label htmlFor={nameId} className="text-sm font-medium text-foreground">
              Name
            </label>
            <input
              id={nameId}
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Outbound renewal calls"
              className={cn(fieldClass, "h-9")}
              autoComplete="off"
              disabled={submitting}
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Type</legend>
            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5 transition-colors has-[:checked]:border-primary/35 has-[:checked]:bg-primary/[0.06]">
                <input
                  type="radio"
                  name="worker-type"
                  value="voice"
                  checked={channel === "voice"}
                  onChange={() => {
                    setEditedBrief(null);
                    setChannel("voice");
                  }}
                  disabled={submitting}
                  className="mt-0.5 size-3.5 shrink-0 accent-primary"
                />
                <span>
                  <span className="text-sm font-medium text-foreground">
                    Voice
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Phone calls via Retell
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5 transition-colors has-[:checked]:border-primary/35 has-[:checked]:bg-primary/[0.06]">
                <input
                  type="radio"
                  name="worker-type"
                  value="browser"
                  checked={channel === "browser"}
                  onChange={() => setChannel("browser")}
                  disabled={submitting}
                  className="mt-0.5 size-3.5 shrink-0 accent-primary"
                />
                <span>
                  <span className="text-sm font-medium text-foreground">
                    Browser
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Web tasks via Browser Use
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor={descId} className="text-sm font-medium text-foreground">
              Description
            </label>
            <textarea
              id={descId}
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Plain English: who they call, what sites they use, and what success looks like."
              rows={4}
              className={cn(fieldClass, "min-h-[100px] resize-y")}
              disabled={submitting}
            />
          </div>

          {channel === "browser" && (
            <div className="space-y-1.5">
              <label htmlFor={`${formId}-brief`} className="text-sm font-medium text-foreground">
                Browser task brief
              </label>
              <p id={`${formId}-brief-help`} className="text-xs text-muted-foreground">
                These instructions are saved for a future browser run. Edit them before creating the worker.
              </p>
              <textarea
                id={`${formId}-brief`}
                aria-describedby={`${formId}-brief-help`}
                value={browserConfig.naturalLanguageTask}
                onChange={(e) => setEditedBrief(e.target.value)}
                rows={5}
                className={cn(fieldClass, "resize-y")}
                disabled={submitting}
              />
              {editedBrief !== null && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setEditedBrief(null)}
                  className="text-xs font-medium text-primary underline underline-offset-2"
                >
                  {template?.browserUseConfig ? "Restore template brief" : "Use worker description"}
                </button>
              )}
            </div>
          )}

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
              {submitting ? "Creating…" : "Create worker"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
