import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  emailFromRoutingAnswers,
  maskEmail,
  parseCalendlyWebhook,
  parseCurrentUser,
  parseEventTypes,
  parseSchedulingLink,
  safeCalendlyError,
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
