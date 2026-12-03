"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { Calendar, CheckCircle2, Clock, ExternalLink, User } from "lucide-react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { getSiteOrigin, SITE_NAME } from "@/lib/site-config";
import { buildGoogleCalendarTemplateUrl } from "@/lib/google-calendar-url";
import { cn } from "@/lib/utils";
import {
  advanceLocalDayStart,
  getZonedParts,
  startOfLocalDayMs,
  type SlotWithOwner,
} from "@/lib/availability";

const DAY_MS = 86_400_000;

function dayKeyFromMs(ms: number, timeZone: string): string {
  const p = getZonedParts(ms, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

function formatDayLabel(dayKey: string, timeZone: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const noon = Date.UTC(y, m - 1, d, 12, 0, 0);
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(noon);
}

function formatSlotTime(startMs: number, endMs: number, timeZone: string): string {
  const o: Intl.DateTimeFormatOptions = {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  };
  const a = new Intl.DateTimeFormat(undefined, o).format(startMs);
  const b = new Intl.DateTimeFormat(undefined, o).format(endMs);
  return `${a} – ${b}`;
}

function formatSlotFull(startMs: number, endMs: number, timeZone: string): string {
  const o: Intl.DateTimeFormatOptions = {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };
  const a = new Intl.DateTimeFormat(undefined, o).format(startMs);
  const tEnd = new Intl.DateTimeFormat(undefined, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(endMs);
  return `${a} – ${tEnd}`;
}

type BookResult = {
  startAt: number;
  endAt: number;
  ownerEmail: string;
  calendarName: string;
};

export function PublicBookingExperience({
  calendarSlug,
  embed,
}: {
  calendarSlug: string;
  embed: boolean;
}) {
  const cal = useQuery(api.calendars.getPublicBySlug, {
    slug: calendarSlug,
  });

  const range = useMemo(() => {
    if (!cal) {
      return null;
    }
    const tz = cal.timezone;
    const now = Date.now();
    const from = startOfLocalDayMs(now, tz);
    const to = from + 30 * DAY_MS;
    return { from, to, tz };
  }, [cal]);

  const slotsRes = useQuery(
    api.calendars.getSlots,
    cal && range
      ? { calendarId: cal._id, from: range.from, to: range.to }
      : "skip",
  );

  const slots = slotsRes?.slots ?? [];

  const slotsByDay = useMemo(() => {
    if (!cal || !range) {
      return new Map<string, SlotWithOwner[]>();
    }
    const m = new Map<string, SlotWithOwner[]>();
    for (const s of slots) {
      const k = dayKeyFromMs(s.start, range.tz);
      const arr = m.get(k) ?? [];
      arr.push(s);
      m.set(k, arr);
    }
    for (const arr of m.values()) {
      arr.sort((a, b) => a.start - b.start);
    }
    return m;
  }, [slots, cal, range]);

  const hostEmailNorm = (cal?.ownerEmail ?? "").trim().toLowerCase();
  const isTeamCalendar = useMemo(
    () => slots.some((s) => s.ownerEmail !== hostEmailNorm),
    [slots, hostEmailNorm],
  );

  const dayKeys = useMemo(() => {
    if (!cal || !range) {
      return [];
    }
    const keys: string[] = [];
    let day0 = startOfLocalDayMs(range.from, range.tz);
    for (let i = 0; i < 30; i++) {
      const d = advanceLocalDayStart(day0, range.tz, i);
      keys.push(dayKeyFromMs(d, range.tz));
    }
    return keys;
  }, [cal, range]);

  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [pickedSlot, setPickedSlot] = useState<{
    start: number;
    end: number;
    ownerEmail: string;
  } | null>(null);

  useEffect(() => {
    if (!cal || selectedDay !== null) {
      return;
    }
    const first = dayKeys.find((dk) => (slotsByDay.get(dk)?.length ?? 0) > 0);
    if (first) {
      setSelectedDay(first);
    }
  }, [cal, dayKeys, slotsByDay, selectedDay]);

  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<BookResult | null>(null);

  const origin = getSiteOrigin();

  async function submitBooking() {
    if (!pickedSlot || !cal) {
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          calendarSlug: cal.slug,
          startAt: pickedSlot.start,
          endAt: pickedSlot.end,
          ownerEmail: pickedSlot.ownerEmail,
          guestName,
          guestEmail,
          guestPhone: guestPhone.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      const data = (await res.json()) as
        | BookResult
        | { error?: string };
      if (!res.ok) {
        throw new Error(
          typeof (data as { error?: string }).error === "string"
            ? (data as { error: string }).error
            : "Booking failed",
        );
      }
      const ok = data as BookResult;
      setDone({
        startAt: ok.startAt,
        endAt: ok.endAt,
        ownerEmail: ok.ownerEmail,
        calendarName: ok.calendarName,
      });
      toast.success("You’re booked");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Booking failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (cal === undefined) {
    return (
      <div className="mx-auto max-w-lg space-y-3 p-6">
        <div className="h-36 animate-pulse rounded-xl bg-muted/50" />
      </div>
    );
  }

  if (cal === null) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center">
        <p className="text-foreground">This scheduling link is invalid or expired.</p>
      </div>
    );
  }

  if (done) {
    const gcalUrl = buildGoogleCalendarTemplateUrl({
      title: `${cal.name} — ${SITE_NAME}`,
      details: `Host: ${done.ownerEmail}\nConfirmation ${origin}/book/${cal.slug}`,
      startMs: done.startAt,
      endMs: done.endAt,
    });
    return (
      <div
        className={cn(
          "mx-auto max-w-lg space-y-6 p-6",
          embed ? "py-4" : "pt-8",
        )}
      >
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              You&apos;re booked
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {formatSlotFull(done.startAt, done.endAt, cal.timezone)}
            </p>
            <p className="mt-2 text-sm text-foreground">
              Questions? Email{" "}
              <a
                className="font-medium text-primary underline"
                href={`mailto:${done.ownerEmail}`}
              >
                {done.ownerEmail}
              </a>
            </p>
          </div>
        </div>
        <a
          href={gcalUrl}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "default", className: "w-full gap-2" })}
        >
          <ExternalLink className="h-4 w-4" />
          Add to Google Calendar
        </a>
        {!embed ? (
          <p className="text-center text-xs text-muted-foreground">
            <Link href="/" className="text-primary hover:underline">
              Back to {SITE_NAME}
            </Link>
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn("mx-auto max-w-2xl px-4 pb-10", embed ? "pt-4" : "pt-8")}
    >
      {!embed ? (
        <header className="mb-8 border-b border-border/50 pb-6">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {SITE_NAME}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            {cal.name}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <User className="h-3.5 w-3.5" />
              {cal.ownerName}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {cal.slotDurationMinutes} min
            </span>
          </p>
        </header>
      ) : (
        <header className="mb-6">
          <h1 className="text-xl font-semibold text-foreground">{cal.name}</h1>
          <p className="text-sm text-muted-foreground">
            {cal.ownerName} · {cal.slotDurationMinutes} min
          </p>
        </header>
      )}

      {!pickedSlot ? (
        <>
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-foreground">
            <Calendar className="h-4 w-4" />
            Pick a date
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-10 md:grid-cols-7">
            {dayKeys.map((dk) => {
              const has = (slotsByDay.get(dk)?.length ?? 0) > 0;
              const sel = selectedDay === dk;
              return (
                <button
                  key={dk}
                  type="button"
                  disabled={!has}
                  onClick={() => setSelectedDay(dk)}
                  className={cn(
                    "rounded-lg border px-1 py-2 text-center text-xs transition-colors sm:text-sm",
                    !has &&
                      "cursor-not-allowed border-transparent text-muted-foreground/50",
                    has &&
                      "border-border/70 bg-card hover:border-primary/50 hover:bg-muted/50",
                    sel && "border-primary bg-primary/15 ring-1 ring-primary/30",
                  )}
                >
                  {formatDayLabel(dk, cal.timezone)}
                </button>
              );
            })}
          </div>

          {selectedDay ? (
            <div className="mt-8">
              <p className="mb-3 text-sm font-medium text-foreground">
                Available times
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {(slotsByDay.get(selectedDay) ?? []).map((s) => (
                  <li key={`${s.start}-${s.ownerEmail}`}>
                    <button
                      type="button"
                      className={buttonVariants({
                        variant: "outline",
                        className: "h-auto w-full justify-start py-3 font-normal",
                      })}
                      onClick={() => setPickedSlot(s)}
                    >
                      <span className="block">
                        {formatSlotTime(s.start, s.end, cal.timezone)}
                      </span>
                      {isTeamCalendar ? (
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {s.ownerEmail}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-6 text-sm text-muted-foreground">
              Select a highlighted date to see open times.
            </p>
          )}
        </>
      ) : (
        <div className="space-y-5">
          <div className="rounded-xl border border-border/60 bg-card p-4">
            <p className="text-sm font-medium text-foreground">Selected time</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatSlotFull(
                pickedSlot.start,
                pickedSlot.end,
                cal.timezone,
              )}
            </p>
            {isTeamCalendar ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Host:{" "}
                <span className="font-medium text-foreground">
                  {pickedSlot.ownerEmail}
                </span>
              </p>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2 h-auto px-0 text-xs text-primary"
              onClick={() => {
                setPickedSlot(null);
              }}
            >
              Choose a different time
            </Button>
          </div>

          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-medium text-foreground">
                Full name
              </span>
              <input
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                autoComplete="name"
                required
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-foreground">Email</span>
              <input
                type="email"
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-foreground">
                Phone <span className="text-muted-foreground">(optional)</span>
              </span>
              <input
                type="tel"
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                autoComplete="tel"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-foreground">
                Notes <span className="text-muted-foreground">(optional)</span>
              </span>
              <textarea
                className="mt-1 min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>

          <Button
            type="button"
            className="w-full"
            disabled={submitting || !guestName.trim() || !guestEmail.trim()}
            onClick={() => void submitBooking()}
          >
            {submitting ? "Booking…" : "Confirm booking"}
          </Button>
        </div>
      )}
    </div>
  );
}
