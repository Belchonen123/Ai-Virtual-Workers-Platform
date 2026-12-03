import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import { requireApiAuth } from "@/lib/api-auth";
import type { Id } from "@/convex/_generated/dataModel";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/v1/workers/:id
 * Returns the worker document plus a small status summary for integrations.
 */
export async function GET(req: Request, { params }: Params) {
  try {
    const auth = await requireApiAuth(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.message }, { status: auth.status });
    }

    const { id } = await params;
    const client = convexServer();
    const workerId = id as Id<"workers">;
    const worker = await client.query(api.workers.get, { id: workerId });
    if (!worker) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const browserConfig = worker.browserUseConfig as
      | Record<string, unknown>
      | undefined;
    const compiledSteps = browserConfig?.compiledSteps;

    return NextResponse.json({
      worker,
      status: {
        /** Same as worker.status in the database (e.g. idle). */
        lifecycle: worker.status,
        type: worker.type,
        voiceAgentProvisioned: Boolean(worker.retellAgentId),
        browserPlanCompiled: Boolean(compiledSteps),
        lastRunAt: worker.lastRun ?? null,
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
