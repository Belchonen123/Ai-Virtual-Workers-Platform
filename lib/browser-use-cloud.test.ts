import { describe, expect, it } from "vitest";
import {
  describeRunEvent,
  isTerminalRunStatus,
  liveViewUrlFromEvent,
  readCloudRun,
  readCloudRunEvents,
} from "./browser-use-cloud";

describe("readCloudRun", () => {
  it("reads the fields the app uses", () => {
    expect(
      readCloudRun({ id: "r1", status: "completed", result: "Done", output: { items: [] }, liveUrl: "https://live.example/x" }),
    ).toEqual({ status: "completed", result: "Done", output: { items: [] }, error: null, liveUrl: "https://live.example/x" });
  });
  it("is safe on junk", () => {
    expect(readCloudRun(null)).toEqual({ status: "", result: null, output: null, error: null, liveUrl: null });
    expect(readCloudRun({ status: 5, error: "" }).status).toBe("");
  });
});

describe("isTerminalRunStatus", () => {
  it("knows when to stop polling", () => {
    expect(isTerminalRunStatus("completed")).toBe(true);
    expect(isTerminalRunStatus("failed")).toBe(true);
    expect(isTerminalRunStatus("cancelled")).toBe(true);
    expect(isTerminalRunStatus("running")).toBe(false);
    expect(isTerminalRunStatus("")).toBe(false);
  });
});

describe("run events", () => {
  const page = readCloudRunEvents({
    events: [
      { id: 1, type: "browser.ready", data: { live_view_url: "https://live.browser-use.com/abc" } },
      { id: 2, type: "tool.started", data: { tool: "click", url: "https://shop.example" } },
      { id: 3, type: "run.completed", data: {} },
      { type: 7 },
      "junk",
    ],
    nextAfter: 3,
    hasMore: false,
  });
  it("keeps well-formed events and the cursor", () => {
    expect(page.events.map((e) => e.type)).toEqual(["browser.ready", "tool.started", "run.completed"]);
    expect(page.nextAfter).toBe(3);
    expect(page.hasMore).toBe(false);
  });
  it("finds the live view link without printing it in the log", () => {
    expect(liveViewUrlFromEvent(page.events[0])).toBe("https://live.browser-use.com/abc");
    expect(liveViewUrlFromEvent(page.events[1])).toBeNull();
    expect(describeRunEvent(page.events[0])).toBe("Browser ready");
  });
  it("describes what the agent says and does, and skips plumbing", () => {
    const ev = (type: string, data: Record<string, unknown>) => ({ id: 1, type, data });
    expect(describeRunEvent(ev("run.created", { model: "bu-fast" }))).toBe("Run created (model bu-fast)");
    expect(
      describeRunEvent(ev("core.event", { type: "text", part: '{"text":"I will open the page  and read it"}' })),
    ).toBe("I will open the page and read it");
    expect(
      describeRunEvent(
        ev("core.event", { type: "tool_use", part: { tool: "browser", state: { input: { url: "https://example.com" } } } }),
      ),
    ).toBe("Using browser: https://example.com");
    expect(describeRunEvent(ev("core.event", { type: "tool_use", part: '{"tool":"skill","state":{"tru' }))).toBeNull();
    expect(describeRunEvent(ev("core.event", { type: "step_start", part: "{}" }))).toBeNull();
    expect(describeRunEvent(ev("llm.request", { model: "x" }))).toBeNull();
    expect(describeRunEvent(page.events[2])).toBe("Run completed");
  });
  it("is safe on junk", () => {
    expect(readCloudRunEvents(null)).toEqual({ events: [], nextAfter: null, hasMore: false });
  });
});
