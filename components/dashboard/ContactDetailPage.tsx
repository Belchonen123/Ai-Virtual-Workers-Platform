"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { buttonVariants } from "@/components/ui/button";

import {
  DashboardEmptyState,
  DetailLoadingSkeleton,
  dashSurface,
} from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

type ContactDetailPageProps = {
  contactId: string;
};

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-96 overflow-auto rounded-md border border-border/60 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function formatWhen(ts: number | undefined): string {
  if (ts === undefined) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

function formatDurationMs(ms: number | undefined): string {
  if (ms === undefined) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export function ContactDetailPage({ contactId }: ContactDetailPageProps) {
  const data = useQuery(
    api.contacts.detail,
    contactId ? { contactId: contactId as Id<"contacts"> } : "skip",
  );

  if (data === undefined) {
    return <DetailLoadingSkeleton />;
  }

  if (data === null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/dashboard/contacts"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          ← Contacts
        </Link>
        <DashboardEmptyState
          title="Contact not found"
          description="This record may have been removed or the link is invalid."
        />
      </div>
    );
  }

  const { contact, timeline } = data;

  return (
    <div className="mx-auto max-w-4xl space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      <Link
        href="/dashboard/contacts"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
      >
        ← Contacts
      </Link>

      <header className="space-y-2.5 border-b border-border/60 pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-2xl">
          {contact.displayName}
        </h1>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          {contact.phone ? (
            <a
              href={`tel:${contact.phone.replace(/\s+/g, "")}`}
              className="text-foreground underline-offset-4 hover:text-primary hover:underline"
            >
              {contact.phone}
            </a>
          ) : (
            <span>Phone · —</span>
          )}
          {contact.email ? (
            <a
              href={`mailto:${contact.email}`}
              className="text-foreground underline-offset-4 hover:text-primary hover:underline"
            >
              {contact.email}
            </a>
          ) : (
            <span>Email · —</span>
          )}
          {contact.jobTitle ? (
            <span className="text-foreground">{contact.jobTitle}</span>
          ) : null}
          {contact.leadStage ? (
            <span className="rounded-md border border-border/60 bg-muted/25 px-2 py-0.5 text-[12px] text-foreground">
              {contact.leadStage}
            </span>
          ) : null}
        </div>
        {contact.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {contact.tags.map((tag, i) => (
              <span
                key={`${tag}-${i}`}
                className="rounded-md border border-border/50 bg-background px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
        {contact.notes ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            {contact.notes}
          </p>
        ) : null}
      </header>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold tracking-tight text-foreground">
          All interactions
        </h2>
        <p className="text-sm leading-snug text-muted-foreground">
          Every call and every captured payload from any task, newest first.
        </p>

        {timeline.length === 0 ? (
          <DashboardEmptyState
            title="No interactions yet"
            description="Link call logs and captured data to this contact to build a full history."
          />
        ) : (
          <ul className="space-y-3">
            {timeline.map((item) =>
              item.interaction === "call" ? (
                <li
                  key={`call-${item.id}`}
                  className={cn(
                    "rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
                    dashSurface,
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Call</span>
                    <span className="text-foreground/70">·</span>
                    <span className="capitalize text-foreground">
                      {item.direction}
                    </span>
                    <span className="text-foreground/70">·</span>
                    <span className="tabular-nums text-foreground">
                      {formatWhen(item.at)}
                    </span>
                  </div>
                  <div className="mt-3 grid gap-2 text-[13px] sm:grid-cols-2">
                    <p>
                      <span className="text-muted-foreground">From </span>
                      <span className="font-medium text-foreground">
                        {item.fromNumber}
                      </span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">To </span>
                      <span className="font-medium text-foreground">
                        {item.toNumber}
                      </span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">Disposition </span>
                      <span className="font-medium text-foreground">
                        {item.disposition}
                      </span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">Duration </span>
                      <span className="font-medium text-foreground">
                        {formatDurationMs(item.durationMs)}
                      </span>
                    </p>
                  </div>
                  {item.summary ? (
                    <p className="mt-3 text-sm leading-relaxed text-foreground">
                      {item.summary}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground">
                    {item.workerId && item.workerName ? (
                      <span>
                        Worker{" "}
                        <Link
                          href={`/dashboard/workers/${item.workerId}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          {item.workerName}
                        </Link>
                      </span>
                    ) : (
                      <span>Worker —</span>
                    )}
                    {item.taskId ? (
                      <span className="font-mono text-[11px] text-foreground/80" title={item.taskId}>
                        Task {item.taskId}
                      </span>
                    ) : null}
                    {item.recordingUrl ? (
                      <a
                        href={item.recordingUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        Recording
                      </a>
                    ) : null}
                  </div>
                </li>
              ) : (
                <li
                  key={`captured-${item.id}`}
                  className={cn(
                    "rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
                    dashSurface,
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Captured</span>
                    <span className="text-foreground/70">·</span>
                    <span className="text-foreground">{item.kind}</span>
                    <span className="text-foreground/70">·</span>
                    <span className="tabular-nums text-foreground">
                      {formatWhen(item.at)}
                    </span>
                  </div>
                  {item.label ? (
                    <p className="mt-2 text-sm font-medium text-foreground">
                      {item.label}
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground">
                    {item.workerId && item.workerName ? (
                      <span>
                        Worker{" "}
                        <Link
                          href={`/dashboard/workers/${item.workerId}`}
                          className="font-medium text-primary underline-offset-2 hover:underline"
                        >
                          {item.workerName}
                        </Link>
                      </span>
                    ) : (
                      <span>Worker —</span>
                    )}
                    {item.taskId ? (
                      <span className="font-mono text-[11px] text-foreground/80" title={item.taskId}>
                        Task {item.taskId}
                      </span>
                    ) : null}
                    {item.sourceUrl ? (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        Source URL
                      </a>
                    ) : null}
                  </div>
                  <div className="mt-3">
                    <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Payload (all fields)
                    </p>
                    <JsonBlock value={item.payload} />
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
      </section>
    </div>
  );
}
