/**
 * Calendar availability → bookable slot generation (timezone-aware via Intl).
 */

export type AvailabilityWindow = { start: string; end: string };

export type SlotWithOwner = {
  start: number;
  end: number;
  ownerEmail: string;
};

export type GenerateSlotsInput = {
  from: number;
  to: number;
  timezone: string;
  slotDurationMinutes: number;
  bufferMinutes: number;
  availability: Record<string, AvailabilityWindow[]>;
  minNoticeMinutes: number;
  /** Wall-clock “now” for min-notice; defaults to `Date.now()` */
  nowMs?: number;
  /**
   * Single-host: same availability minus these busy ranges; every slot is tagged with `ownerEmail`.
   */
  ownerEmail?: string;
  busyRanges?: { start: number; end: number }[];
  /**
   * Team / round-robin: union of per-member availability minus **their** busy ranges.
   * Each unique (start, end) is assigned to the pool member with the lowest
   * `appointmentCounts7d` among those free (tie-break: earlier in `pool`).
   */
  roundRobin?: {
    pool: string[];
    busyRangesByOwner: Record<string, { start: number; end: number }[]>;
    appointmentCounts7d: Record<string, number>;
  };
};

const SHORT_DAYS = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
] as const;

function normalizeAvailKey(raw: string): string | null {
  let s = raw.trim().toLowerCase();
  const long: Record<string, string> = {
    monday: "mon",
    tuesday: "tue",
    wednesday: "wed",
    thursday: "thu",
    friday: "fri",
    saturday: "sat",
    sunday: "sun",
  };
  if (long[s]) {
    return long[s];
  }
  if (s.length >= 3) {
    s = s.slice(0, 3);
  }
  return SHORT_DAYS.includes(s as (typeof SHORT_DAYS)[number]) ? s : null;
}

function normalizeAvailability(
  raw: Record<string, AvailabilityWindow[]>,
): Record<string, AvailabilityWindow[]> {
  const out: Record<string, AvailabilityWindow[]> = {};
  for (const [key, windows] of Object.entries(raw)) {
    const nk = normalizeAvailKey(key);
    if (!nk || !Array.isArray(windows)) {
      continue;
    }
    out[nk] = windows;
  }
  return out;
}

/** Intl weekday short → mon | tue | … */
function weekdayShortToKey(short: string): string {
  const s = short.slice(0, 3).toLowerCase();
  const map: Record<string, string> = {
    mon: "mon",
    tue: "tue",
    wed: "wed",
    thu: "thu",
    fri: "fri",
    sat: "sat",
    sun: "sun",
  };
  return map[s] ?? s;
}

export function getZonedParts(ms: number, timeZone: string) {
  const d = new Date(ms);
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = f.formatToParts(d);
  const pick = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? "0";
  return {
    year: Number(pick("year")),
    month: Number(pick("month")),
    day: Number(pick("day")),
    hour: Number(pick("hour")),
    minute: Number(pick("minute")),
    second: Number(pick("second")),
    weekdayShort: pick("weekday"),
  };
}

function compareYMDHM(
  a: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
  },
  b: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
  },
): number {
  if (a.year !== b.year) {
    return a.year - b.year;
  }
  if (a.month !== b.month) {
    return a.month - b.month;
  }
  if (a.day !== b.day) {
    return a.day - b.day;
  }
  if (a.hour !== b.hour) {
    return a.hour - b.hour;
  }
  return a.minute - b.minute;
}

/**
 * UTC instant for a wall-clock time in `timeZone` on the given Y-M-D.
 * Uses binary search on the UTC axis (Intl for verification).
 */
export function zonedLocalWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const target = { year, month, day, hour, minute };
  let lo = Date.UTC(year, month - 1, day, hour, minute) - 48 * 3600 * 1000;
  let hi = Date.UTC(year, month - 1, day, hour, minute) + 48 * 3600 * 1000;
  for (let i = 0; i < 64; i++) {
    const mid = Math.floor((lo + hi) / 2);
    const parts = getZonedParts(mid, timeZone);
    const cmp = compareYMDHM(
      {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        minute: parts.minute,
      },
      target,
    );
    if (cmp === 0) {
      return mid;
    }
    if (cmp < 0) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.floor((lo + hi) / 2);
}

function parseHHMM(s: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) {
    return null;
  }
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { hour, minute };
}

/** Local calendar midnight (00:00) for the day containing `ms`, as UTC ms. */
export function startOfLocalDayMs(ms: number, timeZone: string): number {
  const p = getZonedParts(ms, timeZone);
  return zonedLocalWallTimeToUtc(
    p.year,
    p.month,
    p.day,
    0,
    0,
    timeZone,
  );
}

