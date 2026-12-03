"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function SettingsWebhookForm() {
  const saved = useQuery(api.settings.getOutboundWebhookUrl);
  const secret = useQuery(api.settings.getOutboundWebhookSecret);
  const setUrl = useMutation(api.settings.setOutboundWebhookUrl);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const value = draft ?? saved ?? "";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await setUrl({ url: value });
      toast.success("Webhook URL saved");
      setDraft(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  if (saved === undefined || secret === undefined) {
    return (
      <div className="h-24 animate-pulse rounded-lg border border-border/50 bg-muted/30" />
    );
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border border-border/60 bg-card p-5">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Outbound webhook</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          We&apos;ll POST JSON to this URL when tasks finish (
          <code className="rounded bg-muted px-1 text-xs">task.completed</code> /{" "}
          <code className="rounded bg-muted px-1 text-xs">task.failed</code>) and when a
          new exception is opened (
          <code className="rounded bg-muted px-1 text-xs">exception.created</code>
          ). Configure here or on the public{" "}
          <a href="/settings" className="font-medium text-primary underline-offset-2 hover:underline">
            /settings
          </a>{" "}
          page. Each request includes an{" "}
          <code className="rounded bg-muted px-1 text-xs">X-Webhook-Signature</code>{" "}
          HMAC-SHA256 of the raw body (hex, prefixed with{" "}
          <code className="rounded bg-muted px-1 text-xs">sha256=</code>
          ). Keep the URL and signing secret private.
        </p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="webhook-url" className="text-sm font-medium text-foreground">
          Webhook URL
        </label>
        <input
          id="webhook-url"
          name="webhookUrl"
          type="url"
          value={value}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="https://example.com/hooks/actualizer"
          className={cn(fieldClass, "h-10 font-mono text-[13px]")}
          autoComplete="off"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="webhook-secret" className="text-sm font-medium text-foreground">
          Signing secret
        </label>
        <div className="flex gap-2">
          <input
            id="webhook-secret"
            name="webhookSecret"
            readOnly
            value={secret}
            placeholder="Save a non-empty webhook URL to generate a secret"
            className={cn(fieldClass, "h-10 flex-1 font-mono text-[12px] text-muted-foreground")}
            autoComplete="off"
          />
          <button
            type="button"
            className={cn(buttonVariants({ variant: "outline" }), "h-10 shrink-0 px-3")}
            disabled={!secret}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(secret);
                toast.success("Secret copied");
              } catch {
                toast.error("Could not copy");
              }
            }}
          >
            Copy
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          A 32-byte random secret (hex) is created the first time you save a webhook URL. Verify
          payloads with HMAC-SHA256 using the raw JSON body.
        </p>
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={saving} className={cn(buttonVariants())}>
          {saving ? "Saving…" : "Save webhook"}
        </button>
      </div>
    </form>
  );
}
