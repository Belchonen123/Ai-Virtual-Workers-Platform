import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  advancePollWatermark,
  dedupeEventsByUri,
  emailFromRoutingAnswers,
  maskEmail,
  parseCalendlyWebhook,
  parseCurrentUser,
  parseEventTypes,
  parsePageToken,
  parseScheduledEventList,
  parseSchedulingLink,
  pollStartWindow,
  safeCalendlyError,
  selectEventsToSync,
  singleUseLinkBody,
  verifyCalendlyWebhookSignature,
} from "./calendly";

const KEY = "whsec_example_signing_key";
const BODY = JSON.stringify({
  event: "invitee.created",
  payload: {
    uri: "https://api.calendly.com/scheduled_events/EVT/invitees/INV",
    email: "alex.example@example.com",
    name: "Alex Example",
    status: "active",
    timezone: "America/New_York",
    event: "https://api.calendly.com/scheduled_events/EVT",
    text_reminder_number: "+15555550123",
    scheduled_event: {
      uri: "https://api.calendly.com/scheduled_events/EVT",
      name: "Intro call",
      status: "active",
      start_time: "2026-12-10T15:00:00.000000Z",
      end_time: "2026-12-10T15:30:00.000000Z",
      event_type: "https://api.calendly.com/event_types/TYPE",
    },
  },
});

function headerFor(body: string, timestampSec: number, key = KEY): string {
  const signature = createHmac("sha256", key).update(`${timestampSec}.${body}`).digest("hex");
  return `t=${timestampSec},v1=${signature}`;
}

describe("verifyCalendlyWebhookSignature", () => {
  const now = 1_700_000_000_000;

  it("accepts a fresh HMAC of timestamp.body", async () => {
    const header = headerFor(BODY, 1_700_000_000);
    await expect(
      verifyCalendlyWebhookSignature({ rawBody: BODY, header, signingKey: KEY, nowMs: now }),
    ).resolves.toEqual({ ok: true });
  });

  it("rejects a tampered body, a stale timestamp, a bad key, and a missing header", async () => {
    const header = headerFor(BODY, 1_700_000_000);
    await expect(
      verifyCalendlyWebhookSignature({
        rawBody: `${BODY} `,
        header,
        signingKey: KEY,
        nowMs: now,
      }),
    ).resolves.toEqual({ ok: false, reason: "mismatch" });
    await expect(
      verifyCalendlyWebhookSignature({
        rawBody: BODY,
        header,
        signingKey: KEY,
        nowMs: now + 10 * 60 * 1000,
      }),
    ).resolves.toEqual({ ok: false, reason: "stale" });
    await expect(
      verifyCalendlyWebhookSignature({
        rawBody: BODY,
        header,
        signingKey: "other-key",
        nowMs: now,
      }),
    ).resolves.toEqual({ ok: false, reason: "mismatch" });
    await expect(
      verifyCalendlyWebhookSignature({ rawBody: BODY, header: null, signingKey: KEY, nowMs: now }),
    ).resolves.toEqual({ ok: false, reason: "missing" });
  });
});

describe("parseCalendlyWebhook", () => {
  it("reads an invitee.created payload", () => {
    const parsed = parseCalendlyWebhook(JSON.parse(BODY));
    expect(parsed?.kind).toBe("invitee.created");
    if (parsed?.kind !== "invitee.created") return;
    expect(parsed.invitee.email).toBe("alex.example@example.com");
    expect(parsed.invitee.phone).toBe("+15555550123");
    expect(parsed.invitee.startAt).toBe(Date.parse("2026-12-10T15:00:00.000000Z"));
    expect(parsed.idempotencyKey).toContain("INV");
  });

  it("marks a canceled invitee and keeps the reason", () => {
    const body = JSON.parse(BODY) as {
      event: string;
      payload: { status: string; cancellation?: { reason: string } };
    };
    body.event = "invitee.canceled";
    body.payload.status = "canceled";
    body.payload.cancellation = { reason: "Schedule conflict" };
    const parsed = parseCalendlyWebhook(body);
    expect(parsed?.kind).toBe("invitee.canceled");
    if (parsed?.kind !== "invitee.canceled") return;
    expect(parsed.invitee.status).toBe("canceled");
    expect(parsed.invitee.cancelReason).toBe("Schedule conflict");
  });

  it("reads a routing form submission and finds an email answer", () => {
    const parsed = parseCalendlyWebhook({
      event: "routing_form_submission.created",
      payload: {
        uri: "https://api.calendly.com/routing_form_submissions/SUB",
        routing_form: "https://api.calendly.com/routing_forms/FORM",
        submitter: "Riley Example",
        result: { type: "event_type", value: "https://api.calendly.com/event_types/TYPE" },
        questions_and_answers: [
          { question: "Work email", answer: "riley.example@example.com" },
          { question: "Company", answer: "Example Co" },
        ],
      },
    });
    expect(parsed?.kind).toBe("routing_form_submission.created");
    if (parsed?.kind !== "routing_form_submission.created") return;
    expect(emailFromRoutingAnswers(parsed.submission.answers)).toBe("riley.example@example.com");
  });
});

