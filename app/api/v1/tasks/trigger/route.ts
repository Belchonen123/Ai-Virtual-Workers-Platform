import { NextResponse } from "next/server";
import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";
import { requireApiAuth } from "@/lib/api-auth";
import type { Id } from "@/convex/_generated/dataModel";

type Body = {
  workerId?: string;
  kind?: "browser" | "voice";
  toNumber?: string;
};

export async function POST(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.message }, { status: auth.status });
    }

    const body = (await req.json()) as Body;
    const workerId = body.workerId?.trim();
    const kind = body.kind;
    if (!workerId) {
      return NextResponse.json({ error: "workerId is required" }, { status: 400 });
    }

    const client = convexServer();

    if (kind === "browser") {
      const result = await client.action(api.browserRuns.startSimulatedRun, {
        workerId: workerId as Id<"workers">,
        triggerSource: "rest_api",
      });
      return NextResponse.json({ ok: true, taskId: result.taskId });
    }

    if (kind === "voice") {
      const to = body.toNumber?.trim();
      if (!to) {
        return NextResponse.json(
          { error: "toNumber (E.164) is required for voice tasks" },
          { status: 400 },
        );
      }
      const result = await client.action(api.outboundCalls.startOutboundRetellCall, {
        workerId: workerId as Id<"workers">,
        toNumber: to,
      });
      return NextResponse.json({
        ok: true,
        taskId: result.taskId,
        retellCallId: result.retellCallId,
        callStatus: result.callStatus,
      });
    }

    return NextResponse.json(
      { error: "kind must be 'browser' or 'voice'" },
      { status: 400 },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Request failed" },
      { status: 500 },
    );
  }
}
