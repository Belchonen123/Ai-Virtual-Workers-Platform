import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { verify } from "retell-sdk";
import { mapRetellToLiveUiPhase } from "./retellCallUi";
import type { Id } from "./_generated/dataModel";

const http = httpRouter();

function parseConvexIds(metadata: unknown): {
  taskId?: Id<"tasks">;
  workerId?: Id<"workers">;
} {
  if (!metadata || typeof metadata !== "object") {
    return {};
  }
  const m = metadata as Record<string, unknown>;
  const taskId = m.convex_task_id;
  const workerId = m.convex_worker_id;
  return {
    taskId: typeof taskId === "string" ? (taskId as Id<"tasks">) : undefined,
    workerId:
      typeof workerId === "string" ? (workerId as Id<"workers">) : undefined,
  };
}

http.route({
  path: "/retell-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const apiKey = process.env.RETELL_API_KEY?.trim();
    const sig = request.headers.get("x-retell-signature");
    if (!apiKey || !sig) {
      return new Response("Unauthorized", { status: 401 });
    }
    const valid = await verify(rawBody, apiKey, sig);
    if (!valid) {
      return new Response("Invalid signature", { status: 401 });
    }

    let body: { event?: string; call?: Record<string, unknown> };
    try {
      body = JSON.parse(rawBody) as {
        event?: string;
        call?: Record<string, unknown>;
      };
    } catch {
      return new Response(null, { status: 204 });
    }

    const call = body.call;
    if (!call || typeof call.call_id !== "string") {
      return new Response(null, { status: 204 });
    }

    const callId = call.call_id;
    const transcript =
      typeof call.transcript === "string" ? call.transcript : "";
    const callStatus =
      typeof call.call_status === "string" ? call.call_status : "registered";
    const uiPhase = mapRetellToLiveUiPhase(callStatus, transcript);

    const fromMeta = parseConvexIds(call.metadata);
    const session = await ctx.runQuery(api.liveVoiceCall.getByRetellCallId, {
      retellCallId: callId,
    });
    const taskId = session?.taskId ?? fromMeta.taskId;
    const workerId = session?.workerId ?? fromMeta.workerId;
    if (!taskId || !workerId) {
      return new Response(null, { status: 204 });
    }

    await ctx.runMutation(internal.liveVoiceCall.ingestRetellSnapshot, {
      retellCallId: callId,
      taskId,
      workerId,
      uiPhase,
      transcript,
      retellCallStatus: callStatus,
      disconnectionReason:
        typeof call.disconnection_reason === "string"
          ? call.disconnection_reason
          : undefined,
      startTimestamp:
        typeof call.start_timestamp === "number"
          ? call.start_timestamp
          : undefined,
      endTimestamp:
        typeof call.end_timestamp === "number" ? call.end_timestamp : undefined,
    });

    return new Response(null, { status: 204 });
  }),
});

http.route({
  path: "/browser-live-step",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.BROWSER_USE_RUNNER_SECRET?.trim();
    if (!secret || request.headers.get("x-browser-live-secret") !== secret) {
      return new Response("Unauthorized", { status: 401 });
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return new Response("Bad JSON", { status: 400 });
    }

    const taskId = body.taskId;
    if (typeof taskId !== "string") {
      return new Response("taskId required", { status: 400 });
    }

    const stepRaw = body.stepNumber ?? body.step;
    const stepNumber =
      typeof stepRaw === "number"
        ? stepRaw
        : typeof stepRaw === "string"
          ? Number(stepRaw)
          : NaN;
    if (!Number.isFinite(stepNumber)) {
      return new Response("step required", { status: 400 });
    }

    const asStr = (k: string) =>
      typeof body[k] === "string" ? (body[k] as string) : undefined;

    let newScreenshotStorageId: Id<"_storage"> | undefined;
    const raw = asStr("screenshotBase64")?.trim();
    if (raw && raw.length > 0) {
      let b64 = raw;
      const m = /^data:image\/[^;]+;base64,(.+)$/i.exec(b64);
      if (m) {
        b64 = m[1]!;
      }
      try {
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: "image/png" });
        newScreenshotStorageId = await ctx.storage.store(blob);
      } catch {
        // ignore invalid screenshot payload
      }
    }

    await ctx.runMutation(internal.browserRuns.ingestBrowserLiveStep, {
      taskId: taskId as Id<"tasks">,
      stepNumber,
      phase: typeof body.phase === "string" ? body.phase : "acting",
      currentUrl: asStr("url") ?? asStr("currentUrl"),
      currentTitle: asStr("title") ?? asStr("currentTitle"),
      agentThinking: asStr("thinking") ?? asStr("agentThinking"),
      agentEvalPreviousGoal:
        asStr("evaluationPreviousGoal") ?? asStr("agentEvalPreviousGoal"),
      agentMemory: asStr("memory") ?? asStr("agentMemory"),
      agentNextGoal: asStr("nextGoal") ?? asStr("agentNextGoal"),
      interactionSummary: asStr("interactionSummary"),
      actionLine: asStr("actionLine"),
      newScreenshotStorageId,
      appendLog:
        typeof body.appendLog === "string" ? body.appendLog : undefined,
    });

    return new Response(null, { status: 204 });
  }),
});

export default http;
