import { describe, expect, it } from "vitest";

import { DROPPED_EMAIL_TAGS, SAFE_EMAIL_TAGS, safeLinkHref } from "./safe-html";

describe("safeLinkHref", () => {
  it("allows web and email links", () => {
    expect(safeLinkHref("https://example.com/a?b=1")).toBe(
      "https://example.com/a?b=1",
    );
    expect(safeLinkHref(" http://example.com ")).toBe("http://example.com");
    expect(safeLinkHref("mailto:hello@example.com")).toBe(
      "mailto:hello@example.com",
    );
  });

  it("blocks script and data links, including disguised ones", () => {
    expect(safeLinkHref("javascript:alert(1)")).toBeNull();
    expect(safeLinkHref("JaVaScRiPt:alert(1)")).toBeNull();
    expect(safeLinkHref(" java\nscript:alert(1)")).toBeNull();
    expect(safeLinkHref("\u0001javascript:alert(1)")).toBeNull();
    expect(safeLinkHref("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeLinkHref("vbscript:msgbox(1)")).toBeNull();
    expect(safeLinkHref("file:///etc/passwd")).toBeNull();
  });

  it("blocks empty and relative links", () => {
    expect(safeLinkHref("")).toBeNull();
    expect(safeLinkHref(null)).toBeNull();
    expect(safeLinkHref("/dashboard")).toBeNull();
    expect(safeLinkHref("//evil.example")).toBeNull();
  });
});

describe("tag lists", () => {
  it("never allows active content", () => {
    for (const tag of ["script", "iframe", "img", "style", "form", "svg"]) {
      expect(SAFE_EMAIL_TAGS.has(tag)).toBe(false);
    }
    expect(DROPPED_EMAIL_TAGS.has("script")).toBe(true);
  });
});
