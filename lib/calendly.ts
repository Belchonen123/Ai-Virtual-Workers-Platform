/**
 * Calendly API v2 helpers and webhook verification.
 * The personal access token and signing key are passed in; this module never
 * reads environment variables and never includes them in errors.
 */

export const CALENDLY_API_BASE = "https://api.calendly.com";

/** Calendly recommends rejecting signatures older than a few minutes. */
export const WEBHOOK_TOLERANCE_MS = 3 * 60 * 1000;

const encoder = new TextEncoder();

export type CalendlyUser = {
  uri: string;
  name: string;
  schedulingUrl: string;
  timezone: string;
  organization: string;
  /** Masked, for a setup screen. */
  emailMasked: string;
};

export type CalendlyEventType = {
  uri: string;
  name: string;
  slug: string;
  durationMinutes: number;
  schedulingUrl: string;
  active: boolean;
  kind: string;
};

export type CalendlySchedulingLink = {
  bookingUrl: string;
  owner: string;
};

export type CalendlyInvitee = {
  inviteeUri: string;
  eventUri: string;
  eventTypeUri: string;
  name: string;
  email: string;
  phone: string | null;
  timezone: string;
  status: "active" | "canceled";
  startAt: number;
  endAt: number;
  eventName: string;
  cancelReason: string | null;
};

export type CalendlyRoutingSubmission = {
  uri: string;
  routingFormUri: string;
  submitter: string;
  resultType: string;
  resultValue: string;
  answers: { question: string; answer: string }[];
};

export type ParsedCalendlyWebhook =
  | { kind: "invitee.created" | "invitee.canceled"; idempotencyKey: string; invitee: CalendlyInvitee }
  | { kind: "routing_form_submission.created"; idempotencyKey: string; submission: CalendlyRoutingSubmission }
  | { kind: "ignored"; event: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0) return "";
  const name = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const visible = name.slice(0, 1);
  return `${visible}…@${domain}`;
}

function bufToHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left.length !== right.length || left.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export function parseCalendlySignatureHeader(
  header: string | null,
): { timestamp: string; signature: string } | null {
  if (!header) return null;
  let timestamp = "";
  let signature = "";
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t" && !timestamp) timestamp = value;
    if (key === "v1" && !signature) signature = value;
  }
  if (!/^\d{10,13}$/.test(timestamp) || !/^[0-9a-fA-F]{32,128}$/.test(signature)) {
    return null;
  }
  return { timestamp, signature };
}

export async function verifyCalendlyWebhookSignature(args: {
  rawBody: string;
  header: string | null;
  signingKey: string;
  nowMs: number;
  toleranceMs?: number;
}): Promise<{ ok: true } | { ok: false; reason: "missing" | "malformed" | "stale" | "mismatch" }> {
  const key = args.signingKey.trim();
  const parsed = parseCalendlySignatureHeader(args.header);
  if (!key || !args.header) return { ok: false, reason: "missing" };
  if (!parsed) return { ok: false, reason: "malformed" };

  const stamped = Number(parsed.timestamp) * (parsed.timestamp.length > 10 ? 1 : 1000);
  const tolerance = args.toleranceMs ?? WEBHOOK_TOLERANCE_MS;
  if (!Number.isFinite(stamped) || Math.abs(args.nowMs - stamped) > tolerance) {
    return { ok: false, reason: "stale" };
  }

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(`${parsed.timestamp}.${args.rawBody}`),
  );
  if (!timingSafeEqualHex(bufToHex(mac), parsed.signature)) {
    return { ok: false, reason: "mismatch" };
  }
  return { ok: true };
}

