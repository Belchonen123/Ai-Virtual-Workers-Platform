export type DocumentField = {
  key: string;
  label: string;
  value: string;
};

export type GeneratedDocumentLayout = {
  title: string;
  html: string;
  css: string;
  fields: DocumentField[];
};

export type ContractRisk = {
  label: string;
  severity: "low" | "medium" | "high";
  detail: string;
};

export type ContractAnalysis = {
  keyTerms: string[];
  deadlines: string[];
  obligations: string[];
  risks: ContractRisk[];
};

export type TemplateRecord = {
  id: string;
  name: string;
  description: string;
  category: string;
  fields: string[];
  aliases: string[];
};

export const documentTemplates: TemplateRecord[] = [
  {
    id: "freelance-agreement",
    name: "Freelance Services Agreement",
    description: "Scope, milestones, payment terms, IP ownership, and signatures.",
    category: "Contract",
    fields: ["clientName", "projectScope", "startDate", "fee"],
    aliases: ["freelance agreement", "contractor", "independent work", "creative services"],
  },
  {
    id: "statement-of-work",
    name: "Statement of Work",
    description: "Detailed deliverables, acceptance criteria, timeline, and change control.",
    category: "Operations",
    fields: ["clientName", "projectScope", "deadline", "owner"],
    aliases: ["sow", "project scope", "deliverables", "implementation"],
  },
  {
    id: "mutual-nda",
    name: "Mutual NDA",
    description: "Confidentiality obligations, exclusions, return of materials, and term.",
    category: "Legal",
    fields: ["clientName", "effectiveDate", "term", "jurisdiction"],
    aliases: ["confidentiality", "non disclosure", "secret", "mutual nda"],
  },
  {
    id: "invoice-cover",
    name: "Invoice Cover Letter",
    description: "Payment summary, due date, payment link, and customer notes.",
    category: "Billing",
    fields: ["clientName", "invoiceNumber", "fee", "paymentLink"],
    aliases: ["invoice", "collect payment", "billing", "stripe"],
  },
];

const fieldDictionary: Array<[RegExp, DocumentField]> = [
  [/client|customer|company/i, { key: "clientName", label: "Client name", value: "Acme Studio" }],
  [/scope|deliverable|work|project/i, { key: "projectScope", label: "Project scope", value: "Website redesign and launch support" }],
  [/deadline|due|milestone|timeline/i, { key: "deadline", label: "Deadline", value: "June 30, 2026" }],
  [/fee|price|payment|invoice|stripe/i, { key: "fee", label: "Fee", value: "$8,500" }],
  [/signature|sign|docusign|hellosign/i, { key: "signerName", label: "Signer name", value: "Jordan Lee" }],
];

export function generateDocumentLayout(description: string): GeneratedDocumentLayout {
  const normalized = description.trim() || "Freelance agreement with client details, scope, payment terms, and signatures.";
  const lower = normalized.toLowerCase();
  const fields = fieldDictionary
    .filter(([matcher]) => matcher.test(normalized))
    .map(([, field]) => field);
  const uniqueFields = fields.filter(
    (field, index, all) => all.findIndex((item) => item.key === field.key) === index,
  );
  const finalFields = uniqueFields.length > 0 ? uniqueFields : documentTemplates[0].fields.map((key) => ({
    key,
    label: key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase()),
    value: key === "fee" ? "$5,000" : `{{${key}}}`,
  }));
  const title = lower.includes("nda")
    ? "Mutual Confidentiality Agreement"
    : lower.includes("invoice")
      ? "Payment Authorization Document"
      : lower.includes("sow") || lower.includes("statement")
        ? "Statement of Work"
        : "Freelance Services Agreement";

  const variableRows = finalFields
    .map((field) => `<tr><th>${field.label}</th><td>{{${field.key}}}</td></tr>`)
    .join("\n          ");

  return {
    title,
    fields: finalFields,
    html: `<article class="document">
  <header class="document-header">
    <p class="eyebrow">AI generated template</p>
    <h1>${title}</h1>
    <p>This document is prepared for {{clientName}} and covers {{projectScope}}.</p>
  </header>
  <section>
    <h2>Commercial terms</h2>
    <table>
      <tbody>
          ${variableRows}
      </tbody>
    </table>
  </section>
  <section>
    <h2>Approvals</h2>
    <p>Signer: {{signerName}}</p>
    <div class="signature-line">Signature</div>
  </section>
</article>`,
    css: `.document {
  max-width: 760px;
  margin: 0 auto;
  color: #171717;
  font: 14px/1.55 Inter, system-ui, sans-serif;
}
.document-header {
  border-bottom: 2px solid #1d4ed8;
  padding-bottom: 20px;
}
.eyebrow {
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
h1 {
  font-size: 30px;
  margin: 0 0 8px;
}
section {
  margin-top: 24px;
}
table {
  border-collapse: collapse;
  width: 100%;
}
th,
td {
  border: 1px solid #d4d4d4;
  padding: 10px 12px;
  text-align: left;
}
.signature-line {
  border-top: 1px solid #171717;
  margin-top: 44px;
  padding-top: 8px;
  width: 280px;
}`,
  };
}

