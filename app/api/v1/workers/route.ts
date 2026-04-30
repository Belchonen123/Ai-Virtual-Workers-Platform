import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";

/** GET /api/v1/workers — all workers, newest first. */
export async function GET() {
  try {
    const client = convexServer();
    const workers = await client.query(api.workers.list, {});
    return NextResponse.json({ workers });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
