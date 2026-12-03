import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import { requireApiAuth } from "@/lib/api-auth";

/** GET /api/v1/workers — all workers, newest first. */
export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.message }, { status: auth.status });
    }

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
