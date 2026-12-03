"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function deliveryStatus(d: {
  succeededAt?: number;
  abandonedAt?: number;
  nextAttemptAt?: number;
}): string {
  if (d.succeededAt != null) {
    return "Delivered";
  }
  if (d.abandonedAt != null) {
    return "Abandoned";
  }
  if (d.nextAttemptAt != null && d.nextAttemptAt > Date.now()) {
    return "Retry scheduled";
  }
  return "Pending";
}

function formatShortUrl(url: string, max = 48): string {
  if (url.length <= max) {
    return url;
  }
  return `${url.slice(0, max - 1)}…`;
}

export function SettingsWebhookDeliveries() {
  const rows = useQuery(api.webhookDeliveries.listRecentWebhookDeliveries);
  const replay = useMutation(api.webhookDeliveriesReplay.replayWebhookDelivery);
  const [busyId, setBusyId] = useState<Id<"webhookDeliveries"> | null>(null);

  if (rows === undefined) {
    return (
      <div className="h-40 animate-pulse rounded-xl border border-border/50 bg-muted/30" />
    );
  }

  async function onReplay(id: Id<"webhookDeliveries">) {
    setBusyId(id);
    try {
      await replay({ deliveryId: id });
      toast.success("Replay scheduled");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Replay failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border/60 bg-card p-5">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Webhook deliveries</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Last 50 outbound deliveries. Failed deliveries retry automatically; you can replay after
          fixing the endpoint.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No webhook deliveries yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border/60 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3">Event</th>
                <th className="py-2 pr-3">URL</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">HTTP</th>
                <th className="py-2 pr-3">Attempts</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const status = deliveryStatus(d);
                return (
                  <tr key={d._id} className="border-b border-border/40 last:border-0">
                    <td className="py-2 pr-3 font-mono text-xs text-foreground">{d.event}</td>
                    <td
                      className="max-w-[200px] truncate py-2 pr-3 font-mono text-xs text-muted-foreground"
                      title={d.url}
                    >
                      {formatShortUrl(d.url, 40)}
                    </td>
                    <td className="py-2 pr-3 text-foreground">{status}</td>
                    <td className="py-2 pr-3 font-mono text-xs tabular-nums text-muted-foreground">
                      {d.lastStatusCode != null ? d.lastStatusCode : "—"}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                      {d.attemptCount}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        disabled={busyId === d._id}
                        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                        onClick={() => onReplay(d._id)}
                      >
                        {busyId === d._id ? "…" : "Replay"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
