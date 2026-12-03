import type { MergeFieldOption } from "./templateInterpolation";
import {
  mergeFieldCatalog as mergeFieldCatalogImpl,
  workspaceBranchForTemplateRoot,
} from "./merge-fields";

/** Shape returned by `contacts.mergeProfile` (and compatible contact rows). */
export type MergeProfileContact = {
  _id: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  phoneE164: string | null;
  jobTitle: string | null;
  company: string | null;
  leadStage: string | null;
  tags: string[];
  customFields: Record<string, string>;
  workspaceId: string | null;
};

export type MergeProfileWorkspace = {
  _id: string;
  name: string;
  slug: string;
  defaultOutboundEmailFrom?: string | null;
  customValues?: Record<string, unknown> | null;
};

/**
 * Template root for inbox / contact composers (matches workflow `buildTemplateRoot`
 * branches for `contact` and `workspace` only).
 */
export function buildComposerTemplateRoot(
  contact: MergeProfileContact | null,
  workspace: MergeProfileWorkspace | null,
): Record<string, unknown> {
  const cf = contact?.customFields ?? {};
  return {
    contact: contact
      ? {
          _id: contact._id,
          displayName: contact.displayName,
          email: contact.email ?? "",
          phone: contact.phone ?? "",
          phoneE164: contact.phoneE164 ?? "",
          firstName: contact.firstName ?? "",
          lastName: contact.lastName ?? "",
          tags: contact.tags ?? [],
          leadStage: contact.leadStage ?? "",
          company: contact.company ?? "",
          jobTitle: contact.jobTitle ?? "",
          customFields: { ...cf },
          workspaceId: contact.workspaceId ?? null,
        }
      : {},
    workspace: workspaceBranchForTemplateRoot(workspace),
    trigger: {},
    run: {},
  };
}

/** @deprecated Prefer `mergeFieldCatalog` from `@/lib/merge-fields`. */
export function mergeFieldCatalogWithCustomKeys(
  contactCustomFieldKeys: string[],
  workspaceCustomValueKeys: string[] = [],
): MergeFieldOption[] {
  return mergeFieldCatalogImpl({
    contactCustomFieldKeys,
    workspaceCustomValueKeys,
  });
}
