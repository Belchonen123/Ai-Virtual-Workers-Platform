"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { Loader2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button, buttonVariants } from "@/components/ui/button";
import { dashSurface } from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

type AiSuggestion = {
  action: "send_sms" | "schedule_call" | "send_email" | "wait" | "escalate";
  reason: string;
  draftBody?: string;
  draftSubject?: string;
  model?: string;
  validUntil: number;
  generatedAt: number;
};

const actionLabels: Record<AiSuggestion["action"], string> = {
  send_sms: "Send SMS",
  send_email: "Send email",
  schedule_call: "Schedule call",
  wait: "Wait",
  escalate: "Escalate",
};

function plainTextToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<p>${escaped.replace(/\n/g, "</p><p>")}</p>`;
}

export type NextBestActionApplyPayload =
  | {
      kind: "email";
      subject: string;
      htmlBody: string;
    }
  | { kind: "sms"; body: string }
  | { kind: "schedule_call"; followUpTitle: string }
  | { kind: "escalate" };

type Props = {
  contactId: Id<"contacts">;
  /** Increment after applying email/SMS draft so composers pick up changes. */
  onBumpComposerDraft: () => void;
  onApplyEmail: (draft: { subject: string; htmlBody: string }) => void;
  onApplySms: (draft: { body: string }) => void;
  onOpenFollowUp: (title: string) => void;
};

export function NextBestAction({
  contactId,
  onBumpComposerDraft,
  onApplyEmail,
  onApplySms,
  onOpenFollowUp,
}: Props) {
  const router = useRouter();
  const cached = useQuery(api.aiSuggestions.getCached, { contactId });
  const mergeProfile = useQuery(api.contacts.mergeProfile, { contactId });
  const generate = useAction(api.aiSuggestionsAction.generateNextBestAction);

  const [local, setLocal] = useState<AiSuggestion | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const attemptedRef = useRef(false);

  useEffect(() => {
    setLocal(null);
    setGenError(null);
    attemptedRef.current = false;
  }, [contactId]);

  useEffect(() => {
    if (cached === undefined) return;
    if (cached) setLocal(cached);
  }, [cached]);

  const runGenerate = useCallback(
    async (forceRefresh: boolean) => {
      if (!mergeProfile?.workspaceId) return;
      setGenError(null);
      setLoading(true);
      try {
        const res = await generate({ contactId, forceRefresh });
        if (!res.ok) {
          setGenError(res.error);
          return;
        }
        setLocal(res.suggestion);
      } catch (e) {
        setGenError(e instanceof Error ? e.message : String(e));
        attemptedRef.current = false;
      } finally {
        setLoading(false);
      }
    },
    [contactId, generate, mergeProfile?.workspaceId],
  );

  useEffect(() => {
    if (cached === undefined || mergeProfile === undefined) return;
    if (!mergeProfile?.workspaceId) return;
    if (cached !== null) return;
    if (attemptedRef.current) return;
    attemptedRef.current = true;
    void runGenerate(false);
  }, [cached, mergeProfile, runGenerate]);

  const suggestion = local;
  const showLoading = cached === undefined || loading;

  function doIt() {
    if (!suggestion) return;
    switch (suggestion.action) {
      case "send_email": {
        const body =
          suggestion.draftBody?.trim() ||
          "Thanks again for your time — let us know any questions.";
        const subject =
          suggestion.draftSubject?.trim() || "Following up";
        const htmlBody = body.includes("<") ? body : plainTextToHtml(body);
        onApplyEmail({ subject, htmlBody });
        onBumpComposerDraft();
        document
          .getElementById("contact-messaging")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      }
      case "send_sms": {
        const body =
          suggestion.draftBody?.trim() ||
          "Thanks — let us know if you have any questions.";
        onApplySms({ body });
        onBumpComposerDraft();
        document
          .getElementById("contact-messaging")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      }
      case "schedule_call": {
        const title =
          suggestion.draftBody?.trim() ||
          suggestion.reason.slice(0, 120) ||
          "Call back";
        onOpenFollowUp(title);
        document
          .getElementById("contact-followups")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      }
      case "escalate": {
        router.push("/dashboard/exceptions");
        break;
      }
      default:
        break;
    }
  }

  if (!mergeProfile?.workspaceId) {
    return null;
  }

  return (
    <section
      className={cn(
        "rounded-lg border border-border/60 bg-card p-4 shadow-xs",
        dashSurface,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" aria-hidden />
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Suggested next action
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 text-xs text-muted-foreground"
            disabled={loading}
            onClick={() => void runGenerate(true)}
          >
            Refresh
          </Button>
          <Link
            href="/dashboard/settings#ai-next-action"
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "h-8 text-xs text-muted-foreground",
            )}
          >
            Customize AI
          </Link>
        </div>
      </div>

      {genError ? (
        <p className="mt-2 text-sm text-destructive">{genError}</p>
      ) : null}

      {showLoading && !suggestion ? (
        <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Generating suggestion…
        </div>
      ) : !suggestion ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No suggestion yet. Try Refresh, or check ANTHROPIC_API_KEY on Convex.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">
              {actionLabels[suggestion.action]}
            </span>
            {suggestion.model ? (
              <span className="text-[11px] text-muted-foreground">
                {suggestion.model.includes("haiku") ? "Haiku" : "Sonnet"}
              </span>
            ) : null}
          </div>
          <p className="text-sm leading-relaxed text-foreground">
            {suggestion.reason}
          </p>
          {suggestion.draftBody &&
          suggestion.action !== "wait" &&
          suggestion.action !== "escalate" ? (
            <div className="rounded-md border border-border/50 bg-muted/20 p-2">
              <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Draft
              </p>
              <p className="mt-1 whitespace-pre-wrap font-mono text-xs leading-relaxed text-foreground">
                {suggestion.draftBody}
              </p>
              {suggestion.draftSubject ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Subject:{" "}
                  <span className="text-foreground">{suggestion.draftSubject}</span>
                </p>
              ) : null}
            </div>
          ) : null}
          {suggestion.action === "wait" ? (
            <p className="text-xs text-muted-foreground">
              No outreach needed right now — check back after the next touchpoint.
            </p>
          ) : (
            <Button
              type="button"
              size="sm"
              className="mt-1"
              onClick={() => doIt()}
            >
              Do it
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