describe("Calendly API parsers", () => {
  it("masks the account email and never echoes a token in errors", () => {
    const user = parseCurrentUser({
      resource: {
        uri: "https://api.calendly.com/users/USER",
        name: "Ben Example",
        email: "ben.example@example.com",
        scheduling_url: "https://calendly.com/ben-example",
        timezone: "America/New_York",
        current_organization: "https://api.calendly.com/organizations/ORG",
      },
    });
    expect(user?.emailMasked).toBe("b…@example.com");
    expect(maskEmail("ben.example@example.com")).not.toContain("ben.example");
    expect(safeCalendlyError(401, 'unauthorized Bearer secret-token-value')).not.toContain("secret-token");
  });

  it("parses event types and a single-use link body", () => {
    const types = parseEventTypes({
      collection: [
        {
          uri: "https://api.calendly.com/event_types/TYPE",
          name: "Intro",
          slug: "intro",
          duration: 30,
          scheduling_url: "https://calendly.com/ben-example/intro",
          active: true,
          kind: "solo",
        },
      ],
    });
    expect(types).toHaveLength(1);
    expect(singleUseLinkBody(types[0]!.uri)).toEqual({
      max_event_count: 1,
      owner: types[0]!.uri,
      owner_type: "EventType",
    });
    expect(
      parseSchedulingLink({
        resource: { booking_url: "https://calendly.com/d/abcd/intro", owner: types[0]!.uri },
      })?.bookingUrl,
    ).toBe("https://calendly.com/d/abcd/intro");
  });
});

describe("Calendly poll watermark", () => {
  const event = (uri: string, updatedAt: number | null, status = "active") => ({
    uri,
    name: "Intro",
    status,
    startAt: Date.parse("2026-12-10T15:00:00.000Z"),
    endAt: Date.parse("2026-12-10T15:30:00.000Z"),
    eventTypeUri: "https://api.calendly.com/event_types/TYPE",
    updatedAt,
  });

  it("reads updated_at and the next page token", () => {
    const parsed = parseScheduledEventList({
      collection: [
        {
          uri: "https://api.calendly.com/scheduled_events/EVT",
          name: "Intro",
          status: "canceled",
          start_time: "2026-12-10T15:00:00.000000Z",
          end_time: "2026-12-10T15:30:00.000000Z",
          event_type: "https://api.calendly.com/event_types/TYPE",
          updated_at: "2026-12-08T18:00:00.000000Z",
          created_at: "2026-12-01T18:00:00.000000Z",
        },
      ],
      pagination: { next_page_token: "page-2" },
    });
    expect(parsed[0]?.updatedAt).toBe(Date.parse("2026-12-08T18:00:00.000Z"));
    expect(parsed[0]?.status).toBe("canceled");
    expect(parsePageToken({ pagination: { next_page_token: "page-2" } })).toBe("page-2");
    expect(parsePageToken({})).toBeNull();
  });

  it("selects only events newer than the watermark, then advances past a full batch", () => {
    const events = [event("a", 100), event("b", 200), event("c", 200), event("d", 50)];
    expect(selectEventsToSync(events, 0).map((row) => row.uri)).toEqual(["a", "b", "c", "d"]);
    expect(selectEventsToSync(events, 100).map((row) => row.uri)).toEqual(["b", "c"]);
    const next = advancePollWatermark(100, [200, 200], false);
    expect(next).toBe(200);
    expect(selectEventsToSync(events, next)).toEqual([]);
  });

  it("holds the watermark one millisecond back when the cap splits one timestamp", () => {
    const next = advancePollWatermark(100, [200], true);
    expect(next).toBe(199);
    expect(selectEventsToSync([event("later", 200)], next).map((row) => row.uri)).toEqual(["later"]);
  });

  it("keeps one copy when the same event is listed as active and canceled", () => {
    const merged = dedupeEventsByUri([
      event("evt", 100, "active"),
      event("evt", 250, "canceled"),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.status).toBe("canceled");
    expect(merged[0]?.updatedAt).toBe(250);
  });

  it("covers two weeks back and 60 days ahead", () => {
    const now = Date.parse("2026-12-08T15:00:00.000Z");
    const window = pollStartWindow(now);
    expect(window.min).toBe(new Date(now - 14 * 86_400_000).toISOString());
    expect(window.max).toBe(new Date(now + 60 * 86_400_000).toISOString());
  });
});
