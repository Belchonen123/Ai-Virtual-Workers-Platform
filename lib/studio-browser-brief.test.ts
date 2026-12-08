import { describe, expect, it } from "vitest";
import { studioBrowserConfig } from "./studio-browser-brief";
import { getTemplateById } from "./worker-templates";

describe("browser worker design in Studio", () => {
  const template = getTemplateById("scheduling_assistant");
  it("previews the existing template brief and preserves its other browser settings", () => {
    expect(studioBrowserConfig(template, "A new description", null)).toEqual({
      enabled: true, ...template!.browserUseConfig,
    });
  });
  it("applies an edited brief to the configuration without rewriting the template", () => {
    const original = template!.browserUseConfig!.naturalLanguageTask;
    expect(studioBrowserConfig(template, "Summary", "Read the fictional timetable.")).toEqual({
      enabled: true, ...template!.browserUseConfig, naturalLanguageTask: "Read the fictional timetable.",
    });
    expect(template!.browserUseConfig!.naturalLanguageTask).toBe(original);
  });
  it("follows the scratch description until the author edits; clearing an edit stays blank", () => {
    expect(studioBrowserConfig(undefined, "Fresh summary", null).naturalLanguageTask).toBe("Fresh summary");
    expect(studioBrowserConfig(undefined, "Fresh summary", "").naturalLanguageTask).toBe("");
  });
});