function parseTime(value: unknown): number | null {
  const raw = str(value);
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

function phoneFromInvitee(payload: Record<string, unknown>): string | null {
  const direct = str(payload.text_reminder_number);
  if (direct) return direct;
  const answers = Array.isArray(payload.questions_and_answers) ? payload.questions_and_answers : [];
  for (const row of answers) {
    const rec = asRecord(row);
    if (!rec) continue;
    const question = str(rec.question).toLowerCase();
    const answer = str(rec.answer);
    if (answer && /phone|mobile|cell/.test(question)) return answer;
  }
  return null;
}

export function parseInviteePayload(
  payload: Record<string, unknown>,
  fallbackStatus: "active" | "canceled",
): CalendlyInvitee | null {
  const scheduled = asRecord(payload.scheduled_event);
  const inviteeUri = str(payload.uri);
  const eventUri = str(payload.event) || str(scheduled?.uri);
  const email = str(payload.email).toLowerCase();
  const startAt = parseTime(scheduled?.start_time);
  const endAt = parseTime(scheduled?.end_time);
  if (!inviteeUri || !eventUri || !email || startAt === null || endAt === null) return null;
  const statusRaw = str(payload.status).toLowerCase();
  const status: "active" | "canceled" =
    statusRaw === "canceled" || fallbackStatus === "canceled" ? "canceled" : "active";
  const cancellation = asRecord(payload.cancellation);
  return {
    inviteeUri,
    eventUri,
    eventTypeUri: str(scheduled?.event_type),
    name: str(payload.name) || email,
    email,
    phone: phoneFromInvitee(payload),
    timezone: str(payload.timezone) || "America/New_York",
    status,
    startAt,
    endAt,
    eventName: str(scheduled?.name) || "Calendly meeting",
    cancelReason: str(cancellation?.reason) || null,
  };
}

function parseAnswers(value: unknown): { question: string; answer: string }[] {
  if (!Array.isArray(value)) return [];
  const out: { question: string; answer: string }[] = [];
  for (const row of value) {
    const rec = asRecord(row);
    if (!rec) continue;
    const question = str(rec.question).slice(0, 240);
    const answer = str(rec.answer).slice(0, 500);
    if (question || answer) out.push({ question, answer });
    if (out.length >= 12) break;
  }
  return out;
}

export function parseCalendlyWebhook(body: unknown): ParsedCalendlyWebhook | null {
  const root = asRecord(body);
  if (!root) return null;
  const event = str(root.event);
  const payload = asRecord(root.payload);
  if (!event || !payload) return null;
  if (event === "invitee.created" || event === "invitee.canceled") {
    const invitee = parseInviteePayload(payload, event === "invitee.canceled" ? "canceled" : "active");
    if (!invitee) return null;
    return { kind: event, idempotencyKey: `${event}:${invitee.inviteeUri}`, invitee };
  }
  if (event === "routing_form_submission.created") {
    const uri = str(payload.uri);
    if (!uri) return null;
    const result = asRecord(payload.result);
    return {
      kind: event,
      idempotencyKey: `${event}:${uri}`,
      submission: {
        uri,
        routingFormUri: str(payload.routing_form),
        submitter: str(payload.submitter) || "Someone",
        resultType: str(result?.type),
        resultValue: str(result?.value),
        answers: parseAnswers(payload.questions_and_answers),
      },
    };
  }
  return { kind: "ignored", event };
}

export function parseCurrentUser(json: unknown): CalendlyUser | null {
  const root = asRecord(json);
  const resource = asRecord(root?.resource);
  if (!resource) return null;
  const uri = str(resource.uri);
  const name = str(resource.name);
  const schedulingUrl = str(resource.scheduling_url);
  if (!uri || !name) return null;
  return {
    uri,
    name,
    schedulingUrl,
    timezone: str(resource.timezone) || "America/New_York",
    organization: str(resource.current_organization),
    emailMasked: maskEmail(str(resource.email)),
  };
}

export function parseEventTypes(json: unknown): CalendlyEventType[] {
  const root = asRecord(json);
  const collection = Array.isArray(root?.collection) ? root.collection : [];
  const out: CalendlyEventType[] = [];
  for (const row of collection) {
    const rec = asRecord(row);
    if (!rec) continue;
    const uri = str(rec.uri);
    const name = str(rec.name);
    if (!uri || !name) continue;
    const duration = typeof rec.duration === "number" ? rec.duration : 30;
    out.push({
      uri,
      name,
      slug: str(rec.slug),
      durationMinutes: duration,
      schedulingUrl: str(rec.scheduling_url),
      active: rec.active !== false,
      kind: str(rec.kind) || "solo",
    });
  }
  return out;
}

export function parseSchedulingLink(json: unknown): CalendlySchedulingLink | null {
  const root = asRecord(json);
  const resource = asRecord(root?.resource);
  if (!resource) return null;
  const bookingUrl = str(resource.booking_url);
  const owner = str(resource.owner);
  if (!bookingUrl) return null;
  return { bookingUrl, owner };
}

/** How far behind "now" a poll looks, so a recent cancellation is still listed. */
export const POLL_LOOKBACK_MS = 14 * 86_400_000;
/** How far ahead a poll looks for new bookings. */
export const POLL_LOOKAHEAD_MS = 60 * 86_400_000;
/** Pages of 50 events per status. Free accounts stay well under this. */
export const POLL_MAX_PAGES = 4;
/** Invitee fetches per run. The watermark stops at the last one actually stored. */
export const POLL_EVENT_CAP = 40;

export type ScheduledEventSummary = {
  uri: string;
  name: string;
  status: string;
  startAt: number;
  endAt: number;
  eventTypeUri: string;
  /** Calendly `updated_at`, falling back to `created_at`. Null when neither is present. */
  updatedAt: number | null;
};

export function pollStartWindow(nowMs: number): { min: string; max: string } {
  return {
    min: new Date(nowMs - POLL_LOOKBACK_MS).toISOString(),
    max: new Date(nowMs + POLL_LOOKAHEAD_MS).toISOString(),
  };
}

export function parsePageToken(json: unknown): string | null {
  const root = asRecord(json);
  const pagination = asRecord(root?.pagination);
  const token = str(pagination?.next_page_token);
  return token || null;
}

/**
 * Events the poll should fetch invitees for.
 * `watermarkMs` is the newest `updatedAt` already stored. Zero means "nothing stored yet".
 */
export function selectEventsToSync<T extends { updatedAt: number | null }>(
  events: T[],
  watermarkMs: number,
): T[] {
  return events.filter((event) => event.updatedAt === null || watermarkMs <= 0 || event.updatedAt > watermarkMs);
}

/**
 * Next watermark after a batch. When the cap stops in the middle of one timestamp,
 * stay one millisecond behind it so the rest of that timestamp is still selected next time.
 */
export function advancePollWatermark(
  previous: number,
  processedUpdatedAt: number[],
  deferredSameStamp: boolean,
): number {
  if (processedUpdatedAt.length === 0) return previous;
  const max = Math.max(...processedUpdatedAt);
  const next = deferredSameStamp ? max - 1 : max;
  return Math.max(previous, next);
}

/** Same event can appear once as active and once as canceled. Keep the newer copy. */
export function dedupeEventsByUri(events: ScheduledEventSummary[]): ScheduledEventSummary[] {
  const byUri = new Map<string, ScheduledEventSummary>();
  for (const event of events) {
    const prev = byUri.get(event.uri);
    if (!prev || (event.updatedAt ?? 0) >= (prev.updatedAt ?? 0)) byUri.set(event.uri, event);
  }
  return [...byUri.values()];
}

export function parseScheduledEventList(json: unknown): ScheduledEventSummary[] {
  const root = asRecord(json);
  const collection = Array.isArray(root?.collection) ? root.collection : [];
  const out: ScheduledEventSummary[] = [];
  for (const row of collection) {
    const rec = asRecord(row);
    if (!rec) continue;
    const uri = str(rec.uri);
    const startAt = parseTime(rec.start_time);
    const endAt = parseTime(rec.end_time);
    if (!uri || startAt === null || endAt === null) continue;
    out.push({
      uri,
      name: str(rec.name) || "Calendly meeting",
      status: str(rec.status) || "active",
      startAt,
      endAt,
      eventTypeUri: str(rec.event_type),
      updatedAt: parseTime(rec.updated_at) ?? parseTime(rec.created_at),
    });
  }
  return out;
}

export function parseInviteeList(
  json: unknown,
  event: { uri: string; name: string; status: string; startAt: number; endAt: number; eventTypeUri: string },
): CalendlyInvitee[] {
  const root = asRecord(json);
  const collection = Array.isArray(root?.collection) ? root.collection : [];
  const out: CalendlyInvitee[] = [];
  for (const row of collection) {
    const rec = asRecord(row);
    if (!rec) continue;
    const withEvent: Record<string, unknown> = {
      ...rec,
      event: event.uri,
      scheduled_event: {
        uri: event.uri,
        name: event.name,
        status: event.status,
        start_time: new Date(event.startAt).toISOString(),
        end_time: new Date(event.endAt).toISOString(),
        event_type: event.eventTypeUri,
      },
    };
    const invitee = parseInviteePayload(
      withEvent,
      event.status === "canceled" ? "canceled" : "active",
    );
    if (invitee) out.push(invitee);
  }
  return out;
}

/** Redacts bearer tokens and clips provider error bodies before they are shown or stored. */
export function safeCalendlyError(status: number, body: string): string {
  const clipped = body.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").replace(/\s+/g, " ").trim().slice(0, 180);
  return clipped
    ? `Calendly API returned ${status}: ${clipped}`
    : `Calendly API returned ${status}.`;
}

export async function calendlyRequest(
  token: string,
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<{ ok: true; json: unknown } | { ok: false; status: number; message: string }> {
  const trimmed = token.trim();
  if (!trimmed) return { ok: false, status: 0, message: "Calendly API token is not set." };
  const url = path.startsWith("http") ? path : `${CALENDLY_API_BASE}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${trimmed}`,
        "Content-Type": "application/json",
      },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "network error";
    return { ok: false, status: 0, message: `Could not reach Calendly (${message}).` };
  }
  const text = await response.text();
  if (!response.ok) {
    return { ok: false, status: response.status, message: safeCalendlyError(response.status, text) };
  }
  if (!text.trim()) return { ok: true, json: {} };
  try {
    return { ok: true, json: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, status: response.status, message: "Calendly returned a response that was not JSON." };
  }
}

export function singleUseLinkBody(eventTypeUri: string): {
  max_event_count: 1;
  owner: string;
  owner_type: "EventType";
} {
  return { max_event_count: 1, owner: eventTypeUri, owner_type: "EventType" };
}

export function emailFromRoutingAnswers(
  answers: { question: string; answer: string }[],
): string | null {
  for (const row of answers) {
    if (/@/.test(row.answer) && /\S+@\S+\.\S+/.test(row.answer)) {
      const match = row.answer.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
      if (match) return match[0].toLowerCase();
    }
    if (/e-?mail/i.test(row.question) && row.answer.includes("@")) {
      return row.answer.trim().toLowerCase();
    }
  }
  return null;
}
