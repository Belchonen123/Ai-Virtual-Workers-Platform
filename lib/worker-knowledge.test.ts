import { describe, expect, it } from "vitest";
import { isTextLikeFile, tidyExtractedText, withReference } from "./worker-knowledge";

describe("isTextLikeFile", () => {
  it("accepts text types and common text extensions", () => {
    expect(isTextLikeFile("prices.csv", "application/vnd.ms-excel")).toBe(true);
    expect(isTextLikeFile("notes", "text/plain")).toBe(true);
    expect(isTextLikeFile("faq.MD", "")).toBe(true);
    expect(isTextLikeFile("data.json", "application/json")).toBe(true);
  });
  it("rejects binary files", () => {
    expect(isTextLikeFile("catalog.pdf", "application/pdf")).toBe(false);
    expect(isTextLikeFile("photo.png", "image/png")).toBe(false);
  });
});

describe("tidyExtractedText", () => {
  it("normalizes line endings and blank runs", () => {
    expect(tidyExtractedText("a  \r\nb\r\n\r\n\r\n\r\nc\n")).toBe("a\nb\n\nc");
  });
});

describe("withReference", () => {
  it("appends reference material when there is some", () => {
    const out = withReference("Check the price.", "Vacuum: $99");
    expect(out.startsWith("Check the price.")).toBe(true);
    expect(out).toContain("Vacuum: $99");
  });
  it("leaves the task alone when there is none", () => {
    expect(withReference("Check the price.", "  ")).toBe("Check the price.");
  });
});
