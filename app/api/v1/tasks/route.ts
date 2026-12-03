import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import { requireApiAuth } from "@/lib/api-auth";
import type { Id } from "@/convex/_generated/dataModel";

function parseLimit(raw: string | null, fallback: number, max: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), max);
}

/** Optional Unix ms or ISO 8601 date string. */
function parseTimeMs(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : undefined;
}

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.message }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const limit = parseLimit(searchParams.get("limit"), 200, 400);
    const workerIdRaw = searchParams.get("workerId")?.trim();
    const statusContains = searchParams.get("statusContains")?.trim();
    const dateFrom = parseTimeMs(searchParams.get("dateFrom"));
    const dateTo = parseTimeMs(searchParams.get("dateTo"));

    const client = convexServer();
    const tasks = await client.query(api.tasks.listWithWorkers, {
      limit,
      workerId: workerIdRaw
        ? (workerIdRaw as Id<"workers">)
        : undefined,
      statusContains: statusContains || undefined,
      dateFrom,
      dateTo,
    });
    return NextResponse.json({ tasks });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
