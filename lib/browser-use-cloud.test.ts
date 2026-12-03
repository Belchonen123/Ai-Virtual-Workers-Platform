import { describe, expect, it } from "vitest";
import { isTerminalRunStatus, readCloudRun } from "./browser-use-cloud";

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
