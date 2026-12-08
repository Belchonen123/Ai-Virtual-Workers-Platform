import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { verify } from "retell-sdk";
import { verifyCalendlyWebhookSignature } from "../lib/calendly";
import { mapRetellToLiveUiPhase } from "./retellCallUi";
import { normalizedRetellTranscriptFromPayload } from "./retellTranscript";
import { extractToolResultsFromRetellCall } from "./retellToolPayload";
import type { Id } from "./_generated/dataModel";

function twilioFormToRecord(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  fd.forEach((val, key) => {
    o[key] = typeof val === "string" ? val : "";
  });
  return o;
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let x = 0;
  for (let i = 0; i < a.length; i++) {
    x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return x === 0;
}

async function verifyTwilioSignature(
  authToken: string,
  signature: string | null,
  url: string,
  params: Record<string, string>,
): Promise<boolean> {
  if (!signature) {
    return false;
  }
  const sorted = Object.keys(params).sort();
  let payload = url;
  for (const k of sorted) {
    payload += k + (params[k] ?? "");
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  let bin = "";
  const bytes = new Uint8Array(sigBuf);
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  const expected = btoa(bin);
  return timingSafeEqualStrings(expected, signature);
}

function extractTelnyxInbound(
  body: unknown,
): { text: string; from: string; to: string } | null {
  try {
    const o = body as Record<string, unknown>;
    const data = (o.data ?? o) as Record<string, unknown>;
    const payload = (data.payload ?? data.message ?? data.record ?? data) as
      | Record<string, unknown>
      | undefined;
    if (!payload || typeof payload !== "object") {
      return null;
    }
    const text = String(
      payload.text ??
        payload.body ??
        (payload as { content?: string }).content ??
        "",
    ).trim();
    let from = "";
    const fromObj = payload.from as Record<string, unknown> | undefined;
    if (fromObj && typeof fromObj.phone_number === "string") {
      from = fromObj.phone_number;
    } else if (typeof payload.from === "string") {
      from = payload.from;
    }
    let to = "";
    const toField = payload.to;
    if (Array.isArray(toField) && toField[0] && typeof toField[0] === "object") {
      const t0 = toField[0] as Record<string, unknown>;
      to = String(t0.phone_number ?? t0.number ?? "");
    } else if (typeof toField === "string") {
      to = toField;
    } else if (toField && typeof toField === "object") {
      const t = toField as Record<string, unknown>;
      to = String(t.phone_number ?? t.number ?? "");
    }
    if (!text || !from || !to) {
      return null;
    }
    return { text, from, to };
  } catch {
    return null;
  }
}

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
    const transcript = normalizedRetellTranscriptFromPayload(call);
    const callStatus =
      typeof call.call_status === "string" ? call.call_status : "registered";
    const uiPhase = mapRetellToLiveUiPhase(callStatus, transcript);

    const fromMeta = parseConvexIds(call.metadata);
    const session = await ctx.runQuery(internal.liveVoiceCall.getByRetellCallIdInternal, {
      retellCallId: callId,
    });
    const taskId = session?.taskId ?? fromMeta.taskId;
    const workerId = session?.workerId ?? fromMeta.workerId;
    if (!taskId || !workerId) {
      return new Response(null, { status: 204 });
    }

    const recordingUrl =
      callStatus === "ended" &&
      typeof call.recording_url === "string" &&
      call.recording_url.trim() !== ""
        ? call.recording_url.trim()
        : undefined;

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
      recordingUrl,
    });

    const toolResults = extractToolResultsFromRetellCall(call);
    if (toolResults.length > 0) {
      await ctx.scheduler.runAfter(
        0,
        internal.retellToolEvents.ingestToolResults,
        {
          taskId,
          workerId,
          toolResults,
        },
      );
    }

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

/**
 * P8.4 — Twilio (& compatible) inbound SMS: STOP / START keywords.
 * Configure Twilio webhook URL to this path on your Convex HTTP domain.
 */
http.route({
  path: "/twilio/sms/inbound",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    let params: Record<string, string>;
    try {
      const fd = await request.formData();
      params = twilioFormToRecord(fd);
    } catch {
      return new Response("Bad form body", { status: 400 });
    }
    const url = request.url.split("#")[0];
    const sig = request.headers.get("X-Twilio-Signature");
    if (authToken) {
      const ok = await verifyTwilioSignature(authToken, sig, url, params);
      if (!ok) {
        return new Response("Invalid Twilio signature", { status: 403 });
      }
    }
    const body = (params.Body ?? "").trim();
    const from = params.From ?? "";
    const to = params.To ?? "";
    if (body && from && to) {
      await ctx.runMutation(internal.compliance.processInboundSmsKeywords, {
        fromRaw: from,
        ourNumberRaw: to,
        body,
      });
    }
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
      {
        status: 200,
        headers: { "Content-Type": "text/xml" },
      },
    );
  }),
});

/**
 * Calendly webhooks: invitee.created, invitee.canceled, routing_form_submission.created.
 * Register https://<deployment>.convex.site/calendly-webhook in Calendly.
 * Requests are rejected unless CALENDLY_WEBHOOK_SIGNING_KEY verifies the signature.
 */
http.route({
  path: "/calendly-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    if (rawBody.length > 100_000) {
      return new Response("Payload too large", { status: 413 });
    }
    const signingKey = process.env.CALENDLY_WEBHOOK_SIGNING_KEY?.trim();
    if (!signingKey) {
      return new Response("Webhook signing key is not configured", { status: 401 });
    }
    const verified = await verifyCalendlyWebhookSignature({
      rawBody,
      header: request.headers.get("calendly-webhook-signature"),
      signingKey,
      nowMs: Date.now(),
    });
    if (!verified.ok) {
      return new Response("Invalid signature", { status: 401 });
    }
    await ctx.runMutation(internal.calendlyWebhook.ingest, { rawJson: rawBody });
    return new Response(null, { status: 204 });
  }),
});

/** P8.4 — Telnyx inbound (JSON). Set Messaging webhook + optional x-compliance-secret. */
http.route({
  path: "/telnyx/sms/inbound",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.TELNYX_INBOUND_SECRET?.trim();
    if (secret && request.headers.get("x-compliance-secret") !== secret) {
      return new Response("Unauthorized", { status: 401 });
    }
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return new Response("Bad JSON", { status: 400 });
    }
    const extracted = extractTelnyxInbound(raw);
    if (extracted) {
      await ctx.runMutation(internal.compliance.processInboundSmsKeywords, {
        fromRaw: extracted.from,
        ourNumberRaw: extracted.to,
        body: extracted.text,
      });
    }
    return new Response(null, { status: 204 });
  }),
});

export default http;
