/**
 * Merge fields: `{{ contact.firstName }}`, `{{ workspace.name }}`, etc.
 * Compatible with workflow step interpolation in `convex/workflowActions.ts`.
 */

function getPath(root: Record<string, unknown>, path: string): unknown {
  const parts = path
    .split(".")
    .map((p) => p.trim())
    .filter(Boolean);
  let cur: unknown = root;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

export function interpolateTemplate(
  template: string,
  root: Record<string, unknown>,
): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, rawPath: string) => {
    const path = String(rawPath).trim();
    const v = getPath(root, path);
    if (v === undefined || v === null) {
      return "";
    }
    if (typeof v === "object") {
      try {
        return JSON.stringify(v);
      } catch {
        return String(v);
      }
    }
    return String(v);
  });
}

/** Unique dotted paths inside `{{ ... }}`, in order of first appearance. */
export function extractMergeFieldPaths(...sources: (string | undefined)[]): string[] {
  const re = /\{\{\s*([^}]+?)\s*\}\}/g;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const text of sources) {
    if (!text) continue;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const p = m[1].trim();
      if (!p || seen.has(p)) continue;
      seen.add(p);
      out.push(p);
    }
  }
  return out;
}

export type MergeFieldOption = {
  path: string;
  label: string;
};

/** Built-in suggestions for template editors (custom fields use `contact.customFields.yourKey`). */
export const STANDARD_MERGE_FIELD_OPTIONS: MergeFieldOption[] = [
  { path: "contact.displayName", label: "Contact · Display name" },
  { path: "contact.firstName", label: "Contact · First name" },
  { path: "contact.lastName", label: "Contact · Last name" },
  { path: "contact.email", label: "Contact · Email" },
  { path: "contact.phone", label: "Contact · Phone" },
  { path: "contact.phoneE164", label: "Contact · Phone (E.164)" },
  { path: "contact.company", label: "Contact · Company" },
  { path: "contact.jobTitle", label: "Contact · Job title" },
  { path: "contact.leadStage", label: "Contact · Lead stage" },
  { path: "contact.tags", label: "Contact · Tags (JSON)" },
  { path: "workspace.name", label: "Workspace · Name" },
  { path: "workspace.slug", label: "Workspace · Slug" },
  {
    path: "workspace.defaultOutboundEmailFrom",
    label: "Workspace · Default From email",
  },
];
