import { describe, expect, it } from "vitest";

import { AI_MODELS, pickModel } from "./ai-models";

describe("pickModel", () => {
  it("uses the tier default when nothing overrides it", () => {
    expect(pickModel("quality")).toBe(AI_MODELS.quality);
    expect(pickModel("fast", undefined, "", "   ")).toBe(AI_MODELS.fast);
  });

  it("uses the first non-empty override", () => {
    expect(pickModel("standard", undefined, " custom-a ", "custom-b")).toBe(
      "custom-a",
    );
  });

  it("never ships a dated or retired model id as a default", () => {
    for (const id of Object.values(AI_MODELS)) {
      expect(id).toMatch(/^claude-(opus|sonnet|haiku)-\d+-\d+$/);
    }
  });
});
