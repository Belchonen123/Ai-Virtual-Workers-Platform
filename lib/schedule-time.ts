/**
 * Small time-zone helpers for turning "Tuesday at 2pm" from a phone call into a
 * real calendar time. No dependencies: uses Intl only.
 */

export type ZonedClock = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday … 6 = Saturday, in `timeZone`. */
  weekday: number;
};

function partsInZone(ms: number, timeZone: string): Record<string, number> {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  });
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(new Date(ms))) {
    if (p.type === "weekday") {
      out.weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.value);
    } else if (p.type !== "literal") {
      out[p.type] = Number(p.value);
    }
  }
  return out;
}

/** Wall-clock parts of `ms` in `timeZone`, or null when the zone name is not real. */
export function zonedClock(ms: number, timeZone: string): ZonedClock | null {
  if (!isValidTimeZone(timeZone)) return null;
  const p = partsInZone(ms, timeZone);
  if (
    !Number.isFinite(p.year) ||
    !Number.isFinite(p.month) ||
    !Number.isFinite(p.day) ||
    !Number.isFinite(p.hour) ||
    !Number.isFinite(p.minute) ||
    !Number.isFinite(p.weekday)
  ) {
    return null;
  }
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hour: p.hour,
    minute: p.minute,
    weekday: p.weekday,
  };
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** "2026-12-08T14:00" as wall-clock time in `timeZone` → UTC milliseconds, or null if malformed. */
export function zonedLocalToUtcMs(local: string, timeZone: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local.trim());
  if (!m || !isValidTimeZone(timeZone)) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  // Start from the wall time read as UTC, then correct by the zone's offset (twice, for DST edges).
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const p = partsInZone(guess, timeZone);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += wanted - shown;
  }
  return guess;
}

/** "2026-12-03T10:15" for the given instant in `timeZone` (what the model is told "now" is). */
export function utcMsToZonedLocal(ms: number, timeZone: string): string {
  const p = partsInZone(ms, timeZone);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${two(p.month)}-${two(p.day)}T${two(p.hour)}:${two(p.minute)}`;
}

/** "Tue, Dec 8, 2:00 PM EST" */
export function formatInZone(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(ms));
}

/** 9:00 AM on the next weekday after `ms`, in `timeZone`. */
export function nextBusinessMorning(ms: number, timeZone: string): number {
  for (let add = 1; add <= 4; add++) {
    const day = partsInZone(ms + add * 86_400_000, timeZone);
    if (day.weekday === 0 || day.weekday === 6) continue;
    const two = (n: number) => String(n).padStart(2, "0");
    const at = zonedLocalToUtcMs(`${day.year}-${two(day.month)}-${two(day.day)}T09:00`, timeZone);
    if (at !== null) return at;
  }
  return ms + 86_400_000;
}
