"use client";

import { useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import { SettingsWebhookDeliveries } from "@/components/dashboard/SettingsWebhookDeliveries";
import { SettingsWebhookForm } from "@/components/dashboard/SettingsWebhookForm";

/**
 * Outbound webhooks are stored once for the shared demo, not per workspace, so a
 * private workspace cannot save one. Say that plainly instead of showing a form
 * whose Save button fails.
 */
export function SettingsWebhooksSection() {
  const workspace = useQuery(api.workspaces.current, {});

  if (workspace === undefined) {
    return (
      <div className="h-24 animate-pulse rounded-xl border border-border/50 bg-muted/30" />
    );
  }

  if (workspace && !workspace.isDemo) {
    return (
      <div className="rounded-xl border border-border/60 bg-card p-5">
        <h3 className="text-sm font-semibold text-foreground">
          Not available in private workspaces yet
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Webhooks currently work in the shared demo only. Nothing from this
          workspace is sent anywhere. Sign out to try them on the demo data.
        </p>
      </div>
    );
  }

  return (
    <>
      <SettingsWebhookForm />
      <SettingsWebhookDeliveries />
    </>
  );
}
