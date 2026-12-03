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

export type CloudRunEvent = { id: number; type: string; data: Record<string, unknown> };

export type CloudRunEventsPage = {
  events: CloudRunEvent[];
  /** Cursor for the next read; null when nothing new arrived. */
  nextAfter: number | null;
  hasMore: boolean;
};

export function readCloudRunEvents(json: unknown): CloudRunEventsPage {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const events: CloudRunEvent[] = [];
  for (const raw of Array.isArray(o.events) ? o.events : []) {
    if (!raw || typeof raw !== "object") continue;
    const e = raw as Record<string, unknown>;
    if (typeof e.type !== "string") continue;
    events.push({
      id: typeof e.id === "number" ? e.id : 0,
      type: e.type,
      data: e.data && typeof e.data === "object" ? (e.data as Record<string, unknown>) : {},
    });
  }
  return {
    events,
    nextAfter: typeof o.nextAfter === "number" ? o.nextAfter : null,
    hasMore: o.hasMore === true,
  };
}

/** One page of a run's ordered events, read after the given cursor. */
export async function getCloudRunEvents(
  apiKey: string,
  runId: string,
  after?: number,
): Promise<CloudRunEventsPage> {
  const query = after === undefined ? "" : `?after=${after}`;
  const res = await fetch(`${RUNS_URL}/${encodeURIComponent(runId)}/events${query}`, {
    headers: { "X-Browser-Use-API-Key": apiKey },
  });
  if (!res.ok) return { events: [], nextAfter: null, hasMore: false };
  return readCloudRunEvents(await res.json().catch(() => ({})));
}

/** The live browser view link, present on browser.ready / browser.reattached. */
export function liveViewUrlFromEvent(event: CloudRunEvent): string | null {
  if (event.type !== "browser.ready" && event.type !== "browser.reattached") return null;
  const url = event.data.live_view_url ?? event.data.liveViewUrl;
  return typeof url === "string" && /^https:\/\//.test(url) ? url : null;
}

/** Event payload values often arrive as JSON text; read them either way. */
function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") return value as Record<string, unknown>;
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
    } catch {
      /* truncated JSON: treat as empty */
    }
  }
  return {};
}

function oneLine(value: unknown, max = 220): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

/**
 * A short line for the activity log, or null for plumbing nobody needs to read
 * (dispatching, model requests, file syncing). Never includes the live view link.
 */
export function describeRunEvent(event: CloudRunEvent): string | null {
  const d = event.data;
  switch (event.type) {
    case "run.created":
      return oneLine(d.model) ? `Run created (model ${oneLine(d.model)})` : "Run created";
    case "browser.ready":
      return "Browser ready";
    case "browser.reattached":
      return "Reusing the open browser";
    case "run.completed":
      return "Run completed";
    case "run.failed":
      return `Run failed${oneLine(d.error) ? `: ${oneLine(d.error)}` : ""}`;
    case "run.cancelled":
      return "Run stopped";
    case "core.event": {
      const part = asObject(d.part);
      if (d.type === "text" && oneLine(part.text)) return oneLine(part.text);
      if (d.type === "tool_use" && oneLine(part.tool)) {
        const input = asObject(asObject(part.state).input);
        const detail =
          oneLine(input.url, 120) || oneLine(input.description, 120) || oneLine(input.command, 120) || oneLine(input.name, 120);
        return detail ? `Using ${oneLine(part.tool, 40)}: ${detail}` : `Using ${oneLine(part.tool, 40)}`;
      }
      return null;
    }
    default:
      return null;
  }
}

/** Asks Browser Use to stop a run. Returns false when it could not be stopped. */
export async function cancelCloudRun(apiKey: string, runId: string): Promise<boolean> {
  const res = await fetch(`${RUNS_URL}/${encodeURIComponent(runId)}/cancel`, {
    method: "POST",
    headers: { "X-Browser-Use-API-Key": apiKey },
  });
  return res.ok;
}