/** Next calendar day 00:00 in `timeZone` after the local day containing `dayStartMs`. */
export function nextLocalMidnightMs(dayStartMs: number, timeZone: string): number {
  const p = getZonedParts(dayStartMs, timeZone);
  const anchor = zonedLocalWallTimeToUtc(p.year, p.month, p.day, 12, 0, timeZone);
  let probe = anchor + 25 * 3600 * 1000;
  while (getZonedParts(probe, timeZone).day === p.day) {
    probe += 3600 * 1000;
  }
  const p2 = getZonedParts(probe, timeZone);
  return zonedLocalWallTimeToUtc(p2.year, p2.month, p2.day, 0, 0, timeZone);
}

/** `dayStartMs` must be a local midnight from `startOfLocalDayMs`; advance by N calendar days. */
export function advanceLocalDayStart(
  dayStartMs: number,
  timeZone: string,
  days: number,
): number {
  let t = dayStartMs;
  for (let i = 0; i < days; i++) {
    t = nextLocalMidnightMs(t, timeZone);
  }
  return t;
}

function rangesOverlap(
  a0: number,
  a1: number,
  b0: number,
  b1: number,
): boolean {
  return a0 < b1 && a1 > b0;
}

/**
 * Widen busy intervals backward by `bufferMinutes` so nearby slots don't start
 * immediately before an appointment. Trailing buffer (gap after an event) is
 * not applied here so a slot may start when the prior event ends — see P7.2 acceptance.
 */
function expandBusyRanges(
  busy: { start: number; end: number }[],
  bufferMinutes: number,
): { start: number; end: number }[] {
  const pad = bufferMinutes * 60_000;
  return busy.map((b) => ({
    start: b.start - pad,
    end: b.end,
  }));
}

function generateSlotsCore(
  from: number,
  to: number,
  timezone: string,
  slotDurationMinutes: number,
  bufferMinutes: number,
  rawAvail: Record<string, AvailabilityWindow[]>,
  busyRanges: { start: number; end: number }[],
  minNoticeMinutes: number,
  nowMs: number,
): { start: number; end: number }[] {
  if (from >= to || slotDurationMinutes <= 0) {
    return [];
  }

  const slotMs = slotDurationMinutes * 60_000;
  const earliestByNotice = nowMs + minNoticeMinutes * 60_000;
  const effectiveFrom = Math.max(from, earliestByNotice);
  if (effectiveFrom >= to) {
    return [];
  }

  const availability = normalizeAvailability(rawAvail);
  const blocked = expandBusyRanges(busyRanges, bufferMinutes);
  const out: { start: number; end: number }[] = [];

  let dayStart = startOfLocalDayMs(effectiveFrom, timezone);
  const maxDays = 400;
  for (let n = 0; n < maxDays && dayStart < to; n++) {
    const p = getZonedParts(dayStart, timezone);
    const dowKey = weekdayShortToKey(p.weekdayShort);
    const windows = availability[dowKey] ?? [];

    for (const win of windows) {
      const startT = parseHHMM(win.start);
      const endT = parseHHMM(win.end);
      if (!startT || !endT) {
        continue;
      }
      const winStartUtc = zonedLocalWallTimeToUtc(
        p.year,
        p.month,
        p.day,
        startT.hour,
        startT.minute,
        timezone,
      );
      const winEndUtc = zonedLocalWallTimeToUtc(
        p.year,
        p.month,
        p.day,
        endT.hour,
        endT.minute,
        timezone,
      );
      if (winEndUtc <= winStartUtc || winEndUtc - winStartUtc < slotMs) {
        continue;
      }

      for (
        let s = winStartUtc;
        s + slotMs <= winEndUtc;
        s += slotMs
      ) {
        const e = s + slotMs;
        if (s < effectiveFrom || s >= to) {
          continue;
        }
        let hit = false;
        for (const b of blocked) {
          if (rangesOverlap(s, e, b.start, b.end)) {
            hit = true;
            break;
          }
        }
        if (!hit) {
          out.push({ start: s, end: e });
        }
      }
    }

    dayStart = nextLocalMidnightMs(dayStart, timezone);
  }

  out.sort((a, b) => a.start - b.start);
  return out;
}

function slotIntervalKey(s: { start: number; end: number }): string {
  return `${s.start}\t${s.end}`;
}

