"use client";

import { useEffect, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const controlClass = cn(
  "w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm",
  "text-foreground placeholder:text-muted-foreground shadow-xs",
  "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
);

type DomainRow = {
  id: string;
  name: string;
  status: string;
  region: string;
  capabilities: { sending: string; receiving: string };
};

export function VerifiedEmailSendersSettings() {
  const workspaces = useQuery(api.workspaces.list, {});
  const workspaceId = workspaces?.[0]?._id;
  const workspace = useQuery(
    api.workspaces.getById,
    workspaceId ? { workspaceId } : "skip",
  );

  const setDefaults = useMutation(api.workspaces.setEmailDefaults);
  const listDomains = useAction(api.resend.listDomains);
  const getRecords = useAction(api.resend.getDomainRecords);

  const [domains, setDomains] = useState<DomainRow[] | null>(null);
  const [domainsErr, setDomainsErr] = useState<string | null>(null);
  const [loadingDomains, setLoadingDomains] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [recordsById, setRecordsById] = useState<
    Record<string, { records: unknown[]; name: string; status: string }>
  >({});
  const [recordsLoading, setRecordsLoading] = useState<string | null>(null);
  const [recordsErr, setRecordsErr] = useState<string | null>(null);

  const [defaultFromDraft, setDefaultFromDraft] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const inboundDomain =
    typeof process.env.NEXT_PUBLIC_INBOUND_EMAIL_DOMAIN === "string"
      ? process.env.NEXT_PUBLIC_INBOUND_EMAIL_DOMAIN.trim()
      : "";
  const postmarkWebhookUrl =
    typeof process.env.NEXT_PUBLIC_APP_URL === "string"
      ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/api/webhooks/postmark/inbound`
      : "";

  useEffect(() => {
    if (!workspace) return;
    setDefaultFromDraft(workspace.defaultOutboundEmailFrom ?? "");
  }, [workspace?._id, workspace?.defaultOutboundEmailFrom]);

  async function refreshDomains() {
    setDomainsErr(null);
    setLoadingDomains(true);
    try {
      const rows = await listDomains({});
      setDomains(rows);
    } catch (e) {
      setDomainsErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingDomains(false);
    }
  }

  async function toggleRecords(domainId: string) {
    if (expandedId === domainId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(domainId);
    if (recordsById[domainId]) return;
    setRecordsErr(null);
    setRecordsLoading(domainId);
    try {
      const r = await getRecords({ domainId });
      setRecordsById((prev) => ({
        ...prev,
        [domainId]: { records: r.records as unknown[], name: r.name, status: r.status },
      }));
    } catch (e) {
      setRecordsErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRecordsLoading(null);
    }
  }

  async function saveDefault() {
    if (!workspaceId) return;
    setSaveBusy(true);
    setSaveMsg(null);
    try {
      await setDefaults({
        workspaceId,
        defaultOutboundEmailFrom:
          defaultFromDraft.trim() === "" ? undefined : defaultFromDraft.trim(),
      });
      setSaveMsg("Saved default sender.");
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaveBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Email — verified senders
        </h1>
        <p className="text-sm leading-snug text-muted-foreground">
          Outbound uses{" "}
          <a
            className="text-primary underline-offset-4 hover:underline"
            href="https://resend.com/docs"
            target="_blank"
            rel="noreferrer"
          >
            Resend
          </a>
          . Inbound uses{" "}
          <a
            className="text-primary underline-offset-4 hover:underline"
            href="https://postmarkapp.com/developer/user-guide/inbound/inbound-overview"
            target="_blank"
            rel="noreferrer"
          >
            Postmark Inbound
          </a>{" "}
          (webhook below).
        </p>
      </div>

      <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
        <h2 className="text-sm font-semibold text-foreground">Workspace routing</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Forward or receive mail at{" "}
          <code className="rounded bg-muted px-1 text-xs">
            inbound+&lt;workspace-slug&gt;@{inboundDomain || "your-inbound-domain"}
          </code>
          . Set <code className="rounded bg-muted px-1 text-xs">NEXT_PUBLIC_INBOUND_EMAIL_DOMAIN</code>{" "}
          to the domain you configure in Postmark (must match the mailbox host).
        </p>
        {workspace ? (
          <p className="mt-2 text-sm text-foreground">
            This workspace slug:{" "}
            <code className="rounded bg-muted px-1 font-mono text-xs">{workspace.slug}</code>{" "}
            →{" "}
            <code className="rounded bg-muted px-1 font-mono text-xs">
              inbound+{workspace.slug}@{inboundDomain || "…"}
            </code>
          </p>
        ) : null}
        {postmarkWebhookUrl ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Postmark inbound webhook URL (HTTP Basic auth required):{" "}
            <code className="break-all rounded bg-muted px-1 text-xs">{postmarkWebhookUrl}</code>
          </p>
        ) : null}
      </div>

      <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
        <h2 className="text-sm font-semibold text-foreground">Default From address</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Must be a verified sender in Resend (often{" "}
          <code className="rounded bg-muted px-1 text-xs">notifications@yourdomain.com</code>). Falls
          back to Convex env{" "}
          <code className="rounded bg-muted px-1 text-xs">RESEND_DEFAULT_FROM</code> when empty.
        </p>
        <input
          value={defaultFromDraft}
          onChange={(e) => setDefaultFromDraft(e.target.value)}
          placeholder="hello@verified-domain.com"
          className={cn(controlClass, "mt-3 max-w-md")}
        />
        <button
          type="button"
          disabled={saveBusy || !workspaceId}
          onClick={() => void saveDefault()}
          className={cn(buttonVariants(), "mt-3")}
        >
          {saveBusy ? "Saving…" : "Save default"}
        </button>
        {saveMsg ? (
          <p className="mt-2 text-sm text-muted-foreground">{saveMsg}</p>
        ) : null}
      </div>

      <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">Resend domains</h2>
          <button
            type="button"
            disabled={loadingDomains}
            onClick={() => void refreshDomains()}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            {loadingDomains ? "Loading…" : "Refresh list"}
          </button>
        </div>
        {domainsErr ? (
          <p className="mt-2 text-sm text-destructive">{domainsErr}</p>
        ) : null}
        {!domains?.length && !domainsErr && domains !== null ? (
          <p className="mt-2 text-sm text-muted-foreground">No domains yet.</p>
        ) : null}
        {domains && domains.length > 0 ? (
          <ul className="mt-3 divide-y divide-border/50 rounded-lg border border-border/50">
            {domains.map((d) => (
              <li key={d.id} className="p-3">
                <button
                  type="button"
                  onClick={() => void toggleRecords(d.id)}
                  className="flex w-full items-start justify-between gap-2 text-left"
                >
                  <div>
                    <div className="font-medium text-foreground">{d.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {d.status} · {d.region} · send {d.capabilities.sending} / recv{" "}
                      {d.capabilities.receiving}
                    </div>
                  </div>
                  <span className="text-xs text-primary">
                    {expandedId === d.id ? "Hide DNS" : "DNS records"}
                  </span>
                </button>
                {expandedId === d.id ? (
                  <div className="mt-2 text-sm">
                    {recordsLoading === d.id ? (
                      <p className="text-muted-foreground">Loading records…</p>
                    ) : recordsById[d.id] ? (
                      <pre className="max-h-64 overflow-auto rounded-md bg-muted/40 p-2 text-xs">
                        {JSON.stringify(recordsById[d.id]!.records, null, 2)}
                      </pre>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {recordsErr ? (
          <p className="mt-2 text-sm text-destructive">{recordsErr}</p>
        ) : null}
      </div>
    </div>
  );
}