export function applyFieldsToHtml(html: string, fields: DocumentField[]) {
  return fields.reduce((next, field) => {
    const token = new RegExp(`{{\\s*${field.key}\\s*}}`, "g");
    return next.replace(token, field.value);
  }, html);
}

export function analyzeContractText(text: string): ContractAnalysis {
  const source = text.trim();
  const sentences = source
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const keyTerms = sentences.filter((sentence) => /fee|payment|term|confidential|jurisdiction|ownership|liabil/i.test(sentence)).slice(0, 5);
  const deadlines = sentences.filter((sentence) => /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|january|february|march|april|may|june|july|august|september|october|november|december|within \d+ days|deadline|due/i.test(sentence)).slice(0, 5);
  const obligations = sentences.filter((sentence) => /\bshall\b|\bmust\b|\brequired\b|\bobligation\b|\bresponsible\b/i.test(sentence)).slice(0, 6);
  const risks: ContractRisk[] = [];

  if (/auto[- ]?renew|automatic renewal/i.test(source)) {
    risks.push({ label: "Automatic renewal", severity: "medium", detail: "Renewal language needs clear notice and cancellation dates." });
  }
  if (/unlimited liability|indemnif/i.test(source)) {
    risks.push({ label: "Liability exposure", severity: "high", detail: "Indemnity or liability terms may exceed the document value." });
  }
  if (/net\s*60|within 60 days|within sixty days/i.test(source)) {
    risks.push({ label: "Slow payment", severity: "medium", detail: "Payment term may create cash-flow risk." });
  }
  if (!/termination|cancel/i.test(source)) {
    risks.push({ label: "Missing termination", severity: "low", detail: "No clear termination or cancellation clause was detected." });
  }

  return {
    keyTerms: keyTerms.length ? keyTerms : ["No explicit commercial terms detected yet."],
    deadlines: deadlines.length ? deadlines : ["No deadlines detected yet."],
    obligations: obligations.length ? obligations : ["No obligations detected yet."],
    risks,
  };
}

export function searchTemplatesByIntent(query: string) {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return documentTemplates
    .map((template) => {
      const haystack = [
        template.name,
        template.description,
        template.category,
        ...template.fields,
        ...template.aliases,
      ].join(" ").toLowerCase();
      const score = terms.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0);
      return { template, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ template }) => template);
}

export function parseCsvRows(csv: string): Record<string, string>[] {
  const lines = csv
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(",").map((cell) => cell.trim()));
  const [headers, ...rows] = lines;
  if (!headers || headers.length === 0) return [];
  return rows
    .filter((row) => row.some(Boolean))
    .map((row) =>
      headers.reduce<Record<string, string>>((record, header, index) => {
        record[header] = row[index] ?? "";
        return record;
      }, {}),
    );
}

export function createBulkDocuments(html: string, rows: Record<string, string>[]) {
  return rows.map((row, index) => {
    const fields = Object.entries(row).map(([key, value]) => ({ key, label: key, value }));
    return {
      id: `doc-${index + 1}`,
      title: row.clientName || row.client || `Document ${index + 1}`,
      html: applyFieldsToHtml(html, fields),
    };
  });
}

export function diffLines(previous: string, current: string) {
  const before = previous.split(/\r?\n/);
  const after = current.split(/\r?\n/);
  const max = Math.max(before.length, after.length);
  return Array.from({ length: max }, (_, index) => ({
    line: index + 1,
    previous: before[index] ?? "",
    current: after[index] ?? "",
    changed: (before[index] ?? "") !== (after[index] ?? ""),
  }));
}
