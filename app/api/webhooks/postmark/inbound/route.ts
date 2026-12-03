import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { convexServer } from "@/lib/convex-server";
import { stripInboundEmailBodies } from "@/lib/strip-email-body";

type PostmarkInboundBody = {
  From?: string;
  FromFull?: { Email?: string; Name?: string };
  To?: string;
  ToFull?: { Email: string; Name?: string }[];
  Subject?: string;
  TextBody?: string;
  HtmlBody?: string;
  MessageID?: string;
  Attachments?: {
    Name?: string;
    ContentType?: string;
    ContentLength?: number;
  }[];
};

function parseFromEmail(fromHeader: string, fromFull?: { Email?: string }): string {
  const direct = fromFull?.Email?.trim();
  if (direct) return direct;
  const angle = fromHeader.match(/<([^>]+)>/);
  if (angle?.[1]) return angle[1].trim();
  return fromHeader.trim();
}

function verifyBasicAuth(req: Request): boolean {
  const user = process.env.POSTMARK_INBOUND_BASIC_USER?.trim();
  const pass = process.env.POSTMARK_INBOUND_BASIC_PASSWORD?.trim();
  if (!user || !pass) {
    return false;
  }
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) {
    return false;
  }
  try {
    const decoded = Buffer.from(auth.slice(6), "base64").toString("utf8");
    const colon = decoded.indexOf(":");
    if (colon === -1) return false;
    const u = decoded.slice(0, colon);
    const p = decoded.slice(colon + 1);
    return u === user && p === pass;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!verifyBasicAuth(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ingestSecret = process.env.INBOUND_INGEST_SECRET?.trim();
  if (!ingestSecret) {
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }

  let body: PostmarkInboundBody;
  try {
    body = (await req.json()) as PostmarkInboundBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const fromHeader = body.From ?? "";
  const fromEmail = parseFromEmail(fromHeader, body.FromFull);
  const toRaw =
    body.ToFull?.map((t) => t.Email).join(", ") ||
    body.To ||
    "";
  const subject = body.Subject ?? "";
  const rawText = body.TextBody;
  const rawHtml = body.HtmlBody;

  const { textBody, htmlBody } = stripInboundEmailBodies(rawText, rawHtml);

  const attachments =
    body.Attachments?.map((a) => ({
      name: a.Name ?? "attachment",
      contentType: a.ContentType,
      contentLength: a.ContentLength,
    })).filter((a) => a.name) ?? undefined;

  const messageId = body.MessageID?.trim();
  if (!fromEmail || !toRaw || !messageId) {
    return NextResponse.json(
      { error: "Missing From, To, or MessageID" },
      { status: 400 },
    );
  }

  try {
    const client = convexServer();
    await client.mutation(api.inbox.recordInboundEmail, {
      ingestSecret,
      fromEmail,
      fromName: body.FromFull?.Name?.trim() || undefined,
      toRaw,
      subject,
      textBody,
      htmlBody,
      messageId,
      provider: "postmark",
      attachments,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
