import { describe, expect, it } from "vitest";
import {
  DEMO_NOTICE,
  deliveryDecision,
  followUpSmsText,
  isValidEmail,
  normalizePhone,
  parseAllowlist,
  parseCatalogItems,
  parseFollowUpDraft,
  parseFollowUpPlan,
  renderFollowUpEmail,
  resolveFollowUpMode,
} from "./follow-up";

describe("resolveFollowUpMode", () => {
  it("defaults to demo for missing or unknown values", () => {
    expect(resolveFollowUpMode(undefined)).toBe("demo");
    expect(resolveFollowUpMode("")).toBe("demo");
    expect(resolveFollowUpMode("production")).toBe("demo");
  });
  it("accepts live and off, case-insensitively", () => {
    expect(resolveFollowUpMode(" LIVE ")).toBe("live");
    expect(resolveFollowUpMode("off")).toBe("off");
  });
});

describe("recipients", () => {
  it("validates email addresses", () => {
    expect(isValidEmail("john@example.com")).toBe(true);
    expect(isValidEmail("john at example dot com")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });
  it("normalizes US phone numbers", () => {
    expect(normalizePhone("(555) 010-1234")).toBe("+15550101234");
    expect(normalizePhone("1 555 010 1234")).toBe("+15550101234");
    expect(normalizePhone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalizePhone("12345")).toBeNull();
  });
  it("parses a mixed allowlist", () => {
    expect(parseAllowlist("Demo@Example.com, 555-010-1234; ")).toEqual([
      "demo@example.com",
      "+15550101234",
    ]);
    expect(parseAllowlist(undefined)).toEqual([]);
  });
});

describe("deliveryDecision", () => {
  const allowlist = parseAllowlist("demo@example.com,5550101234");
  it("sends to allowlisted recipients in demo mode", () => {
    expect(deliveryDecision({ mode: "demo", allowlist, recipient: "DEMO@example.com" }).send).toBe(true);
    expect(deliveryDecision({ mode: "demo", allowlist, recipient: "+1 (555) 010-1234" }).send).toBe(true);
  });
  it("holds everyone else in demo mode", () => {
    const d = deliveryDecision({ mode: "demo", allowlist, recipient: "stranger@example.com" });
    expect(d.send).toBe(false);
    expect(d.reason).toMatch(/held/);
  });
  it("holds everything when the allowlist is empty", () => {
    expect(deliveryDecision({ mode: "demo", allowlist: [], recipient: "demo@example.com" }).send).toBe(false);
  });
  it("sends in live mode and never when off", () => {
    expect(deliveryDecision({ mode: "live", allowlist: [], recipient: "stranger@example.com" }).send).toBe(true);
    expect(deliveryDecision({ mode: "off", allowlist, recipient: "demo@example.com" }).send).toBe(false);
  });
});

describe("parseFollowUpPlan", () => {
  it("reads a fenced JSON plan", () => {
    const plan = parseFollowUpPlan(
      '```json\n{"promised":true,"what":"catalog and quote","recipientEmail":"John@Example.com","recipientName":"John","senderCompany":"Surftronics","senderName":"Alex","researchQuery":"vacuum cleaners"}\n```',
    );
    expect(plan.promised).toBe(true);
    expect(plan.recipientEmail).toBe("john@example.com");
    expect(plan.researchQuery).toBe("vacuum cleaners");
  });
  it("reads scheduling fields and drops malformed times", () => {
    const plan = parseFollowUpPlan(
      '{"promised":false,"appointmentLocal":"2026-12-08T14:00:00","appointmentPurpose":"Demo","callbackRequested":true,"callbackLocal":"tomorrow","callbackNote":"Send quote"}',
    );
    expect(plan.appointmentLocal).toBe("2026-12-08T14:00");
    expect(plan.callbackRequested).toBe(true);
    expect(plan.callbackLocal).toBe("");
    expect(plan.callbackNote).toBe("Send quote");
  });
  it("ignores a sentence of working-out before the JSON", () => {
    const plan = parseFollowUpPlan(
      'Now is Thu 2026-12-03, so "this Thursday" is 2026-12-10.\n\n{"promised":false,"appointmentLocal":"2026-12-10T11:00","recipientEmail":"sam@example.com"}\nDone.',
    );
    expect(plan.appointmentLocal).toBe("2026-12-10T11:00");
    expect(plan.recipientEmail).toBe("sam@example.com");
  });
  it("treats anything but true as not promised", () => {
    expect(parseFollowUpPlan('{"promised":"yes"}').promised).toBe(false);
  });
  it("throws on non-objects", () => {
    expect(() => parseFollowUpPlan("[]")).toThrow();
    expect(() => parseFollowUpPlan("not json")).toThrow();
  });
});

describe("parseCatalogItems", () => {
  it("keeps named rows, drops bad urls, caps at 8", () => {
    const items = parseCatalogItems({
      items: [
        { name: "Vac A", price: "$99.00", url: "https://shop.example/a" },
        { name: "Vac B", price: "$120", url: "javascript:alert(1)" },
        { price: "$5" },
        ...Array.from({ length: 10 }, (_, i) => ({ name: `Extra ${i}` })),
      ],
    });
    expect(items).toHaveLength(8);
    expect(items[0]).toEqual({ name: "Vac A", price: "$99.00", url: "https://shop.example/a" });
    expect(items[1].url).toBe("");
  });
  it("returns an empty list for junk", () => {
    expect(parseCatalogItems(null)).toEqual([]);
    expect(parseCatalogItems("nope")).toEqual([]);
  });
});

describe("renderFollowUpEmail", () => {
  const draft = parseFollowUpDraft(
    JSON.stringify({
      subject: "Your catalog",
      greeting: "Hi John,",
      paragraphs: ["Thanks for your time <today>.", "A specialist will confirm pricing."],
      signoff: "Alex\nSurftronics",
    }),
  );
  it("adds the demo notice and the list note, and escapes html", () => {
    const { html, text } = renderFollowUpEmail({
      draft,
      items: [{ name: 'Vac "Pro"', price: "$99", url: "https://shop.example/a" }],
      demo: true,
    });
    expect(html).toContain(DEMO_NOTICE);
    expect(html).toContain("&lt;today&gt;");
    expect(html).toContain("Vac &quot;Pro&quot;");
    expect(html).toContain('href="https://shop.example/a"');
    expect(text).toContain("- Vac \"Pro\" ($99) https://shop.example/a");
    expect(text).toContain("Alex\nSurftronics");
  });
  it("omits the table and demo notice when not needed", () => {
    const { html } = renderFollowUpEmail({ draft, items: [], demo: false });
    expect(html).not.toContain("<table");
    expect(html).not.toContain(DEMO_NOTICE);
  });
  it("rejects a draft without a subject or body", () => {
    expect(() => parseFollowUpDraft('{"subject":"","paragraphs":["x"]}')).toThrow();
    expect(() => parseFollowUpDraft('{"subject":"s","paragraphs":[]}')).toThrow();
  });
});

describe("followUpSmsText", () => {
  it("uses first name, sender and the demo tag", () => {
    expect(
      followUpSmsText({ recipientName: "John Dove", senderName: "Alex", senderCompany: "Surftronics", demo: true }),
    ).toBe("Hi John, this is Alex from Surftronics. I just emailed the information we discussed on our call. (Demo message)");
  });
  it("falls back when names are missing", () => {
    expect(followUpSmsText({ recipientName: "", senderName: "", senderCompany: "", demo: false })).toBe(
      "Hi, we just emailed the information we discussed on our call.",
    );
  });
});
