"use client";

import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const panel = "rounded-lg border border-border/60 bg-card p-4 shadow-xs";
const input =
  "h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

function formatWhen(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ts));
}

function percent(rate: number | null): string {
  if (rate === null) return "—";
  return `${Math.round(rate * 100)}%`;
}

export function CalendlyStudio({ webhookUrl }: { webhookUrl: string }) {
  const check = useAction(api.calendlyActions.checkCalendlySetup);
  const syncTypes = useAction(api.calendlyActions.syncEventTypes);
  const syncEvents = useAction(api.calendlyActions.syncScheduledEvents);
  const createLink = useAction(api.calendlyActions.createSingleUseLink);
  const claim = useMutation(api.virtualWorker.claimCalendly);
  const saveSettings = useMutation(api.virtualWorker.save);
  const settings = useQuery(api.virtualWorker.getForCurrent, {});
  const eventTypes = useQuery(api.calendly.listEventTypes, {});
  const bookings = useQuery(api.calendly.listBookings, {});
  const links = useQuery(api.calendly.listLinks, {});
  const [health, setHealth] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(label: string, work: () => Promise<string>) {
    setBusy(label);
    try {
      const message = await work();
      setHealth(message);
      toast.success(message);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Calendly request failed";
      setHealth(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">Calendly</h1>
        <p className="max-w-2xl text-sm leading-snug text-muted-foreground">
          Connect a Calendly personal access token. Bookings are pulled every 5 minutes after you claim this workspace, which works on a free Calendly plan. Webhooks are optional and need a paid plan. Single-use links are created here. Nothing is emailed until you approve a draft on Follow-up calls.
        </p>
      </div>

      <section className={panel}>
        <p className="text-sm font-medium text-foreground">Connection</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {health ?? "Run a health check to see whether the token and signing key are set. The token itself is never shown."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" disabled={busy !== null} onClick={() => void run("check", async () => (await check({})).summary)}>
            {busy === "check" ? "Checking…" : "Check connection"}
          </Button>
          <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void run("claim", async () => {
            await claim({});
            return "This workspace will be polled every 5 minutes. Webhooks stay optional.";
          })}>
            Use this workspace
          </Button>
          <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void run("types", async () => (await syncTypes({})).summary)}>
            Sync event types
          </Button>
          <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void run("events", async () => {
            const result = await syncEvents({});
            return `Stored ${result.stored} invitees from Calendly.`;
          })}>
            Sync scheduled events
          </Button>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {settings?.calendlyPollAt
            ? `Last sync ${formatWhen(settings.calendlyPollAt)} · ${settings.calendlyPollStatus ?? "ok"}. ${settings.calendlyPollDetail ?? ""}`
            : "No poll yet. Claim this workspace and the worker checks Calendly every 5 minutes for new bookings and cancellations."}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          Webhooks are optional. A paid Calendly plan can also push to{" "}
          <span className="font-mono text-foreground">{webhookUrl || "https://<your-deployment>.convex.site/calendly-webhook"}</span>
          . Subscribe to invitee.created, invitee.canceled, and routing_form_submission.created, and set CALENDLY_WEBHOOK_SIGNING_KEY. Unsigned requests are rejected. Routing form submissions are not included in the poll.
        </p>
      </section>

      <section className="grid gap-3">
        <h2 className="text-sm font-semibold text-foreground">Event types</h2>
        {eventTypes === undefined ? (
          <p className="text-sm text-muted-foreground">Loading event types…</p>
        ) : eventTypes.length === 0 ? (
          <p className={cn(panel, "text-sm text-muted-foreground")}>No event types saved yet. Sync after the token is set.</p>
        ) : (
          eventTypes.map((type) => (
            <div key={type._id} className={cn(panel, "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between")}>
              <div>
                <p className="font-medium text-foreground">{type.name}</p>
                <p className="text-sm text-muted-foreground">
                  {type.durationMinutes} min · {type.active ? "active" : "inactive"}
                  {settings?.defaultEventTypeUri === type.calendlyUri ? " · default" : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!settings || busy !== null}
                  onClick={() => {
                    if (!settings) return;
                    void saveSettings({
                      outboundCallsEnabled: settings.outboundCallsEnabled,
                      outreachSendEnabled: settings.outreachSendEnabled,
                      timeZone: settings.timeZone,
                      businessStart: settings.businessStart,
                      businessEnd: settings.businessEnd,
                      callingDays: settings.days,
                      maxAttempts: settings.maxAttempts,
                      retryMinutes: settings.retryMinutes,
                      defaultEventTypeUri: type.calendlyUri,
                      defaultWorkerId: settings.defaultWorkerId ?? undefined,
                      personaName: settings.personaName,
                      playbook: settings.playbook,
                    }).then(() => toast.success("Default event type saved"));
                  }}
                >
                  Make default
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void run(`link-${type._id}`, async () => {
                    const link = await createLink({ eventTypeUri: type.calendlyUri });
                    return link.bookingUrl;
                  })}
                >
                  Single-use link
                </Button>
              </div>
            </div>
          ))
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Bookings</h2>
          {bookings === undefined ? (
            <p className="text-sm text-muted-foreground">Loading bookings…</p>
          ) : bookings.length === 0 ? (
            <p className={cn(panel, "text-sm text-muted-foreground")}>No Calendly bookings stored yet.</p>
          ) : (
            bookings.map((booking) => (
              <div key={booking._id} className={panel}>
                <p className="font-medium text-foreground">{booking.inviteeName}</p>
                <p className="text-sm text-muted-foreground">
                  {booking.eventName} · {booking.status} · {formatWhen(booking.startAt)}
                </p>
              </div>
            ))
          )}
        </div>
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Scheduling links</h2>
          {links === undefined ? (
            <p className="text-sm text-muted-foreground">Loading links…</p>
          ) : links.length === 0 ? (
            <p className={cn(panel, "text-sm text-muted-foreground")}>No links generated yet.</p>
          ) : (
            links.map((link) => (
              <div key={link._id} className={panel}>
                <a href={link.bookingUrl} className="break-all text-sm text-primary underline-offset-2 hover:underline" target="_blank" rel="noreferrer">
                  {link.bookingUrl}
                </a>
                <p className="mt-1 text-sm text-muted-foreground">{formatWhen(link.createdAt)}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

const OUTCOMES = ["no_answer", "voicemail", "failed", "connected", "not_interested", "wants_meeting", "opted_out", "booked"] as const;

export function FollowUpQueuePage() {
  const settings = useQuery(api.virtualWorker.getForCurrent, {});
  const save = useMutation(api.virtualWorker.save);
  const queue = useQuery(api.followUpCalls.listQueue, {});
  const drafts = useQuery(api.followUpCalls.listDrafts, {});
  const inbox = useQuery(api.followUps.listOpen, {});
  const workers = useQuery(api.workers.list, {});
  const approve = useMutation(api.followUpCalls.approve);
  const cancel = useMutation(api.followUpCalls.cancel);
  const recordOutcome = useMutation(api.followUpCalls.recordOutcome);
  const reviewDraft = useMutation(api.followUpCalls.reviewDraft);
  const releasePaused = useMutation(api.followUpCalls.releasePaused);
  const [personaName, setPersonaName] = useState<string | null>(null);
  const [playbook, setPlaybook] = useState<string | null>(null);

  const persona = personaName ?? settings?.personaName ?? "";
  const book = playbook ?? settings?.playbook ?? "";

  async function onSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings) return;
    const form = new FormData(event.currentTarget);
    try {
      await save({
        outboundCallsEnabled: form.get("outboundCallsEnabled") === "on",
        outreachSendEnabled: form.get("outreachSendEnabled") === "on",
        timeZone: String(form.get("timeZone") || settings.timeZone),
        businessStart: String(form.get("businessStart") || settings.businessStart),
        businessEnd: String(form.get("businessEnd") || settings.businessEnd),
        callingDays: settings.days,
        maxAttempts: Number(form.get("maxAttempts") || settings.maxAttempts),
        retryMinutes: settings.retryMinutes,
        defaultEventTypeUri: settings.defaultEventTypeUri ?? undefined,
        defaultWorkerId: (String(form.get("defaultWorkerId") || "") || undefined) as Id<"workers"> | undefined,
        personaName: persona,
        playbook: book,
      });
      toast.success("Worker settings saved. Calls still require FOLLOW_UP_CALLS_ENABLED=1.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save settings");
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">Follow-up calls</h1>
        <p className="max-w-2xl text-sm leading-snug text-muted-foreground">
          The worker queues a call after a missed call, a meeting reminder, a no-show, or a check-in. Every new item waits for approval. Dialing also stays off until the workspace switch is on and FOLLOW_UP_CALLS_ENABLED is exactly 1. Quiet hours before 8:00 and after 21:00 local time are never dialed.
        </p>
      </div>

      <form
        key={settings ? `${settings.timeZone}-${settings.outboundCallsEnabled}-${settings.defaultWorkerId ?? ""}` : "pending"}
        className={cn(panel, "grid gap-3")}
        onSubmit={(event) => void onSave(event)}
      >
        <p className="text-sm font-medium text-foreground">Persona and calling window</p>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input name="outboundCallsEnabled" type="checkbox" defaultChecked={settings?.outboundCallsEnabled === true} key={`calls-${settings?.outboundCallsEnabled}`} />
          Allow approved follow-up calls to dial when the deployment flag is on
        </label>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input name="outreachSendEnabled" type="checkbox" defaultChecked={settings?.outreachSendEnabled === true} key={`send-${settings?.outreachSendEnabled}`} />
          Record that message sending is allowed. This build still does not send email or SMS.
        </label>
        <div className="grid gap-3 md:grid-cols-4">
          <input className={input} name="timeZone" defaultValue={settings?.timeZone ?? "America/New_York"} aria-label="Time zone" />
          <input className={input} name="businessStart" defaultValue={settings?.businessStart ?? "09:00"} aria-label="Business start" />
          <input className={input} name="businessEnd" defaultValue={settings?.businessEnd ?? "17:00"} aria-label="Business end" />
          <input className={input} name="maxAttempts" type="number" min={1} max={5} defaultValue={settings?.maxAttempts ?? 3} aria-label="Max attempts" />
        </div>
        <select className={input} name="defaultWorkerId" defaultValue={settings?.defaultWorkerId ?? ""} aria-label="Voice worker">
          <option value="">No default voice worker</option>
          {(workers ?? []).filter((worker) => worker.type === "voice").map((worker) => (
            <option key={worker._id} value={worker._id}>{worker.name}</option>
          ))}
        </select>
        <input className={input} value={persona} onChange={(event) => setPersonaName(event.target.value)} aria-label="Persona name" />
        <textarea className={cn(input, "min-h-24 py-2")} value={book} onChange={(event) => setPlaybook(event.target.value)} aria-label="Playbook" />
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Save settings</Button>
          <Button type="button" variant="outline" onClick={() => void releasePaused({}).then((result) => toast.success(`Released ${result.released} held calls`))}>
            Release held calls
          </Button>
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">Queue</h2>
        {queue === undefined ? (
          <p className="text-sm text-muted-foreground">Loading the queue…</p>
        ) : queue.length === 0 ? (
          <p className={cn(panel, "text-sm text-muted-foreground")}>No follow-up calls yet. A missed call, a Calendly booking, or a manual schedule will add one.</p>
        ) : (
          queue.map((row) => (
            <div key={row._id} className={panel}>
              <p className="font-medium text-foreground">{row.contactName ?? "Unknown contact"} · {row.reason.replaceAll("_", " ")}</p>
              <p className="text-sm text-muted-foreground">
                {row.status} · due {formatWhen(row.scheduledFor)} · attempts {row.attemptCount}/{row.maxAttempts}
                {row.optedOutCalls ? " · do not call" : ""}
                {row.holdReason ? ` · ${row.holdReason}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {row.status !== "completed" && row.status !== "canceled" && row.status !== "capped" ? (
                  <>
                    <Button type="button" size="sm" onClick={() => void approve({ followUpCallId: row._id })}>Approve</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => void cancel({ followUpCallId: row._id })}>Cancel</Button>
                  </>
                ) : null}
                <select
                  className={cn(input, "w-auto")}
                  defaultValue=""
                  aria-label={`Outcome for ${row.contactName ?? "contact"}`}
                  onChange={(event) => {
                    const outcome = event.target.value;
                    if (!outcome) return;
                    void recordOutcome({ followUpCallId: row._id, outcome }).then(() => toast.success("Outcome saved"));
                    event.target.value = "";
                  }}
                >
                  <option value="">Record outcome</option>
                  {OUTCOMES.map((outcome) => (
                    <option key={outcome} value={outcome}>{outcome.replaceAll("_", " ")}</option>
                  ))}
                </select>
              </div>
            </div>
          ))
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Message drafts</h2>
          <p className="text-sm text-muted-foreground">Approving a draft records your decision. It does not send the email or text.</p>
          {(drafts ?? []).map((draft) => (
            <div key={draft._id} className={panel}>
              <p className="text-sm font-medium text-foreground">{draft.channel} · {draft.status}</p>
              {draft.subject ? <p className="text-sm text-foreground">{draft.subject}</p> : null}
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{draft.body}</p>
              {draft.status === "draft" ? (
                <div className="mt-3 flex gap-2">
                  <Button type="button" size="sm" onClick={() => void reviewDraft({ draftId: draft._id, decision: "approved" })}>Approve</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void reviewDraft({ draftId: draft._id, decision: "rejected" })}>Reject</Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Owner inbox</h2>
          {(inbox ?? []).length === 0 ? (
            <p className={cn(panel, "text-sm text-muted-foreground")}>No open human follow-ups.</p>
          ) : (
            (inbox ?? []).map((item) => (
              <div key={item._id} className={panel}>
                <p className="font-medium text-foreground">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.contactName ?? "No contact"} · due {formatWhen(item.dueAt)}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

export function WorkerAnalyticsPage() {
  const data = useQuery(api.workerAnalytics.summary, {});
  const cards = [
    ["Calls placed", data ? String(data.counts.callsPlaced) : "…"],
    ["Connect rate", data ? percent(data.connectRate) : "…"],
    ["Bookings", data ? String(data.counts.bookingsCreated) : "…"],
    ["Booking rate", data ? percent(data.bookingRate) : "…"],
    ["Follow-ups finished", data ? String(data.counts.followUpsCompleted) : "…"],
    ["Drafts waiting", data ? String(data.counts.draftsWaiting) : "…"],
  ] as const;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">Worker analytics</h1>
        <p className="max-w-2xl text-sm leading-snug text-muted-foreground">
          The last 7 days of calls, Calendly bookings, follow-up outcomes, and the latest daily digest. The digest is stored here. It is not emailed.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value]) => (
          <div key={label} className={panel}>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
          </div>
        ))}
      </div>
      <section className={panel}>
        <p className="text-sm font-medium text-foreground">Daily digest</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{data?.digest ?? "No digest stored yet. One is written each day at 12:05 UTC."}</p>
      </section>
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">Activity</h2>
        {(data?.activity ?? []).length === 0 ? (
          <p className={cn(panel, "text-sm text-muted-foreground")}>No worker activity recorded yet.</p>
        ) : (
          data?.activity.map((row) => (
            <div key={`${row.entity}-${row.entityId}-${row.at}`} className={panel}>
              <p className="text-sm text-foreground">{row.entity} · {row.action}</p>
              <p className="text-sm text-muted-foreground">{formatWhen(row.at)}</p>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
