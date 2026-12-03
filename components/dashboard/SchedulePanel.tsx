"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { CalendarCheck, ListChecks } from "lucide-react";
import { toast } from "sonner";

import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const panel = "rounded-lg border border-border/60 bg-card p-4";

function when(ms: number, timeZone?: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...(timeZone ? { timeZone, timeZoneName: "short" as const } : {}),
  }).format(new Date(ms));
}

/** Google's own "create event" link: opens a pre-filled event for the user to save. */
function googleLink(a: { startAt: number; endAt: number; calendarName: string; contactName: string | null; notes: string | null }) {
  const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: a.contactName ? `${a.calendarName}: ${a.contactName}` : a.calendarName,
    dates: `${stamp(a.startAt)}/${stamp(a.endAt)}`,
    details: a.notes ?? "",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** What is on the calendar and what still needs doing, including what calls arranged. */
export function SchedulePanel() {
  const appointments = useQuery(api.calendars.listUpcomingAppointments, {});
  const followUps = useQuery(api.followUps.listOpen, {});
  const cancel = useMutation(api.calendars.cancelAppointment);
  const complete = useMutation(api.followUps.markComplete);
  // Read the clock once per mount; "overdue" does not need to tick.
  const [now] = useState(() => Date.now());

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className={panel} aria-labelledby="upcoming-h">
        <h2 id="upcoming-h" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <CalendarCheck className="size-4" aria-hidden /> Upcoming appointments
        </h2>
        {appointments === undefined ? (
          <div className="mt-3 h-16 animate-pulse rounded-md bg-muted/40" />
        ) : appointments.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Nothing booked. Appointments appear here when someone uses a booking link or a voice worker agrees a time on a call.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border/50">
            {appointments.map((a) => (
              <li key={a._id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{when(a.startAt, a.timeZone)}</p>
                  <p className="text-sm text-muted-foreground">
                    {a.contactId && a.contactName ? (
                      <Link href={`/dashboard/contacts/${a.contactId}`} className="underline-offset-2 hover:underline">
                        {a.contactName}
                      </Link>
                    ) : (
                      "No contact"
                    )}{" "}
                    · {a.calendarName}
                    {a.bookedByCall ? " · booked on a call" : ""}
                  </p>
                  {a.notes ? <p className="mt-0.5 text-xs text-muted-foreground">{a.notes}</p> : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  <a
                    href={googleLink(a)}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md border border-border/60 px-2 py-1 text-xs text-foreground hover:bg-muted/40"
                  >
                    Add to Google
                  </a>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => void cancel({ appointmentId: a._id }).then(() => toast.success("Appointment canceled"))}
                  >
                    Cancel
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={panel} aria-labelledby="followups-h">
        <h2 id="followups-h" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <ListChecks className="size-4" aria-hidden /> Open follow-ups
        </h2>
        {followUps === undefined ? (
          <div className="mt-3 h-16 animate-pulse rounded-md bg-muted/40" />
        ) : followUps.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            All clear. Follow-ups are added when a call promises a callback or an email is held for review.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border/50">
            {followUps.map((f) => (
              <li key={f._id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm text-foreground">{f.title}</p>
                  <p className={cn("text-xs", f.dueAt < now ? "text-destructive" : "text-muted-foreground")}>
                    {f.dueAt < now ? "Overdue since " : "Due "}
                    {when(f.dueAt)}
                    {f.contactId && f.contactName ? (
                      <>
                        {" · "}
                        <Link href={`/dashboard/contacts/${f.contactId}`} className="underline-offset-2 hover:underline">
                          {f.contactName}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 shrink-0 px-2 text-xs"
                  onClick={() => void complete({ followUpId: f._id }).then(() => toast.success("Marked done"))}
                >
                  Done
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
