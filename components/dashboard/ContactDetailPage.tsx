"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { Button, buttonVariants } from "@/components/ui/button";

import { LeadStagePicker } from "@/components/dashboard/LeadStagePicker";
import { TagPicker } from "@/components/dashboard/TagPicker";
import { NextBestAction } from "@/components/contact/NextBestAction";
import { MessengerDock } from "@/components/messaging/MessengerDock";
import { CrmAuditHistorySection } from "@/components/dashboard/CrmAuditHistorySection";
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

function CapturedTimelinePayload({
  contactId,
  capturedDataId,
  payload,
  payloadPreview,
}: {
  contactId: Id<"contacts">;
  capturedDataId: Id<"capturedData">;
  payload: Record<string, unknown> | null;
  payloadPreview: string | null;
}) {
  const [showFull, setShowFull] = useState(false);
  const fullPayload = useQuery(
    api.contacts.getCapturedDataPayload,
    showFull ? { contactId, capturedDataId } : "skip",
  );

  if (payload !== null) {
    return <JsonBlock value={payload} />;
  }

  return (
    <div className="space-y-2">
      {payloadPreview ? (
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/60 bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-foreground">
          {payloadPreview}
        </pre>
      ) : (
        <p className="text-sm text-muted-foreground">
          Payload omitted (large). Load full payload to inspect.
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="text-xs"
        onClick={() => setShowFull((s) => !s)}
      >
        {showFull ? "Hide full payload" : "Load full payload"}
      </Button>
      {showFull ? (
        fullPayload === undefined ? (
          <div className="h-24 animate-pulse rounded-md bg-muted/40" />
        ) : fullPayload === null ? (
          <p className="text-sm text-destructive">Could not load payload.</p>
        ) : (
          <JsonBlock value={fullPayload} />
        )
      ) : null}
    </div>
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

const NOTES_PAGE_SIZE = 10;

const cfInputClass =
  "w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/45";

type ContactFieldDef = {
  _id: Id<"customFieldDefs">;
  key: string;
  label: string;
  type: string;
  options?: string[];
};

function ContactCustomFieldRow({
  def,
  contactId,
  stored,
  updateContact,
}: {
  def: ContactFieldDef;
  contactId: Id<"contacts">;
  stored: string | undefined;
  updateContact: (args: {
    contactId: Id<"contacts">;
    customFields: Record<string, string>;
  }) => Promise<unknown>;
}) {
  const [val, setVal] = useState(stored ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setVal(stored ?? "");
  }, [stored, def.key]);

  async function commitString(nextRaw: string) {
    const next = nextRaw.trim();
    const prev = (stored ?? "").trim();
    if (next === prev) return;
    setSaving(true);
    try {
      await updateContact({
        contactId,
        customFields: { [def.key]: next },
      });
    } finally {
      setSaving(false);
    }
  }

  async function commitBoolean(checked: boolean) {
    const next = checked ? "true" : "false";
    const prev = stored ?? "";
    if (next === prev) return;
    setVal(next);
    setSaving(true);
    try {
      await updateContact({
        contactId,
        customFields: { [def.key]: next },
      });
    } finally {
      setSaving(false);
    }
  }

  const labelEl = (
    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
      {def.label}
    </span>
  );

  switch (def.type) {
    case "boolean":
      return (
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={val === "true"}
            disabled={saving}
            onChange={(e) => {
              void commitBoolean(e.target.checked);
            }}
            className="size-4 rounded border-border"
          />
          {labelEl}
        </label>
      );
    case "number":
      return (
        <label className="block space-y-1.5">
          {labelEl}
          <input
            type="number"
            value={val}
            disabled={saving}
            onChange={(e) => setVal(e.target.value)}
            onBlur={(e) => {
              const s = e.target.value.trim();
              if (s === "") {
                void commitString("");
                return;
              }
              const n = Number(s);
              if (Number.isNaN(n)) return;
              void commitString(String(n));
            }}
            className={cfInputClass}
          />
        </label>
      );
    case "date":
      return (
        <label className="block space-y-1.5">
          {labelEl}
          <input
            type="date"
            value={val}
            disabled={saving}
            onChange={(e) => setVal(e.target.value)}
            onBlur={() => void commitString(val)}
            className={cfInputClass}
          />
        </label>
      );
    case "email":
      return (
        <label className="block space-y-1.5">
          {labelEl}
          <input
            type="email"
            value={val}
            disabled={saving}
            onChange={(e) => setVal(e.target.value)}
            onBlur={() => void commitString(val)}
            className={cfInputClass}
          />
        </label>
      );
    case "url":
      return (
        <label className="block space-y-1.5">
          {labelEl}
          <input
            type="url"
            value={val}
            disabled={saving}
            onChange={(e) => setVal(e.target.value)}
            onBlur={() => void commitString(val)}
            className={cfInputClass}
          />
        </label>
      );
    case "phone":
      return (
        <label className="block space-y-1.5">
          {labelEl}
          <input
            type="tel"
            value={val}
            disabled={saving}
            onChange={(e) => setVal(e.target.value)}
            onBlur={() => void commitString(val)}
            className={cfInputClass}
          />
        </label>
      );
    case "select":
      return (
        <label className="block space-y-1.5">
          {labelEl}
          <select
            value={val}
            disabled={saving}
            onChange={(e) => {
              const next = e.target.value;
              setVal(next);
              void (async () => {
                setSaving(true);
                try {
                  await updateContact({
                    contactId,
                    customFields: { [def.key]: next },
                  });
                } finally {
                  setSaving(false);
                }
              })();
            }}
            className={cfInputClass}
          >
            <option value="">—</option>
            {(def.options ?? []).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
      );
    default:
      return (
        <label className="block space-y-1.5">
          {labelEl}
          <input
            type="text"
            value={val}
            disabled={saving}
            onChange={(e) => setVal(e.target.value)}
            onBlur={() => void commitString(val)}
            className={cfInputClass}
          />
        </label>
      );
  }
}

function msToDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function PriorityBadge({ priority }: { priority?: string }) {
  const p = (priority ?? "").toLowerCase().trim();
  if (!p) return null;
  const tone =
    p === "high"
      ? "border-destructive/45 bg-destructive/10 text-destructive"
      : p === "low"
        ? "border-border/60 bg-muted/20 text-muted-foreground"
        : "border-border/60 bg-muted/25 text-foreground";
  return (
    <span
      className={cn(
        "rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize",
        tone,
      )}
    >
      {p}
    </span>
  );
}

export function ContactDetailPage({ contactId }: ContactDetailPageProps) {
  const cid = contactId as Id<"contacts">;
  const listArgs = contactId ? { contactId: cid } : "skip";

  const data = useQuery(api.contacts.detail, listArgs);
  const notes = useQuery(api.notes.listForContact, listArgs);
  const followUpsRaw = useQuery(api.followUps.listForContact, listArgs);

  const createNote = useMutation(api.notes.create);
  const createFollowUp = useMutation(api.followUps.create);
  const markFollowUpDone = useMutation(api.followUps.markComplete);
  const contactFieldDefs = useQuery(api.customFieldDefs.list, {
    entity: "contact",
  });
  const leadStages = useQuery(api.leadStages.list);
  const updateContact = useMutation(api.contacts.update);
  const setTags = useMutation(api.contacts.setTags);
  const workspaces = useQuery(api.workspaces.list, {});

  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteBody, setNoteBody] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);

  const [showFollowUpForm, setShowFollowUpForm] = useState(false);
  const [followUpTitle, setFollowUpTitle] = useState("");
  const [followUpDue, setFollowUpDue] = useState("");
  const [followUpPriority, setFollowUpPriority] = useState("");
  const [followUpSaving, setFollowUpSaving] = useState(false);
  const [leadStageSaving, setLeadStageSaving] = useState(false);
  const [tagSaving, setTagSaving] = useState(false);
  const [completingFollowUpId, setCompletingFollowUpId] =
    useState<Id<"followUps"> | null>(null);

  const [composerDraftVersion, setComposerDraftVersion] = useState(0);
  const [aiEmailDraft, setAiEmailDraft] = useState<{
    subject: string;
    htmlBody: string;
  } | null>(null);
  const [aiSmsDraft, setAiSmsDraft] = useState<{ body: string } | null>(null);

  const [notesPage, setNotesPage] = useState(1);

  const pendingFollowUps = useMemo(() => {
    if (!followUpsRaw) return [];
    return followUpsRaw
      .filter((f) => f.completedAt === undefined)
      .slice()
      .sort((a, b) => a.dueAt - b.dueAt);
  }, [followUpsRaw]);

  const sortedNotes = useMemo(() => {
    if (!notes) return [];
    return notes.slice().sort((a, b) => b.createdAt - a.createdAt);
  }, [notes]);

  const notesVisibleCount = notesPage * NOTES_PAGE_SIZE;
  const visibleNotes = sortedNotes.slice(0, notesVisibleCount);
  const hasMoreNotes = sortedNotes.length > visibleNotes.length;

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
  const workspaceId = workspaces?.[0]?._id;

  async function onSaveNote(e: React.FormEvent) {
    e.preventDefault();
    const body = noteBody.trim();
    if (!body || noteSaving) return;
    setNoteSaving(true);
    try {
      await createNote({ contactId: cid, body });
      setNoteBody("");
      setShowNoteForm(false);
      setNotesPage(1);
    } finally {
      setNoteSaving(false);
    }
  }

  function openFollowUpForm(prefillTitle?: string) {
    setShowFollowUpForm(true);
    if (prefillTitle !== undefined) {
      setFollowUpTitle(prefillTitle);
    }
    setFollowUpDue((d) => d || msToDatetimeLocalValue(Date.now() + 86_400_000));
  }

  async function onSaveFollowUp(e: React.FormEvent) {
    e.preventDefault();
    const title = followUpTitle.trim();
    if (!title || followUpSaving) return;
    const dueMs = new Date(followUpDue).getTime();
    if (Number.isNaN(dueMs)) return;
    setFollowUpSaving(true);
    try {
      await createFollowUp({
        contactId: cid,
        title,
        dueAt: dueMs,
        ...(followUpPriority.trim()
          ? { priority: followUpPriority.trim().toLowerCase() }
          : {}),
      });
      setFollowUpTitle("");
      setFollowUpPriority("");
      setFollowUpDue("");
      setShowFollowUpForm(false);
    } finally {
      setFollowUpSaving(false);
    }
  }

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
          {contact.leadScoreLabel ? (
            <span className="text-foreground">
              Score {contact.leadScore ?? "—"} · {contact.leadScoreLabel.replaceAll("_", " ")}
            </span>
          ) : null}
          {contact.optedOutCalls ? (
            <span className="font-medium text-foreground">Do not call</span>
          ) : null}
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Lead stage</span>
            <LeadStagePicker
              value={contact.leadStage}
              stages={leadStages ?? []}
              disabled={leadStageSaving}
              onCommit={async (next) => {
                setLeadStageSaving(true);
                try {
                  await updateContact({
                    contactId: cid,
                    leadStage: next === undefined ? "" : next,
                  });
                } finally {
                  setLeadStageSaving(false);
                }
              }}
            />
          </span>
        </div>
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Tags
            </span>
            <Link
              href="/dashboard/tags"
              className="text-[11px] text-primary underline-offset-2 hover:underline"
            >
              Manage
            </Link>
          </div>
          <TagPicker
            value={contact.tags}
            disabled={tagSaving}
            onChange={async (tags) => {
              setTagSaving(true);
              try {
                await setTags({ contactId: cid, tags });
              } finally {
                setTagSaving(false);
              }
            }}
          />
        </div>
        {contact.notes ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            {contact.notes}
          </p>
        ) : null}
      </header>

      <NextBestAction
        contactId={cid}
        onBumpComposerDraft={() => setComposerDraftVersion((v) => v + 1)}
        onApplyEmail={(d) => setAiEmailDraft(d)}
        onApplySms={(d) => setAiSmsDraft(d)}
        onOpenFollowUp={(title) => {
          openFollowUpForm(title);
        }}
      />

      <CrmAuditHistorySection entity="contact" entityId={contactId} />

      {workspaceId ? (
        <section id="contact-messaging" className="space-y-2">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Send messages
          </h2>
          <p className="text-sm leading-snug text-muted-foreground">
            Use templates from{" "}
            <Link
              href="/dashboard/templates"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Templates
            </Link>
            — merge fields fill from this contact and workspace. Email uses
            Resend; SMS uses Telnyx when configured.
          </p>
          <div
            className={cn(
              "overflow-hidden rounded-lg border border-border/60 bg-card shadow-xs",
              dashSurface,
            )}
          >
            <MessengerDock
              workspaceId={workspaceId}
              contactId={cid}
              channel="email"
              heading="Email (Resend)"
              withTopBorder={false}
              composerDraftVersion={composerDraftVersion}
              draftEmail={aiEmailDraft}
              draftSms={aiSmsDraft}
            />
            <MessengerDock
              workspaceId={workspaceId}
              contactId={cid}
              channel="sms"
              heading="SMS (Telnyx)"
              composerDraftVersion={composerDraftVersion}
              draftEmail={aiEmailDraft}
              draftSms={aiSmsDraft}
            />
          </div>
        </section>
      ) : null}

      {contactFieldDefs && contactFieldDefs.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Custom fields
          </h2>
          <p className="text-sm leading-snug text-muted-foreground">
            Workspace-defined attributes. Manage definitions in{" "}
            <Link
              href="/dashboard/settings/custom-fields"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Settings → Custom fields
            </Link>
            .
          </p>
          <div
            className={cn(
              "space-y-3 rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
              dashSurface,
            )}
          >
            {contactFieldDefs.map((def) => (
              <ContactCustomFieldRow
                key={def._id}
                def={def as ContactFieldDef}
                contactId={cid}
                stored={contact.customFields[def.key]}
                updateContact={updateContact}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section id="contact-followups" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Follow-ups
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              showFollowUpForm ? setShowFollowUpForm(false) : openFollowUpForm()
            }
          >
            {showFollowUpForm ? "Cancel" : "+ Add follow-up"}
          </Button>
        </div>
        <p className="text-sm leading-snug text-muted-foreground">
          Reminders and next steps for this contact.
        </p>

        {showFollowUpForm ? (
          <form
            onSubmit={onSaveFollowUp}
            className={cn(
              "space-y-3 rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
              dashSurface,
            )}
          >
            <label className="block space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Title
              </span>
              <input
                required
                value={followUpTitle}
                onChange={(ev) => setFollowUpTitle(ev.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/45"
                placeholder="Call back about pricing"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Due
              </span>
              <input
                required
                type="datetime-local"
                value={followUpDue}
                onChange={(ev) => setFollowUpDue(ev.target.value)}
                className="w-full max-w-xs rounded-md border border-border/60 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/45"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Priority
              </span>
              <select
                value={followUpPriority}
                onChange={(ev) => setFollowUpPriority(ev.target.value)}
                className="w-full max-w-xs rounded-md border border-border/60 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/45"
              >
                <option value="">—</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <div className="flex gap-2 pt-1">
              <Button type="submit" size="sm" disabled={followUpSaving}>
                {followUpSaving ? "Saving…" : "Save follow-up"}
              </Button>
            </div>
          </form>
        ) : null}

        {followUpsRaw === undefined ? (
          <div
            className={cn(
              "h-24 animate-pulse rounded-lg border border-border/50 bg-muted/20",
              dashSurface,
            )}
          />
        ) : pendingFollowUps.length === 0 ? (
          <DashboardEmptyState
            title="No open follow-ups"
            description="Add a reminder so nothing slips through the cracks."
          />
        ) : (
          <ul className="space-y-2">
            {pendingFollowUps.map((f) => {
              const overdue = f.dueAt < Date.now();
              return (
                <li
                  key={f._id}
                  className={cn(
                    "flex flex-col gap-3 rounded-lg border border-border/60 bg-card p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between",
                    dashSurface,
                    overdue &&
                      "border-amber-500/35 bg-amber-500/[0.06] dark:border-amber-500/25",
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium text-foreground">
                      {f.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                      <span className="tabular-nums text-foreground">
                        Due {formatWhen(f.dueAt)}
                      </span>
                      {overdue ? (
                        <span className="font-medium text-amber-700 dark:text-amber-400">
                          Overdue
                        </span>
                      ) : null}
                      <PriorityBadge priority={f.priority} />
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 self-start sm:self-center"
                    disabled={completingFollowUpId === f._id}
                    onClick={async () => {
                      setCompletingFollowUpId(f._id);
                      try {
                        await markFollowUpDone({ followUpId: f._id });
                      } finally {
                        setCompletingFollowUpId(null);
                      }
                    }}
                  >
                    {completingFollowUpId === f._id ? "…" : "Mark done"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Notes
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowNoteForm((s) => !s)}
          >
            {showNoteForm ? "Cancel" : "+ Add note"}
          </Button>
        </div>
        <p className="text-sm leading-snug text-muted-foreground">
          A running timeline of notes on this contact.
        </p>

        {showNoteForm ? (
          <form
            onSubmit={onSaveNote}
            className={cn(
              "space-y-3 rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
              dashSurface,
            )}
          >
            <label className="block space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Note
              </span>
              <textarea
                required
                rows={5}
                value={noteBody}
                onChange={(ev) => setNoteBody(ev.target.value)}
                className="min-h-[120px] w-full resize-y rounded-md border border-border/60 bg-background px-3 py-2 text-sm leading-relaxed text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/45"
                placeholder="What did you learn? What should the team know?"
              />
            </label>
            <Button type="submit" size="sm" disabled={noteSaving}>
              {noteSaving ? "Saving…" : "Save note"}
            </Button>
          </form>
        ) : null}

        {notes === undefined ? (
          <div
            className={cn(
              "h-32 animate-pulse rounded-lg border border-border/50 bg-muted/20",
              dashSurface,
            )}
          />
        ) : sortedNotes.length === 0 ? (
          <DashboardEmptyState
            title="No notes yet"
            description="Capture context from calls and research so it’s visible to everyone."
          />
        ) : (
          <>
            <ul className="space-y-2">
              {visibleNotes.map((n) => (
                <li
                  key={n._id}
                  className={cn(
                    "rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
                    dashSurface,
                  )}
                >
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
                    <span className="tabular-nums text-foreground">
                      {formatWhen(n.createdAt)}
                    </span>
                    {n.author ? (
                      <>
                        <span className="text-foreground/40">·</span>
                        <span>{n.author}</span>
                      </>
                    ) : null}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {n.body}
                  </p>
                </li>
              ))}
            </ul>
            {hasMoreNotes ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => setNotesPage((p) => p + 1)}
              >
                Load more
              </Button>
            ) : null}
          </>
        )}
      </section>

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
              ) : item.interaction === "captured" ? (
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
                      Payload
                    </p>
                    <CapturedTimelinePayload
                      contactId={cid}
                      capturedDataId={item.id}
                      payload={item.payload}
                      payloadPreview={item.payloadPreview}
                    />
                  </div>
                </li>
              ) : (
                <li
                  key={`${item.interaction}-${item.id}`}
                  className={cn(
                    "rounded-lg border border-border/60 bg-card p-3.5 shadow-xs",
                    dashSurface,
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>{item.interaction === "booking" ? "Booking" : item.interaction === "follow_up" ? "Follow-up" : "Draft"}</span>
                    <span className="text-foreground/70">·</span>
                    <span className="tabular-nums text-foreground">{formatWhen(item.at)}</span>
                  </div>
                  <p className="mt-2 text-sm font-medium text-foreground">{item.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
                </li>
              ),
            )}
          </ul>
        )}
      </section>
    </div>
  );
}
