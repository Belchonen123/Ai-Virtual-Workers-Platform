"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  CalendarPlus,
  ExternalLink,
  FileText,
  GitBranch,
  Mail,
  Megaphone,
  Plus,
  RefreshCw,
  Tags,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FunnelStage =
  | { kind: "call_ended"; dispositions?: string[] }
  | { kind: "appointment_booked" }
  | { kind: "deal_won"; stageContains?: string };

const panel =
  "rounded-lg border border-border/60 bg-card p-4 shadow-xs";
const input =
  "h-9 rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30";
const textarea =
  "min-h-24 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

function formatDate(ts?: number | null) {
  if (!ts) return "Never";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ts));
}

function slugify(raw: string) {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function Header({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          {title}
        </h1>
        <p className="max-w-2xl text-sm leading-snug text-muted-foreground">
          {description}
        </p>
      </div>
      {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border/70 bg-muted/15 p-8 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function FunnelReportPage() {
  const queryArgs = useMemo(() => {
    const toMs = Date.now();
    const stages: FunnelStage[] = [
      { kind: "call_ended", dispositions: ["completed", "booked"] },
      { kind: "appointment_booked" },
      { kind: "deal_won", stageContains: "won" },
    ];
    return {
      fromMs: toMs - 30 * 86400000,
      toMs,
      stages,
    };
  }, []);
  const data = useQuery(api.reports.funnel, queryArgs);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header
        title="Funnel"
        description="Track the last 30 days from new contacts through calls, bookings, and won deals."
      />
      <div className={panel}>
        {data === undefined ? (
          <p className="text-sm text-muted-foreground">Loading funnel...</p>
        ) : !data ? (
          <Empty>No default workspace found.</Empty>
        ) : (
          <div className="grid gap-3 md:grid-cols-4">
            {data.stages.map((stage) => (
              <div
                key={stage.key}
                className="rounded-md border border-border/50 bg-muted/10 p-3"
              >
                <p className="text-xs font-medium text-muted-foreground">
                  {stage.label}
                </p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                  {stage.count}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {stage.pctOfStart == null ? "Start" : `${stage.pctOfStart}% of start`}
                </p>
                {stage.dropoffFromPrevious > 0 ? (
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                    {stage.dropoffFromPrevious} dropped from previous
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function SourceReportPage() {
  const queryArgs = useMemo(() => {
    const toMs = Date.now();
    return {
      fromMs: toMs - 30 * 86400000,
      toMs,
      groupBy: "firstSeenSource" as const,
    };
  }, []);
  const data = useQuery(api.reports.sourceAttribution, queryArgs);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header
        title="Sources"
        description="Compare lead sources by contacts, completed calls, bookings, and won revenue."
      />
      <div className={panel}>
        {data === undefined ? (
          <p className="text-sm text-muted-foreground">Loading sources...</p>
        ) : !data ? (
          <Empty>No default workspace found.</Empty>
        ) : data.rows.length === 0 ? (
          <Empty>No source data in the last 30 days.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-2">Source</th>
                  <th>Contacts</th>
                  <th>Calls</th>
                  <th>Booked</th>
                  <th>Won deals</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.source} className="border-t border-border/50">
                    <td className="py-3 font-medium text-foreground">{row.source}</td>
                    <td>{row.contacts}</td>
                    <td>{row.callsEnded}</td>
                    <td>{row.booked}</td>
                    <td>{row.wonDeals}</td>
                    <td>${Math.round(row.wonValue).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function WorkflowsPage() {
  const workflowRows = useQuery(api.workflows.listWithStats, {});
  const setEnabled = useMutation(api.workflows.setEnabled);
  const workflows = useMemo(
    () =>
      workflowRows?.filter((wf) => {
        const trigger = wf.trigger as Record<string, unknown>;
        return trigger.sequence !== true;
      }),
    [workflowRows],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header
        title="Workflows"
        description="Automations that react to CRM, call, booking, and messaging events."
        action={
          <Link href="/dashboard/workflows/new" className={cn(buttonVariants({ size: "sm" }), "gap-2")}>
            <Plus className="size-4" />
            New workflow
          </Link>
        }
      />
      <div className="grid gap-3">
        {workflowRows === undefined || workflows === undefined ? (
          <p className="text-sm text-muted-foreground">Loading workflows...</p>
        ) : workflows.length === 0 ? (
          <Empty>Create your first workflow to automate follow-ups.</Empty>
        ) : (
          workflows.map((wf) => (
            <div key={wf._id} className={cn(panel, "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between")}>
              <div>
                <p className="font-medium text-foreground">{wf.name}</p>
                <p className="text-sm text-muted-foreground">
                  {wf.description || "No description"} · {wf.runsLast7d} runs in 7d · last {formatDate(wf.lastTriggeredAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={wf.enabled ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => void setEnabled({ workflowId: wf._id, enabled: !wf.enabled })}
                >
                  {wf.enabled ? "Enabled" : "Disabled"}
                </Button>
                <Link href={`/dashboard/workflows/${wf._id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Edit
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function SequencesPage() {
  const rows = useQuery(api.sequences.listForDefaultWorkspace, {});
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header
        title="Sequences"
        description="Tag-triggered drip flows for SMS and email follow-up."
        action={
          <Link href="/dashboard/sequences/new" className={cn(buttonVariants({ size: "sm" }), "gap-2")}>
            <Plus className="size-4" />
            New sequence
          </Link>
        }
      />
      <div className="grid gap-3">
        {rows === undefined ? (
          <p className="text-sm text-muted-foreground">Loading sequences...</p>
        ) : rows.length === 0 ? (
          <Empty>No sequences yet. Create one to enroll contacts when a tag is added.</Empty>
        ) : (
          rows.map((row) => (
            <Link key={row._id} href={`/dashboard/sequences/${row._id}`} className={cn(panel, "block hover:border-primary/40")}>
              <p className="font-medium text-foreground">{row.name}</p>
              <p className="text-sm text-muted-foreground">{row.description || "Tag-triggered sequence"} · updated {formatDate(row.updatedAt)}</p>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}

export function CalendarsPage() {
  const calendars = useQuery(api.calendars.listForDefaultWorkspace, {});
  const create = useMutation(api.calendars.create);
  const update = useMutation(api.calendars.update);
  const [name, setName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [googleFor, setGoogleFor] = useState<Id<"calendars"> | null>(null);
  const [googleEmail, setGoogleEmail] = useState("");
  const [googleCalendarId, setGoogleCalendarId] = useState("primary");

  async function onCreate() {
    const n = name.trim();
    const email = ownerEmail.trim();
    if (!n || !email) return toast.error("Calendar name and owner email are required.");
    await create({
      name: n,
      slug: slugify(n),
      ownerName: email.split("@")[0] || "Owner",
      ownerEmail: email,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York",
      slotDurationMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 60,
      maxAdvanceDays: 30,
    });
    setName("");
    setOwnerEmail("");
    toast.success("Calendar created");
  }

  async function connectGoogle(cal: NonNullable<typeof calendars>[number]) {
    await update({
      calendarId: cal._id,
      externalCalendars: [
        ...((cal.externalCalendars as Record<string, unknown>[] | undefined) ?? []).filter(
          (x) => x.provider !== "google",
        ),
        {
          provider: "google",
          accountEmail: googleEmail.trim() || cal.ownerEmail,
          calendarId: googleCalendarId.trim() || "primary",
          connectedAt: Date.now(),
          status: "connected",
        },
      ],
    });
    setGoogleFor(null);
    toast.success("Google calendar connected");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header title="Calendars" description="Create booking calendars, publish booking links, and attach Google calendars for busy-time sync." />
      <div className={cn(panel, "grid gap-3 md:grid-cols-[1fr_1fr_auto]")}>
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Calendar name" />
        <input className={input} value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} placeholder="owner@example.com" />
        <Button type="button" onClick={() => void onCreate()} className="gap-2">
          <CalendarPlus className="size-4" />
          Create
        </Button>
      </div>
      <div className="grid gap-3">
        {calendars === undefined ? (
          <p className="text-sm text-muted-foreground">Loading calendars...</p>
        ) : calendars.length === 0 ? (
          <Empty>No calendars yet. Create one above.</Empty>
        ) : (
          calendars.map((cal) => {
            const google = ((cal.externalCalendars as Record<string, unknown>[] | undefined) ?? []).find(
              (x) => x.provider === "google",
            );
            return (
              <div key={cal._id} className={panel}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="font-medium text-foreground">{cal.name}</p>
                    <p className="text-sm text-muted-foreground">
                      /book/{cal.slug} · {cal.ownerEmail} · {cal.slotDurationMinutes} min
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Google: {google ? `${String(google.accountEmail)} (${String(google.calendarId)})` : "not connected"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/book/${cal.slug}`} target="_blank" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-2")}>
                      <ExternalLink className="size-4" />
                      Booking link
                    </Link>
                    <Button type="button" size="sm" variant="secondary" onClick={() => {
                      setGoogleFor(cal._id);
                      setGoogleEmail(cal.ownerEmail);
                      setGoogleCalendarId("primary");
                    }}>
                      Connect Google
                    </Button>
                  </div>
                </div>
                {googleFor === cal._id ? (
                  <div className="mt-4 grid gap-2 rounded-md border border-border/50 bg-muted/15 p-3 md:grid-cols-[1fr_1fr_auto]">
                    <input className={input} value={googleEmail} onChange={(e) => setGoogleEmail(e.target.value)} placeholder="Google account email" />
                    <input className={input} value={googleCalendarId} onChange={(e) => setGoogleCalendarId(e.target.value)} placeholder="Calendar ID or primary" />
                    <Button type="button" onClick={() => void connectGoogle(cal)}>Save connection</Button>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function TemplatesPage() {
  const templates = useQuery(api.templates.listForDefaultWorkspace, {});
  const create = useMutation(api.templates.create);
  const remove = useMutation(api.templates.remove);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"email" | "sms">("sms");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  async function onCreate() {
    if (!name.trim() || !body.trim()) return toast.error("Name and body are required.");
    await create({
      channel,
      name,
      subject: channel === "email" ? subject || "Following up" : undefined,
      body,
      bodyHtml: channel === "email" ? `<p>${body}</p>` : undefined,
    });
    setName("");
    setSubject("");
    setBody("");
    toast.success("Template saved");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header title="Templates" description="Reusable SMS and email messages with merge-field support." />
      <div className={cn(panel, "grid gap-3")}>
        <div className="grid gap-2 md:grid-cols-[160px_1fr_1fr]">
          <select className={input} value={channel} onChange={(e) => setChannel(e.target.value as "email" | "sms")}>
            <option value="sms">SMS</option>
            <option value="email">Email</option>
          </select>
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Template name" />
          <input className={input} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Email subject" disabled={channel === "sms"} />
        </div>
        <textarea className={textarea} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message body. Try {{contact.displayName}}." />
        <Button type="button" onClick={() => void onCreate()} className="w-fit gap-2">
          <Mail className="size-4" />
          Save template
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {templates?.map((t) => (
          <div key={t._id} className={panel}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium text-foreground">{t.name}</p>
                <p className="text-xs uppercase text-muted-foreground">{t.channel}</p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => void remove({ templateId: t._id })}>
                <Trash2 className="size-4" />
              </Button>
            </div>
            {t.subject ? <p className="mt-2 text-sm font-medium">{t.subject}</p> : null}
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{t.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PagesPage() {
  const pages = useQuery(api.landingPages.listForDefaultWorkspace, {});
  const forms = useQuery(api.forms.listForDefaultWorkspace, {});
  const createPage = useMutation(api.landingPages.create);
  const deletePage = useMutation(api.landingPages.remove);
  const createForm = useMutation(api.forms.create);
  const deleteForm = useMutation(api.forms.remove);
  const [pageTitle, setPageTitle] = useState("");
  const [formName, setFormName] = useState("");

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header title="Pages" description="Hosted landing pages and forms for capture, surveys, and booking funnels." />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={panel}>
          <h2 className="flex items-center gap-2 text-sm font-semibold"><FileText className="size-4" /> Landing pages</h2>
          <div className="mt-3 flex gap-2">
            <input className={cn(input, "min-w-0 flex-1")} value={pageTitle} onChange={(e) => setPageTitle(e.target.value)} placeholder="Page title" />
            <Button type="button" onClick={() => {
              if (!pageTitle.trim()) return;
              void createPage({ title: pageTitle }).then(() => setPageTitle(""));
            }}>Create</Button>
          </div>
          <div className="mt-4 space-y-2">
            {pages?.map((p) => (
              <div key={p._id} className="flex items-center justify-between gap-3 rounded-md border border-border/50 p-3">
                <div>
                  <p className="font-medium">{p.title}</p>
                  <Link href={`/p/${p.slug}`} target="_blank" className="text-xs text-primary hover:underline">/p/{p.slug}</Link>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => void deletePage({ pageId: p._id })}><Trash2 className="size-4" /></Button>
              </div>
            ))}
          </div>
        </section>
        <section className={panel}>
          <h2 className="flex items-center gap-2 text-sm font-semibold"><FileText className="size-4" /> Forms</h2>
          <div className="mt-3 flex gap-2">
            <input className={cn(input, "min-w-0 flex-1")} value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="Form name" />
            <Button type="button" onClick={() => {
              if (!formName.trim()) return;
              void createForm({ name: formName }).then(() => setFormName(""));
            }}>Create</Button>
          </div>
          <div className="mt-4 space-y-2">
            {forms?.map((f) => (
              <div key={f._id} className="flex items-center justify-between gap-3 rounded-md border border-border/50 p-3">
                <div>
                  <p className="font-medium">{f.name}</p>
                  <Link href={`/f/${f.slug}`} target="_blank" className="text-xs text-primary hover:underline">/f/{f.slug}</Link>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => void deleteForm({ formId: f._id })}><Trash2 className="size-4" /></Button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function CampaignsPage() {
  const campaigns = useQuery(api.campaigns.listForDefaultWorkspace, {});
  const templates = useQuery(api.templates.listForDefaultWorkspace, {});
  const create = useMutation(api.campaigns.create);
  const cancel = useMutation(api.campaigns.cancelScheduled);
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState("");
  const selected = useMemo(() => templates?.find((t) => t._id === templateId), [templates, templateId]);

  async function onCreate() {
    if (!name.trim() || !selected) return toast.error("Choose a campaign name and template.");
    await create({
      name,
      channel: selected.channel as "email" | "sms",
      templateId: selected._id,
      audience: { kind: "contact_filter", filter: { logic: "AND", filters: [] } },
      scheduledAt: Date.now() + 5 * 60_000,
    });
    setName("");
    toast.success("Campaign scheduled");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header title="Campaigns" description="Schedule bulk sends to the current contact audience with opt-out safeguards." />
      <div className={cn(panel, "grid gap-3 md:grid-cols-[1fr_1fr_auto]")}>
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Campaign name" />
        <select className={input} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
          <option value="">Choose template</option>
          {templates?.map((t) => <option key={t._id} value={t._id}>{t.name} ({t.channel})</option>)}
        </select>
        <Button type="button" onClick={() => void onCreate()} className="gap-2"><Megaphone className="size-4" /> Schedule</Button>
      </div>
      <div className="grid gap-3">
        {campaigns?.map((c) => (
          <div key={c._id} className={cn(panel, "flex items-center justify-between gap-3")}>
            <div>
              <p className="font-medium">{c.name}</p>
              <p className="text-sm text-muted-foreground">{c.channel} · {c.status} · scheduled {formatDate(c.scheduledAt)}</p>
            </div>
            {c.status === "scheduled" ? <Button type="button" variant="outline" size="sm" onClick={() => void cancel({ campaignId: c._id })}>Cancel</Button> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TagsPage() {
  const tags = useQuery(api.tags.listForDefaultWorkspace, {});
  const update = useMutation(api.tags.updateTagMeta);
  const recompute = useMutation(api.tags.backfillRegistryFromContacts);
  const remove = useMutation(api.tags.deleteTag);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Header
        title="Tags"
        description="Manage contact tags, counts, colors, and CRM segmentation labels."
        action={<Button type="button" variant="outline" size="sm" onClick={() => void recompute({})} className="gap-2"><RefreshCw className="size-4" /> Recompute</Button>}
      />
      <div className="grid gap-3 md:grid-cols-2">
        {tags === undefined ? (
          <p className="text-sm text-muted-foreground">Loading tags...</p>
        ) : tags.length === 0 ? (
          <Empty>No tags yet. Add tags to contacts to populate this list.</Empty>
        ) : tags.map((tag) => (
          <div key={tag._id} className={panel}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 font-medium">
                  <span className="size-3 rounded-full" style={{ backgroundColor: tag.color }} />
                  {tag.label}
                </p>
                <p className="text-sm text-muted-foreground">{tag.contactCount} contacts · {tag.key}</p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => void remove({ key: tag.key })}><Trash2 className="size-4" /></Button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_120px_auto]">
              <input className={input} defaultValue={tag.label} onBlur={(e) => void update({ tagId: tag._id, label: e.target.value })} />
              <input className={input} type="color" defaultValue={tag.color} onBlur={(e) => void update({ tagId: tag._id, color: e.target.value })} />
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Tags className="size-3" /> autosaves</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
