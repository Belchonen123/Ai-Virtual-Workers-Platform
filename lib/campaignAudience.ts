/**
 * Campaign audience: contact smart-list style filters (aligned with Contacts table semantics).
 * Used by P8.2 `campaigns` + dashboard wizard.
 */

export type CampaignAudience =
  | {
      kind: "contact_filter";
      filter: ContactFilter;
    }
  | {
      kind: "contact_ids";
      /** Explicit Convex contact ids (must belong to workspace — enforced server-side). */
      contactIds: string[];
    };

export type ContactFilter = {
  /** Match any of these lead stage keys (empty = no stage filter). */
  leadStageIn?: string[];
  /** Contact must have every tag. */
  tagsAll?: string[];
  /** Contact must have at least one tag. */
  tagsAny?: string[];
  /** Case-insensitive substring on displayName or email. */
  searchContains?: string;
  /** Require non-empty email. */
  hasEmail?: boolean;
  /** Require phone (E.164 or raw). */
  hasPhone?: boolean;
  /** Include archived contacts (default false). */
  includeArchived?: boolean;
  /** Include contacts tagged actualizer_demo (default false). */
  includeDemo?: boolean;
};

export type ContactRowForAudience = {
  _id: string;
  workspaceId?: string;
  displayName: string;
  email?: string | null;
  phone?: string | null;
  phoneE164?: string | null;
  leadStage?: string | null;
  tags?: string[] | null;
  archived?: boolean | null;
  marketingOptOutEmail?: boolean | null;
  marketingOptOutSms?: boolean | null;
};

function hasDemoTag(tags?: string[] | null): boolean {
  return tags?.includes("actualizer_demo") ?? false;
}

/** Server-side: workspaceId must match campaign workspace. */
export function contactMatchesFilter(
  c: ContactRowForAudience,
  workspaceId: string,
  filter: ContactFilter,
): boolean {
  if ((c.workspaceId ?? "") !== workspaceId) {
    return false;
  }
  if (!filter.includeArchived && c.archived === true) {
    return false;
  }
  if (!filter.includeDemo && hasDemoTag(c.tags)) {
    return false;
  }
  if (filter.hasEmail && !(c.email?.trim())) {
    return false;
  }
  if (filter.hasPhone && !(c.phoneE164?.trim() || c.phone?.trim())) {
    return false;
  }
  if (filter.leadStageIn && filter.leadStageIn.length > 0) {
    const st = (c.leadStage ?? "").trim();
    if (!filter.leadStageIn.includes(st)) {
      return false;
    }
  }
  if (filter.tagsAll && filter.tagsAll.length > 0) {
    const set = new Set(c.tags ?? []);
    if (!filter.tagsAll.every((t) => set.has(t))) {
      return false;
    }
  }
  if (filter.tagsAny && filter.tagsAny.length > 0) {
    const set = new Set(c.tags ?? []);
    if (!filter.tagsAny.some((t) => set.has(t))) {
      return false;
    }
  }
  const q = filter.searchContains?.trim().toLowerCase();
  if (q) {
    const name = c.displayName.toLowerCase();
    const em = (c.email ?? "").toLowerCase();
    if (!name.includes(q) && !em.includes(q)) {
      return false;
    }
  }
  return true;
}

export const MAX_CAMPAIGN_RECIPIENTS = 10_000;
