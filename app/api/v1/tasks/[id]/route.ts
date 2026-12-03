import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import { requireApiAuth } from "@/lib/api-auth";
import type { Id } from "@/convex/_generated/dataModel";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/v1/tasks/:id
 * Query: expand=1 — include capturedData + exceptions for this task.
 */
export async function GET(req: Request, { params }: Params) {
  try {
    const auth = await requireApiAuth(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.message }, { status: auth.status });
    }

    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const expand =
      searchParams.get("expand") === "1" ||
      searchParams.get("expand") === "true";

    const client = convexServer();
    const taskId = id as Id<"tasks">;
    const task = await client.query(api.tasks.get, { id: taskId });
    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    const worker = await client.query(api.workers.get, { id: task.workerId });

    if (!expand) {
      return NextResponse.json({
        task,
        workerName: worker?.name ?? null,
      });
    }

    const expansion = await client.query(api.tasks.expansionData, { taskId });

    return NextResponse.json({
      task,
      workerName: worker?.name ?? null,
      capturedData: expansion.captured,
      exceptions: expansion.exceptions,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
