"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { DEFAULT_SMS_COMPLIANCE_FOOTER } from "@/lib/complianceSmsKeywords";

const fieldClass = cn(
  "w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm text-foreground",
  "outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
);

export function SettingsComplianceForm() {
  const workspaces = useQuery(api.workspaces.list, {});
  const workspaceId = workspaces?.[0]?._id;
  const workspace = useQuery(
    api.workspaces.getById,
    workspaceId ? { workspaceId } : "skip",
  );
  const setCompliance = useMutation(api.workspaces.setComplianceSettings);

  const [footer, setFooter] = useState("");
  const [a2p, setA2p] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!workspace) return;
    setFooter(
      workspace.smsComplianceFooter ?? DEFAULT_SMS_COMPLIANCE_FOOTER,
    );
    setA2p(workspace.a2p10dlcSelfAttested === true);
  }, [workspace?._id, workspace?.smsComplianceFooter, workspace?.a2p10dlcSelfAttested]);

  async function save() {
    if (!workspaceId) return;
    setSaving(true);
    setMsg(null);
    try {
      await setCompliance({
        workspaceId,
        smsComplianceFooter: footer.trim() || DEFAULT_SMS_COMPLIANCE_FOOTER,
        a2p10dlcSelfAttested: a2p,
      });
      setMsg("Saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  if (!workspaceId) {
    return <p className="text-sm text-muted-foreground">Loading workspace…</p>;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4 text-sm">
        <p className="font-medium text-foreground">A2P 10DLC (US SMS campaigns)</p>
        <p className="mt-1 leading-snug text-muted-foreground">
          Carriers require registration for application-to-person SMS on 10-digit long codes.
          Review Twilio&apos;s guide, register your brand and campaign, then confirm below so
          bulk SMS campaigns can send from this workspace.
        </p>
        <a
          href="https://www.twilio.com/docs/messaging/compliance/a2p-10dlc"
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block text-sm font-medium text-primary underline"
        >
          Twilio: A2P 10DLC overview →
        </a>
        <div className="mt-4 flex items-start gap-3">
          <Switch id="a2p" checked={a2p} onCheckedChange={setA2p} />
          <label htmlFor="a2p" className="space-y-1 text-foreground">
            <span className="text-sm font-medium">
              I have registered my brand and campaigns (self-attestation)
            </span>
            <span className="block text-xs text-muted-foreground">
              Bulk SMS in Campaigns stays blocked until this is enabled.
            </span>
          </label>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium text-muted-foreground" htmlFor="sms-footer">
          SMS footer (added to outbound Telnyx texts)
        </label>
        <input
          id="sms-footer"
          className={fieldClass}
          value={footer}
          onChange={(e) => setFooter(e.target.value)}
          placeholder={DEFAULT_SMS_COMPLIANCE_FOOTER}
        />
        <p className="text-[11px] text-muted-foreground">
          Keep it short. Recommended: &quot;Reply STOP to opt out.&quot; Inbound{" "}
          <code className="rounded bg-muted px-1">STOP</code> /{" "}
          <code className="rounded bg-muted px-1">START</code> are handled via webhooks (
          <code className="rounded bg-muted px-1">/twilio/sms/inbound</code> or{" "}
          <code className="rounded bg-muted px-1">/telnyx/sms/inbound</code> on your Convex HTTP
          URL).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save compliance settings"}
        </Button>
        {msg ? <span className="text-sm text-muted-foreground">{msg}</span> : null}
      </div>
    </div>
  );
}
