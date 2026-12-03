import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { convexServer } from "@/lib/convex-server";

function clientIp(req: Request): string | undefined {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  return undefined;
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Expected JSON object" }, { status: 400 });
  }

  const o = body as Record<string, unknown>;
  const slug =
    typeof o.slug === "string" ? o.slug.trim() : typeof o.formSlug === "string" ? o.formSlug.trim() : "";
  const data = o.data;
  if (!slug) {
    return NextResponse.json({ error: "slug is required" }, { status: 400 });
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return NextResponse.json({ error: "data must be an object" }, { status: 400 });
  }

  const visitedRaw = o.visitedSteps;
  const visitedSteps =
    Array.isArray(visitedRaw) &&
    visitedRaw.every((x) => typeof x === "number" && Number.isFinite(x))
      ? visitedRaw.map((n) => Math.floor(n as number))
      : undefined;

  const attrRaw = (o as Record<string, unknown>).attribution;
  const attribution =
    attrRaw &&
    typeof attrRaw === "object" &&
    !Array.isArray(attrRaw) &&
    attrRaw !== null
      ? Object.fromEntries(
          Object.entries(attrRaw as Record<string, unknown>)
            .filter(
              ([k, v]) =>
                typeof k === "string" &&
                k.startsWith("utm_") &&
                typeof v === "string",
            )
            .map(([k, v]) => [k, (v as string).trim().slice(0, 500)]),
        )
      : undefined;

  try {
    const client = convexServer();
    const result = await client.mutation(api.forms.submitPublic, {
      slug,
      data: data as Record<string, unknown>,
      ipAddress: clientIp(req),
      userAgent: req.headers.get("user-agent") ?? undefined,
      ...(visitedSteps !== undefined ? { visitedSteps } : {}),
      ...(Object.keys(attribution ?? {}).length > 0
        ? { attribution: attribution! }
        : {}),
    });
    return NextResponse.json({
      ok: true,
      submissionId: result.submissionId,
      contactId: result.contactId,
      confirmationKind: result.confirmationKind,
      confirmationValue: result.confirmationValue,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const lower = msg.toLowerCase();
    const status =
      lower.includes("not found") ? 404 : lower.includes("required") || lower.includes("invalid") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