export function normalizePoolEmails(pool: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of pool) {
    const e = raw.trim().toLowerCase();
    if (!e || seen.has(e)) {
      continue;
    }
    seen.add(e);
    out.push(e);
  }
  return out;
}

function normalizeBusyMap(
  m: Record<string, { start: number; end: number }[]>,
): Record<string, { start: number; end: number }[]> {
  const out: Record<string, { start: number; end: number }[]> = {};
  for (const [k, v] of Object.entries(m)) {
    out[k.trim().toLowerCase()] = v;
  }
  return out;
}

/**
 * Pick the pool member with the fewest 7d appointments among `eligible`.
 * Tie-break: lower index in `poolOrder`.
 */
export function pickLoadBalancedOwner(
  eligible: string[],
  poolOrder: string[],
  appointmentCounts7d: Record<string, number>,
): string {
  if (eligible.length === 0) {
    throw new Error("pickLoadBalancedOwner: empty eligible");
  }
  const c = (e: string) => {
    const k = e.trim().toLowerCase();
    const n = appointmentCounts7d[k];
    return typeof n === "number" && Number.isFinite(n) ? n : 0;
  };
  let best = eligible[0];
  let bestC = c(best);
  let bestIdx = poolOrder.indexOf(best);
  if (bestIdx < 0) {
    bestIdx = 9999;
  }
  for (let i = 1; i < eligible.length; i++) {
    const o = eligible[i];
    const nc = c(o);
    const idx = poolOrder.indexOf(o);
    const idxNorm = idx >= 0 ? idx : 9999;
    if (nc < bestC || (nc === bestC && idxNorm < bestIdx)) {
      best = o;
      bestC = nc;
      bestIdx = idxNorm;
    }
  }
  return best;
}

/**
 * Generate bookable slots between `from` and `to` (UTC ms), honoring weekly availability,
 * slot length, buffers, min notice, and optional round-robin hosts.
 */
export function generateSlots(input: GenerateSlotsInput): SlotWithOwner[] {
  const {
    from,
    to,
    timezone,
    slotDurationMinutes,
    bufferMinutes,
    availability: rawAvail,
    minNoticeMinutes,
  } = input;
  const nowMs = input.nowMs ?? Date.now();

  const rr = input.roundRobin;
  if (rr && normalizePoolEmails(rr.pool).length > 0) {
    const pool = normalizePoolEmails(rr.pool);
    const busyBy = normalizeBusyMap(rr.busyRangesByOwner);

    const ownersBySlot = new Map<string, Set<string>>();

    for (const owner of pool) {
      const busy = busyBy[owner] ?? [];
      const slots = generateSlotsCore(
        from,
        to,
        timezone,
        slotDurationMinutes,
        bufferMinutes,
        rawAvail,
        busy,
        minNoticeMinutes,
        nowMs,
      );
      for (const s of slots) {
        const k = slotIntervalKey(s);
        let set = ownersBySlot.get(k);
        if (!set) {
          set = new Set();
          ownersBySlot.set(k, set);
        }
        set.add(owner);
      }
    }

    const result: SlotWithOwner[] = [];
    const sortedKeys = [...ownersBySlot.keys()].sort((ka, kb) => {
      const [sa] = ka.split("\t").map(Number);
      const [sb] = kb.split("\t").map(Number);
      return sa - sb;
    });

    for (const k of sortedKeys) {
      const [startStr, endStr] = k.split("\t");
      const start = Number(startStr);
      const end = Number(endStr);
      const eligibleSet = ownersBySlot.get(k);
      if (!eligibleSet || eligibleSet.size === 0) {
        continue;
      }
      const eligible = pool.filter((o) => eligibleSet.has(o));
      if (eligible.length === 0) {
        continue;
      }
      const ownerEmail = pickLoadBalancedOwner(
        eligible,
        pool,
        rr.appointmentCounts7d,
      );
      result.push({ start, end, ownerEmail });
    }

    return result.sort((a, b) =>
      a.start !== b.start ? a.start - b.start : a.ownerEmail.localeCompare(b.ownerEmail),
    );
  }

  const ownerEmail = input.ownerEmail?.trim().toLowerCase() ?? "";
  const busyRanges = input.busyRanges ?? [];
  if (!ownerEmail) {
    return [];
  }

  const slots = generateSlotsCore(
    from,
    to,
    timezone,
    slotDurationMinutes,
    bufferMinutes,
    rawAvail,
    busyRanges,
    minNoticeMinutes,
    nowMs,
  );
  return slots.map((s) => ({ ...s, ownerEmail }));
}
