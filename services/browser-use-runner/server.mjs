/**
 * Browser Use runner for Convex `browserUseAutomation.callRunner`.
 *
 * POST /run — JSON body: taskDescription, maxSteps?, headless?, live?: { ingestUrl, secret, taskId }
 * Header: X-Runner-Secret must equal BROWSER_USE_RUNNER_SECRET.
 *
 * GET /healthz — { ok: true }
 *
 * Env: ANTHROPIC_API_KEY, BROWSER_USE_RUNNER_SECRET, PORT (default 8080), optional BROWSER_USE_ANTHROPIC_MODEL
 */
import http from "node:http";
import { Agent } from "browser-use";
import { ChatAnthropic } from "browser-use/llm/anthropic";
import { BrowserProfile } from "browser-use/browser";

const PORT = Number(process.env.PORT || 8080) || 8080;
const RUNNER_SECRET = process.env.BROWSER_USE_RUNNER_SECRET?.trim();
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY?.trim();
const MODEL =
  process.env.BROWSER_USE_ANTHROPIC_MODEL?.trim() ||
  "claude-sonnet-4-20250514";

let shuttingDown = false;

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

/**
 * Fields align with convex/http.ts /browser-live-step:
 * taskId, stepNumber, screenshotBase64, url, title, thinking, evaluationPreviousGoal,
 * memory, nextGoal, interactionSummary, actionLine, phase, appendLog
 */
async function pushLiveStep(live, ingestBody) {
  if (!live?.ingestUrl?.trim() || !live?.secret || !live?.taskId) {
    return;
  }
  try {
    const r = await fetch(live.ingestUrl.trim(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Browser-Live-Secret": live.secret,
      },
      body: JSON.stringify({
        taskId: live.taskId,
        ...ingestBody,
      }),
    });
    if (!r.ok) {
      const t = await r.text();
      console.warn("[browser-use-runner] ingest", r.status, t.slice(0, 240));
    }
  } catch (e) {
    console.warn("[browser-use-runner] ingest error", e);
  }
}

function clampMaxSteps(n) {
  return Math.min(Math.max(Number.isFinite(n) ? n : 25, 1), 80);
}

function stringifyActions(actions) {
  if (!actions || !Array.isArray(actions) || actions.length === 0) {
    return undefined;
  }
  try {
    return JSON.stringify(actions);
  } catch {
    return String(actions.length);
  }
}

async function handleRun(req, res) {
  if (!RUNNER_SECRET) {
    return sendJson(res, 503, {
      error: "BROWSER_USE_RUNNER_SECRET is not configured on the runner",
    });
  }

  const headerSecret = req.headers["x-runner-secret"];
  if (headerSecret !== RUNNER_SECRET) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }

  const chunks = [];
  for await (const c of req) {
    chunks.push(c);
  }
  let body;
  try {
    const raw = Buffer.concat(chunks).toString("utf8");
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return sendJson(res, 400, { error: "Invalid JSON body" });
  }

  const taskDescription =
    typeof body.taskDescription === "string" ? body.taskDescription.trim() : "";
  if (!taskDescription) {
    return sendJson(res, 400, { error: "taskDescription is required" });
  }

  const maxSteps = clampMaxSteps(
    typeof body.maxSteps === "number"
      ? body.maxSteps
      : body.maxSteps != null
        ? Number(body.maxSteps)
        : 25,
  );
  const headless = body.headless !== false;

  const live =
    body.live &&
    typeof body.live === "object" &&
    typeof body.live.ingestUrl === "string" &&
    typeof body.live.secret === "string" &&
    typeof body.live.taskId === "string"
      ? body.live
      : undefined;

  if (!ANTHROPIC_KEY) {
    return sendJson(res, 500, {
      error: "ANTHROPIC_API_KEY is not set on the runner host",
    });
  }

  const screenshots = [];

  try {
    const llm = new ChatAnthropic({
      apiKey: ANTHROPIC_KEY,
      model: MODEL,
    });

    const browser_profile = new BrowserProfile({ headless });

    const agent = new Agent({
      task: taskDescription,
      llm,
      browser_profile,
      use_vision: true,
      register_new_step_callback: async (summary, output, step) => {
        const shot =
          summary?.screenshot && typeof summary.screenshot === "string"
            ? summary.screenshot
            : null;

        screenshots.push({
          step,
          url: typeof summary?.url === "string" ? summary.url : "",
          imageBase64: shot,
        });

        const actionLine =
          (output?.next_goal && String(output.next_goal).slice(0, 300)) ||
          (output?.action?.length
            ? `Actions: ${output.action.length}`
            : `Step ${step}`);

        await pushLiveStep(live, {
          stepNumber: step,
          phase: "acting",
          url: summary?.url,
          currentUrl: summary?.url,
          title: summary?.title,
          currentTitle: summary?.title,
          screenshotBase64: shot ?? undefined,
          thinking: output?.thinking ?? undefined,
          agentThinking: output?.thinking ?? undefined,
          evaluationPreviousGoal: output?.evaluation_previous_goal ?? undefined,
          agentEvalPreviousGoal: output?.evaluation_previous_goal ?? undefined,
          memory: output?.memory ?? undefined,
          agentMemory: output?.memory ?? undefined,
          nextGoal: output?.next_goal ?? undefined,
          agentNextGoal: output?.next_goal ?? undefined,
          interactionSummary: stringifyActions(output?.action),
          actionLine,
          appendLog: `[step ${step}] ${summary?.url ?? ""} — ${summary?.title ?? ""}\n`,
        });
      },
    });

    const history = await agent.run(maxSteps);

    const success = history.is_successful();
    const extractedData = history.final_result();
    const errors = history
      .errors()
      .filter((x) => x != null && String(x).trim().length > 0)
      .map(String);

    return sendJson(res, 200, {
      success,
      extractedData: extractedData ?? null,
      screenshots,
      errors,
      stepCount: history.number_of_steps(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[browser-use-runner]", message);
    return sendJson(res, 500, { error: message });
  }
}

const server = http.createServer(async (req, res) => {
  if (shuttingDown) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Server shutting down" }));
    return;
  }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/healthz") {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === "POST" && url.pathname === "/run") {
    return handleRun(req, res);
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(PORT, () => {
  console.log(
    `[browser-use-runner] listening on :${PORT} (POST /run, GET /healthz)`,
  );
});

function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`[browser-use-runner] ${signal}, closing…`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
