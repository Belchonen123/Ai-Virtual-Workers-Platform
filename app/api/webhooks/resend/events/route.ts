import { NextResponse } from "next/server";
import { Webhook } from "svix";

import { api } from "@/convex/_generated/api";
import { convexServer } from "@/lib/convex-server";

type ResendEmailEventData = {
  email_id?: string;
  bounce?: { message?: string; subType?: string; type?: string };
  click?: { link?: string };
};

type ResendWebhookBody = {
  type: string;
  data?: ResendEmailEventData;
};

export async function POST(req: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "RESEND_WEBHOOK_SECRET is not configured" },
      { status: 500 },
    );
  }

  const ingestSecret = process.env.INBOUND_INGEST_SECRET?.trim();
  if (!ingestSecret) {
    return NextResponse.json(
      { error: "INBOUND_INGEST_SECRET is not configured" },
      { status: 500 },
    );
  }

  const svixId = req.headers.get("svix-id");
  const svixTimestamp = req.headers.get("svix-timestamp");
  const svixSignature = req.headers.get("svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: "Missing svix headers" }, { status: 400 });
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  let payload: ResendWebhookBody;
  try {
    const wh = new Webhook(secret);
    wh.verify(rawBody, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    });
    payload = JSON.parse(rawBody) as ResendWebhookBody;
  } catch {
    return NextResponse.json({ error: "Invalid signature or JSON" }, { status: 400 });
  }

  const emailId = payload.data?.email_id?.trim();
  if (!emailId) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  const clickUrl = payload.data?.click?.link?.trim() || undefined;
  const bounceMessage =
    payload.type === "email.bounced"
      ? [payload.data?.bounce?.message, payload.data?.bounce?.subType]
          .filter(Boolean)
          .join(" — ")
          .trim() || undefined
      : undefined;

  try {
    const client = convexServer();
    await client.mutation(api.resendWebhook.ingestResendEvent, {
      ingestSecret,
      type: payload.type,
      emailId,
      clickUrl,
      ...(bounceMessage ? { bounceMessage } : {}),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
