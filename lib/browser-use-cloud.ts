/**
 * Browser Use Cloud (browser-use.com), agent API v4.
 * Docs: https://docs.browser-use.com/cloud/agent/quickstart.md
 *
 * A run is created with POST /api/v4/runs and read with GET /api/v4/runs/{id}
 * until `status` is completed, failed or cancelled.
 */
const RUNS_URL = "https://api.browser-use.com/api/v4/runs";

export type CloudRun = {
  /** completed | failed | cancelled | anything else means still working */
  status: string;
  /** The agent's text answer. */
  result: string | null;
  /** Parsed JSON when an output schema was passed. */
  output: unknown;
  error: string | null;
  liveUrl: string | null;
};

export function browserUseCloudKey(): string | null {
  return process.env.BROWSER_USE_API_KEY?.trim() || null;
}

export function isTerminalRunStatus(status: string): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

/** Maps the API's run object onto the few fields this app uses. */
export function readCloudRun(json: unknown): CloudRun {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
  return {
    status: text(o.status) ?? "",
    result: text(o.result),
    output: o.output ?? null,
    error: text(o.error),
    liveUrl: text(o.liveUrl) ?? text(o.live_url),
  };
}

export async function createCloudRun(
  apiKey: string,
  args: { task: string; outputSchema?: Record<string, unknown> },
): Promise<string> {
  const body: Record<string, unknown> = { task: args.task };
  if (args.outputSchema) body.outputSchema = args.outputSchema;
  const model = process.env.BROWSER_USE_CLOUD_MODEL?.trim();
  if (model) body.model = model;
  const res = await fetch(RUNS_URL, {
    method: "POST",
    headers: { "X-Browser-Use-API-Key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let id = "";
  try {
    id = String((JSON.parse(raw) as { id?: unknown }).id ?? "");
  } catch {
    /* handled below */
  }
  if (!res.ok || !id) {
    throw new Error(`Browser Use Cloud did not start the run (HTTP ${res.status}): ${raw.slice(0, 200)}`);
  }
  return id;
}

export async function getCloudRun(apiKey: string, runId: string): Promise<CloudRun> {
  const res = await fetch(`${RUNS_URL}/${encodeURIComponent(runId)}`, {
    headers: { "X-Browser-Use-API-Key": apiKey },
  });
  if (!res.ok) {
    // A 4xx will not fix itself; 5xx and rate limits are worth another poll.
    const fatal = res.status >= 400 && res.status < 500 && res.status !== 429;
    return { status: fatal ? "failed" : "", result: null, output: null, error: `HTTP ${res.status}`, liveUrl: null };
  }
  return readCloudRun(await res.json().catch(() => ({})));
}
