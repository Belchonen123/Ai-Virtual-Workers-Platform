import { describe, expect, it } from "vitest";

import { isDemoWorker, splitDemoWorkers } from "./demo-workers";

describe("isDemoWorker", () => {
  it("recognises workers created by the public demo", () => {
    expect(isDemoWorker({ name: "Demo · Custom scenario" })).toBe(true);
    expect(isDemoWorker({ name: "  demo · Intake Coordinator" })).toBe(true);
    expect(isDemoWorker({ name: "Anything", config: { demo: true } })).toBe(true);
  });

  it("leaves real workers alone", () => {
    expect(isDemoWorker({ name: "Intake Coordinator" })).toBe(false);
    expect(isDemoWorker({ name: "Demo day follow-up caller" })).toBe(false);
    expect(isDemoWorker({ name: null, config: { demo: false } })).toBe(false);
    expect(isDemoWorker({})).toBe(false);
  });
});

describe("splitDemoWorkers", () => {
  it("keeps order within each group", () => {
    const rows = [
      { worker: { name: "Demo · A" } },
      { worker: { name: "Billing Confirmer" } },
      { worker: { name: "Demo · B" } },
      { worker: { name: "Intake Coordinator" } },
    ];
    const { own, demo } = splitDemoWorkers(rows);
    expect(own.map((r) => r.worker.name)).toEqual([
      "Billing Confirmer",
      "Intake Coordinator",
    ]);
    expect(demo.map((r) => r.worker.name)).toEqual(["Demo · A", "Demo · B"]);
  });
});
