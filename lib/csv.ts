/**
 * Build RFC 4180-style CSV with UTF-8 BOM (Excel) and CRLF line endings.
 */
function escapeCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

function cellValue(raw: unknown): string {
  if (raw === null || raw === undefined) {
    return "";
  }
  if (typeof raw === "string") {
    return raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  }
  if (typeof raw === "number") {
    return String(raw);
  }
  if (typeof raw === "boolean") {
    return raw ? "true" : "false";
  }
  if (typeof raw === "bigint") {
    return String(raw);
  }
  return JSON.stringify(raw).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function toCsv(
  rows: Record<string, unknown>[],
  columns?: string[],
): string {
  const bom = "\uFEFF";
  if (rows.length === 0) {
    const header = columns?.length ? columns.join(",") : "";
    return bom + (header ? `${header}\r\n` : "");
  }

  let keys: string[];
  if (columns && columns.length > 0) {
    keys = [...columns];
  } else {
    const seen = new Set<string>();
    const order: string[] = [];
    for (const row of rows) {
      for (const k of Object.keys(row)) {
        if (!seen.has(k)) {
          seen.add(k);
          order.push(k);
        }
      }
    }
    keys = order;
  }

  const headerLine = keys.map((k) => escapeCell(k)).join(",");
  const bodyLines = rows.map((row) =>
    keys.map((k) => escapeCell(cellValue(row[k]))).join(","),
  );

  return bom + [headerLine, ...bodyLines].join("\r\n") + "\r\n";
}
