import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { convexServer } from "@/lib/convex-server";

/**
 * Public booking endpoint (no API key). Creates / links a contact and books the slot.
 */
export async function POST(req: Request) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Expected JSON object." }, { status: 400 });
    }
    const o = body as Record<string, unknown>;
    const calendarSlug =
      typeof o.calendarSlug === "string" ? o.calendarSlug.trim() : "";
    const guestName = typeof o.guestName === "string" ? o.guestName.trim() : "";
    const guestEmail =
      typeof o.guestEmail === "string" ? o.guestEmail.trim() : "";
    const guestPhone =
      typeof o.guestPhone === "string" ? o.guestPhone.trim() : undefined;
    const notes =
      typeof o.notes === "string" ? o.notes.trim() : undefined;
    const startAt = typeof o.startAt === "number" ? o.startAt : NaN;
    const endAt = typeof o.endAt === "number" ? o.endAt : NaN;
    const ownerEmail =
      typeof o.ownerEmail === "string" ? o.ownerEmail.trim() : undefined;

    if (!calendarSlug) {
      return NextResponse.json(
        { error: "calendarSlug is required." },
        { status: 400 },
      );
    }
    if (!guestName || !guestEmail) {
      return NextResponse.json(
        { error: "guestName and guestEmail are required." },
        { status: 400 },
      );
    }
    if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) {
      return NextResponse.json(
        { error: "startAt and endAt must be valid Unix milliseconds." },
        { status: 400 },
      );
    }

    const client = convexServer();
    const result = await client.mutation(api.calendars.bookPublicAppointment, {
      calendarSlug,
      startAt,
      endAt,
      ownerEmail: ownerEmail || undefined,
      guestName,
      guestEmail,
      guestPhone: guestPhone || undefined,
      notes: notes || undefined,
    });

    return NextResponse.json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Booking failed";
    const conflict =
      /no longer available|already in use|Slot|taken/i.test(msg) ||
      msg.includes("Invalid");
    return NextResponse.json(
      { error: msg },
      { status: conflict ? 409 : 500 },
    );
  }
}
