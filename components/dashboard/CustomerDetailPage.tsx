"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";
import { CallDispositionBadge } from "@/components/dashboard/CallDispositionBadge";
import { LeadStageBadge } from "@/components/dashboard/LeadStageBadge";
import { CrmAuditHistorySection } from "@/components/dashboard/CrmAuditHistorySection";
import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

const notesFieldClass = cn(
  "w-full min-h-[120px] resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow]",
  "placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
  "disabled:cursor-not-allowed disabled:opacity-50",
);

type Props = { customerId: string };

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "contacts", label: "Contacts" },
  { id: "activity", label: "Activity" },
  { id: "settings", label: "Settings" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

function statusPill(status: string) {
  const s = status.toLowerCase().trim();
  const base =
    "inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize leading-tight";

  if (s === "active") {
    return (
      <span
        className={cn(
          base,
          "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
        )}
      >
        {status}
      </span>
    );
  }
  if (s === "churned") {
    return (
      <span
        className={cn(
          base,
          "bg-amber-500/15 text-amber-900 dark:text-amber-200",
        )}
      >
        {status}
      </span>
    );
  }
  if (s === "archived") {
    return (
      <span
        className={cn(
          base,
          "bg-muted text-muted-foreground ring-1 ring-border/60",
        )}
      >
        {status}
      </span>
    );
  }
  return (
    <span
      className={cn(
        base,
        "bg-sky-500/15 text-sky-900 dark:text-sky-200",
      )}
    >
      {status}
    </span>
  );
}

function planTierBadge(tier: string | undefined) {
  if (!tier?.trim()) return null;
  return (
    <span className="inline-flex items-center rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground">
      {tier}
    </span>
  );
}

function activityKindLabel(
  kind: "call" | "capture" | "exception",
): "Call" | "Data captured" | "Exception" {
  if (kind === "call") return "Call";
  if (kind === "capture") return "Data captured";
  return "Exception";
}

function activityBodyText(
  item:
    | {
        kind: "call";
        direction: string;
        fromNumber: string;
        toNumber: string;
        disposition: string;
        summary: string | null;
      }
    | { kind: "capture"; captureKind: string; label: string | null }
    | {
        kind: "exception";
        title: string;
        severity: string;
        status: string;
    },
): string {
  if (item.kind === "call") {
    const parts = [
      `${item.direction} call`,
      `${item.fromNumber} → ${item.toNumber}`,
    ];
    if (item.summary?.trim()) {
      parts.push(item.summary.trim());
    }
    return parts.join(" · ");
  }
  if (item.kind === "capture") {
    return [item.label?.trim() || null, item.captureKind].filter(Boolean).join(" · ");
  }
  return `${item.title} · ${item.severity} · ${item.status}`;
}

export function CustomerDetailPage({ customerId }: Props) {
  const baseId = useId();
  const [tab, setTab] = useState<TabId>("overview");
  const data = useQuery(
    api.customers.detail,
    customerId ? { customerId: customerId as Id<"customers"> } : "skip",
  );
  const leadStages = useQuery(api.leadStages.list);

  const update = useMutation(api.customers.update);
  const archive = useMutation(api.customers.archive);

  const [overviewNotesDraft, setOverviewNotesDraft] = useState("");
  const [overviewSaving, setOverviewSaving] = useState(false);

  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [industry, setIndustry] = useState("");
  const [status, setStatus] = useState("");
  const [planTier, setPlanTier] = useState("");
  const [notes, setNotes] = useState("");
  const [externalId, setExternalId] = useState("");
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    if (!data?.customer) return;
    const c = data.customer;
    setName(c.name);
    setDomain(c.domain ?? "");
    setIndustry(c.industry ?? "");
    setStatus(c.status);
    setPlanTier(c.planTier ?? "");
    setNotes(c.notes ?? "");
    setExternalId(c.externalId ?? "");
    setOverviewNotesDraft(c.notes ?? "");
  }, [customerId, data?.customer?._id, data?.customer?.updatedAt]);

  const overviewNotesSaved = data?.customer?.notes ?? "";
  const overviewDirty =
    overviewNotesDraft !== (overviewNotesSaved ?? "");

  const isArchived =
    (data?.customer?.status ?? "").toLowerCase().trim() === "archived";

  if (data === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (data === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/dashboard/customers"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Customers
        </Link>
        <DashboardEmptyState
          title="Customer not found"
          description="This record may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const { customer, stats, contacts, activity } = data;
  const cid = customer._id;

  const statCards: {
    label: string;
    value: number;
    danger?: boolean;
  }[] = [
    { label: "Contacts", value: stats.contactCount },
    { label: "Calls", value: stats.callCount },
    { label: "Captured records", value: stats.capturedCount },
    {
      label: "Open exceptions",
      value: stats.openExceptions,
      danger: stats.openExceptions > 0,
    },
  ];

  async function saveOverviewNotes() {
    setOverviewSaving(true);
    try {
      await update({
        customerId: cid,
        notes: overviewNotesDraft.trim() || undefined,
      });
    } finally {
      setOverviewSaving(false);
    }
  }

  function discardOverviewNotes() {
    setOverviewNotesDraft(customer.notes ?? "");
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await update({
        customerId: cid,
        name: name.trim(),
        domain: domain.trim() || undefined,
        industry: industry.trim() || undefined,
        status: status.trim() || "prospect",
        planTier: planTier.trim() || undefined,
        notes: notes.trim() || undefined,
        externalId: externalId.trim() || undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function doArchive() {
    if (!confirm("Archive this customer? Linked records stay in place; you can set status back in Settings if needed.")) {
      return;
    }
    setArchiving(true);
    try {
      await archive({ customerId: cid });
    } finally {
      setArchiving(false);
    }
  }

  const subtitleParts = [customer.industry, customer.domain].filter(
    (x): x is string => Boolean(x && String(x).trim()),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <Link
        href="/dashboard/customers"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      >
        ← Customers
      </Link>

      <header className="flex flex-col gap-4 border-b border-border/60 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
              {customer.name}
            </h1>
            {statusPill(customer.status)}
            {planTierBadge(customer.planTier)}
          </div>
          {subtitleParts.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              {subtitleParts.join(" · ")}
            </p>
          ) : null}
        </div>
        {!isArchived ? (
          <button
            type="button"
            disabled={archiving}
            className={cn(buttonVariants({ variant: "outline" }), "shrink-0")}
            onClick={() => void doArchive()}
          >
            {archiving ? "Archiving…" : "Archive"}
          </button>
        ) : null}
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className={cn(
              "rounded-lg border border-border/60 bg-card px-4 py-3 shadow-xs",
              dashSurface,
            )}
          >
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              {card.label}
            </p>
            <p
              className={cn(
                "mt-1 tabular-nums text-2xl font-semibold text-foreground",
                card.danger && "text-destructive",
              )}
            >
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <CrmAuditHistorySection entity="customer" entityId={customerId} />

      <div
        role="tablist"
        aria-label="Customer sections"
        className="flex flex-wrap gap-1 border-b border-border/60"
      >
        {TABS.map((t) => {
          const selected = tab === t.id;
          const count =
            t.id === "contacts"
              ? contacts.length
              : t.id === "activity"
                ? stats.activityTotalCount
                : null;
          const label =
            count != null ? `${t.label} (${count})` : t.label;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(t.id)}
              className={cn(
                "relative -mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors duration-200",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                selected
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      {tab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-3">
            <h2 className="text-sm font-medium text-foreground">Notes</h2>
            <textarea
              id={`${baseId}-overview-notes`}
              value={overviewNotesDraft}
              onChange={(e) => setOverviewNotesDraft(e.target.value)}
              className={notesFieldClass}
              placeholder="Context for your team — strategy, escalation history, buying signals…"
              disabled={overviewSaving}
              aria-label="Customer notes"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!overviewDirty || overviewSaving}
                className={cn(buttonVariants())}
                onClick={() => void saveOverviewNotes()}
              >
                {overviewSaving ? "Saving…" : "Save notes"}
              </button>
              <button
                type="button"
                disabled={!overviewDirty || overviewSaving}
                className={cn(buttonVariants({ variant: "outline" }))}
                onClick={discardOverviewNotes}
              >
                Discard
              </button>
            </div>
          </div>
          <div
            className={cn(
              "rounded-xl border border-border/60 bg-muted/15 p-4 lg:col-span-2",
              dashSurface,
            )}
          >
            <h2 className="text-sm font-medium text-foreground">Details</h2>
            <dl className="mt-3 grid gap-3 text-sm">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Domain
                </dt>
                <dd className="mt-0.5 break-all text-foreground">
                  {customer.domain?.trim() ? customer.domain : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Industry
                </dt>
                <dd className="mt-0.5 text-foreground">
                  {customer.industry?.trim() ? customer.industry : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Plan tier
                </dt>
                <dd className="mt-0.5 text-foreground">
                  {customer.planTier?.trim() ? customer.planTier : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  External ID
                </dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-foreground">
                  {customer.externalId?.trim() ? customer.externalId : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Created
                </dt>
                <dd className="mt-0.5 tabular-nums text-foreground">
                  {formatWhen(customer.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Updated
                </dt>
                <dd className="mt-0.5 tabular-nums text-foreground">
                  {formatWhen(customer.updatedAt)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : null}

      {tab === "contacts" ? (
        contacts.length === 0 ? (
          <DashboardEmptyState
            className="py-8"
            title="No linked contacts"
            description="Link contacts to this customer from Convex or future contact tools."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border/60">
            <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border/60 bg-muted/30">
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Name
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Title
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Email
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Phone
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                    Lead stage
                  </th>
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => (
                  <tr
                    key={c._id}
                    className="border-b border-border/40 last:border-b-0"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/contacts/${c._id}`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {c.displayName}
                      </Link>
                    </td>
                    <td className="max-w-[160px] truncate px-4 py-3 text-muted-foreground">
                      {c.jobTitle?.trim() || "—"}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground">
                      {c.email?.trim() ? (
                        <a
                          href={`mailto:${c.email}`}
                          className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                          title={c.email}
                        >
                          {c.email}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {c.phone?.trim() ? (
                        <a
                          href={`tel:${c.phone.replace(/\s+/g, "")}`}
                          className="text-foreground underline-offset-4 hover:text-primary hover:underline"
                        >
                          {c.phone}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <LeadStageBadge
                        stageKey={c.leadStage?.trim() || null}
                        stages={leadStages ?? []}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {tab === "activity" ? (
        activity.length === 0 ? (
          <DashboardEmptyState
            className="py-8"
            title="No activity yet"
            description="Calls, captured data, and exceptions linked to this customer will show here."
          />
        ) : (
          <ul className="space-y-2">
            {activity.map((item) => {
              const kind = activityKindLabel(item.kind);
              const body = activityBodyText(item);
              const worker = item.workerName?.trim() || null;
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  className="rounded-lg border border-border/50 bg-card px-4 py-3 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{kind}</span>
                      {item.kind === "call" ? (
                        <CallDispositionBadge disposition={item.disposition} />
                      ) : null}
                    </div>
                    <span className="tabular-nums text-xs text-muted-foreground">
                      {formatWhen(item.at)}
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">
                    {body}
                  </p>
                  {worker ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Worker · {worker}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )
      ) : null}

      {tab === "settings" ? (
        <form
          onSubmit={saveSettings}
          className="max-w-xl space-y-4 rounded-xl border border-border/60 bg-card p-5"
        >
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-name`}>
              Name
            </label>
            <input
              id={`${baseId}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={cn(fieldClass, "h-9")}
              required
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-domain`}>
              Domain
            </label>
            <input
              id={`${baseId}-domain`}
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className={cn(fieldClass, "h-9")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-industry`}>
              Industry
            </label>
            <input
              id={`${baseId}-industry`}
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              className={cn(fieldClass, "h-9")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-status`}>
              Status
            </label>
            <select
              id={`${baseId}-status`}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={cn(fieldClass, "h-9")}
            >
              <option value="prospect">Prospect</option>
              <option value="active">Active</option>
              <option value="churned">Churned</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-plan`}>
              Plan tier
            </label>
            <input
              id={`${baseId}-plan`}
              value={planTier}
              onChange={(e) => setPlanTier(e.target.value)}
              className={cn(fieldClass, "h-9")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-ext`}>
              External ID
            </label>
            <input
              id={`${baseId}-ext`}
              value={externalId}
              onChange={(e) => setExternalId(e.target.value)}
              className={cn(fieldClass, "h-9 font-mono text-xs")}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`${baseId}-notes`}>
              Notes
            </label>
            <textarea
              id={`${baseId}-notes`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              className={cn(fieldClass, "min-h-[96px] resize-y")}
            />
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="submit" disabled={saving} className={cn(buttonVariants())}>
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
