import Papa from "papaparse";

export const MAX_CONTACT_IMPORT_ROWS = 5000;

/** Keys after normalizeHeader (lowercase, no spaces). */
const HEADER_TO_FIELD: Record<string, keyof CsvImportMutationRow> = {
  displayname: "displayName",
  firstname: "firstName",
  lastname: "lastName",
  email: "email",
  phone: "phone",
  company: "company",
  jobtitle: "jobTitle",
  leadstage: "leadStage",
  tags: "tags",
  notes: "notes",
};

export type CsvImportMutationRow = {
  displayName: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
  jobTitle?: string;
  leadStage?: string;
  tags?: string;
  notes?: string;
};

export function normalizeImportHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, "");
}

export type ParsedContactsImport = {
  rows: CsvImportMutationRow[];
  parseErrors: string[];
  headerError: string | null;
  truncated: boolean;
};

export function parseContactsImportCsv(fileText: string): ParsedContactsImport {
  const parseErrors: string[] = [];
  const parsed = Papa.parse<Record<string, unknown>>(fileText, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => String(h).trim(),
  });

  for (const err of parsed.errors) {
    if (err.message) {
      parseErrors.push(
        err.row != null
          ? `Row ${err.row}: ${err.message}`
          : err.message,
      );
    }
  }

  const fields = parsed.meta.fields?.filter(Boolean) ?? [];
  if (fields.length === 0) {
    return {
      rows: [],
      parseErrors,
      headerError: "No columns found in CSV.",
      truncated: false,
    };
  }

  const hasDisplay = fields.some(
    (f) => HEADER_TO_FIELD[normalizeImportHeader(f)] === "displayName",
  );
  if (!hasDisplay) {
    return {
      rows: [],
      parseErrors,
      headerError:
        'Missing required column "displayName" (recognized case-insensitively, e.g. displayName, Display Name).',
      truncated: false,
    };
  }

  const allRows: CsvImportMutationRow[] = [];
  for (const raw of parsed.data) {
    if (!raw || typeof raw !== "object") continue;
    const partial: Partial<CsvImportMutationRow> = {};
    for (const [header, cell] of Object.entries(raw)) {
      const field = HEADER_TO_FIELD[normalizeImportHeader(header)];
      if (!field) continue;
      const s = cell == null ? "" : String(cell).trim();
      if (field === "displayName") {
        partial.displayName = s;
      } else if (s === "") {
        continue;
      } else {
        (partial as Record<string, string>)[field] = s;
      }
    }
    allRows.push({
      displayName: partial.displayName ?? "",
      firstName: partial.firstName,
      lastName: partial.lastName,
      email: partial.email,
      phone: partial.phone,
      company: partial.company,
      jobTitle: partial.jobTitle,
      leadStage: partial.leadStage,
      tags: partial.tags,
      notes: partial.notes,
    });
  }

  const truncated = allRows.length > MAX_CONTACT_IMPORT_ROWS;
  const rows = allRows.slice(0, MAX_CONTACT_IMPORT_ROWS);

  return {
    rows,
    parseErrors,
    headerError: null,
    truncated,
  };
}

export const CONTACT_IMPORT_TEMPLATE_CSV = [
  "displayName,firstName,lastName,email,phone,company,jobTitle,leadStage,tags,notes",
  'Example Person,Jane,Doe,jane@example.com,+1 (555) 123-4567,Acme Inc,Director,qualified,"vip, newsletter",Warm lead from webinar',
].join("\n");
