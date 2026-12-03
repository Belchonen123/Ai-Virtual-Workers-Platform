import type { MergeFieldOption } from "./templateInterpolation";
import { STANDARD_MERGE_FIELD_OPTIONS } from "./templateInterpolation";

/**
 * Keys on the workspace merge branch; values from `customValues` must not replace these.
 */
export const WORKSPACE_MERGE_RESERVED_KEYS = new Set([
  "_id",
  "name",
  "slug",
  "defaultOutboundEmailFrom",
  "customValues",
]);

export type WorkspaceLikeForMerge = {
  _id: string;
  name: string;
  slug: string;
  defaultOutboundEmailFrom?: string | null;
  customValues?: Record<string, unknown> | null;
};

/**
 * Branch merged under `workspace` in template roots. Shallow keys from `customValues`
 * are exposed as `{{workspace.bookingUrl}}` etc., in addition to `workspace.customValues.*`
 * for nested paths.
 */
export function workspaceBranchForTemplateRoot(
  workspace: WorkspaceLikeForMerge | null,
): Record<string, unknown> {
  if (!workspace) {
    return {};
  }
  const customRaw = workspace.customValues;
  const custom =
    customRaw && typeof customRaw === "object" && !Array.isArray(customRaw)
      ? (customRaw as Record<string, unknown>)
      : {};

  const fromCustom: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(custom)) {
    if (!k || WORKSPACE_MERGE_RESERVED_KEYS.has(k)) {
      continue;
    }
    fromCustom[k] = val;
  }

  return {
    _id: workspace._id,
    name: workspace.name,
    slug: workspace.slug,
    defaultOutboundEmailFrom: workspace.defaultOutboundEmailFrom ?? "",
    customValues: { ...custom },
    ...fromCustom,
  };
}

export function listTopLevelKeysFromJsonObject(
  obj: Record<string, unknown> | null | undefined,
): string[] {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return [];
  }
  return Object.keys(obj).filter((k) => k.length > 0);
}

export function mergeFieldCatalog(opts: {
  contactCustomFieldKeys: string[];
  workspaceCustomValueKeys: string[];
}): MergeFieldOption[] {
  const fromWorkspace = opts.workspaceCustomValueKeys
    .filter(Boolean)
    .map((k) => ({
      path: `workspace.${k}`,
      label: `Workspace · ${k}`,
    }));
  const fromContact = opts.contactCustomFieldKeys
    .filter(Boolean)
    .map((k) => ({
      path: `contact.customFields.${k}`,
      label: `Contact · Custom · ${k}`,
    }));
  return [...STANDARD_MERGE_FIELD_OPTIONS, ...fromWorkspace, ...fromContact];
}
