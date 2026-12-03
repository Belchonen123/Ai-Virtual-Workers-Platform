import { describe, expect, it } from "vitest";

import {
  analyzeContractText,
  applyFieldsToHtml,
  createBulkDocuments,
  diffLines,
  generateDocumentLayout,
  parseCsvRows,
  searchTemplatesByIntent,
} from "@/lib/document-automation";

describe("document automation helpers", () => {
  it("generates a layout with merge fields from natural language", () => {
    const layout = generateDocumentLayout("SOW for client project scope deadline and fee");

    expect(layout.title).toBe("Statement of Work");
    expect(layout.html).toContain("{{clientName}}");
    expect(layout.css).toContain(".document");
    expect(layout.fields.map((field) => field.key)).toContain("projectScope");
  });

  it("applies dynamic fields across document html", () => {
    const html = "<p>{{clientName}}</p><p>{{ clientName }}</p>";

    expect(applyFieldsToHtml(html, [{ key: "clientName", label: "Client", value: "Acme" }])).toBe(
      "<p>Acme</p><p>Acme</p>",
    );
  });

  it("extracts risks and obligations from contract text", () => {
    const analysis = analyzeContractText(
      "Vendor shall deliver by June 30, 2026. Client must pay within 60 days. This agreement has automatic renewal and unlimited liability.",
    );

    expect(analysis.deadlines[0]).toContain("June 30, 2026");
    expect(analysis.obligations.length).toBeGreaterThan(0);
    expect(analysis.risks.map((risk) => risk.label)).toContain("Automatic renewal");
    expect(analysis.risks.map((risk) => risk.label)).toContain("Liability exposure");
  });

  it("finds templates by intent", () => {
    const matches = searchTemplatesByIntent("I need a freelance agreement");

    expect(matches[0]?.id).toBe("freelance-agreement");
  });

  it("creates personalized documents from csv data", () => {
    const rows = parseCsvRows("clientName,fee\nAcme,$100\nBeta,$200");
    const docs = createBulkDocuments("<p>{{clientName}} owes {{fee}}</p>", rows);

    expect(docs).toHaveLength(2);
    expect(docs[1]?.html).toContain("Beta owes $200");
  });

  it("marks changed lines for version diffs", () => {
    const diff = diffLines("one\ntwo", "one\nthree");

    expect(diff.filter((line) => line.changed)).toEqual([
      { line: 2, previous: "two", current: "three", changed: true },
    ]);
  });
});
