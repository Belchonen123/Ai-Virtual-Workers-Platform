import { NextResponse } from "next/server";

import { api } from "@/convex/_generated/api";
import { convexServer } from "@/lib/convex-server";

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
    typeof o.slug === "string" ? o.slug.trim() : "";
  const currentStep =
    typeof o.currentStep === "number" && Number.isFinite(o.currentStep)
      ? o.currentStep
      : null;
  const data = o.data;
  if (!slug) {
    return NextResponse.json({ error: "slug is required" }, { status: 400 });
  }
  if (currentStep === null) {
    return NextResponse.json({ error: "currentStep is required" }, { status: 400 });
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return NextResponse.json({ error: "data must be an object" }, { status: 400 });
  }

  try {
    const client = convexServer();
    const result = await client.mutation(api.forms.advanceFormStep, {
      slug,
      currentStep,
      data: data as Record<string, unknown>,
    });
    return NextResponse.json({
      ok: true,
      nextStep: result.nextStep,
      stepData: result.stepData,
      maxStepIndex: result.maxStepIndex,
      stepCount: result.stepCount,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const lower = msg.toLowerCase();
    const status =
      lower.includes("not found") ? 404 : lower.includes("not a multi") ? 400 : lower.includes("required") || lower.includes("invalid") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
