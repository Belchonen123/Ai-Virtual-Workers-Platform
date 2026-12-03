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

/**
 * GET /api/v1/captured-data
 * Query: limit, taskId, workerId (mutually exclusive filters; if both set, taskId wins).
 */
export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.message }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const limit = parseLimit(searchParams.get("limit"), 200, 400);
    const taskIdRaw = searchParams.get("taskId")?.trim();
    const workerIdRaw = searchParams.get("workerId")?.trim();

    const client = convexServer();

    if (taskIdRaw) {
      const rows = await client.query(api.capturedData.listByTaskId, {
        taskId: taskIdRaw as Id<"tasks">,
        limit,
      });
      return NextResponse.json({ capturedData: rows });
    }

    if (workerIdRaw) {
      const rows = await client.query(api.capturedData.listByWorker, {
        workerId: workerIdRaw as Id<"workers">,
        limit,
      });
      return NextResponse.json({ capturedData: rows });
    }

    const rows = await client.query(api.capturedData.listRecent, { limit });
    return NextResponse.json({ capturedData: rows });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
