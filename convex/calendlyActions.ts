import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  advancePollWatermark,
  calendlyRequest,
  dedupeEventsByUri,
  parseCurrentUser,
  parseEventTypes,
  parseInviteeList,
  parsePageToken,
  parseScheduledEventList,
  parseSchedulingLink,
  POLL_EVENT_CAP,
  POLL_MAX_PAGES,
  pollStartWindow,
  selectEventsToSync,
  singleUseLinkBody,
  type ScheduledEventSummary,
  type CalendlyInvitee,
} from "../lib/calendly";
import { meetingOfferCopy } from "../lib/follow-up-call";

function token(): string | null {
  const value = process.env.CALENDLY_API_TOKEN?.trim();
  return value ? value : null;
}

export type CalendlySetupCheck = {
  ready: boolean;
  summary: string;
  hasToken: boolean;
  tokenWorks: boolean;
  hasSigningKey: boolean;
  userName: string | null;
  schedulingUrl: string | null;
  organization: string | null;
  eventTypeCount: number | null;
};

/**
 * Checks the Calendly personal access token and whether a webhook signing key
 * is present. Returns no secrets and no full email address.
 */
export const checkCalendlySetup = action({
  args: {},
  handler: async (): Promise<CalendlySetupCheck> => {
    const hasSigningKey = Boolean(process.env.CALENDLY_WEBHOOK_SIGNING_KEY?.trim());
    const apiToken = token();
    const base = {
      hasToken: Boolean(apiToken),
      tokenWorks: false,
      hasSigningKey,
      userName: null,
      schedulingUrl: null,
      organization: null,
      eventTypeCount: null,
    };
    if (!apiToken) {
      return {
        ...base,
        ready: false,
        summary: "No Calendly personal access token is set (CALENDLY_API_TOKEN).",
      };
    }
    const me = await calendlyRequest(apiToken, "/users/me");
    if (!me.ok) {
      return { ...base, ready: false, summary: me.message };
    }
    const user = parseCurrentUser(me.json);
    if (!user) {
      return { ...base, ready: false, summary: "Calendly responded, but the account payload was not usable." };
    }
    const types = await calendlyRequest(
      apiToken,
      `/event_types?user=${encodeURIComponent(user.uri)}&active=true&count=20`,
    );
    const eventTypeCount = types.ok ? parseEventTypes(types.json).length : null;
    const signing = hasSigningKey
      ? "Webhook signature checks are on. Paid Calendly plans can also push webhooks."
      : "No webhook signing key. Bookings still arrive from the 5-minute poll after this workspace is claimed. Webhooks are optional and need a paid Calendly plan.";
    return {
      ...base,
      ready: true,
      tokenWorks: true,
      userName: user.name,
      schedulingUrl: user.schedulingUrl || null,
      organization: user.organization || null,
      eventTypeCount,
      summary: `Calendly is connected for ${user.name}. ${signing}`,
    };
  },
});

export const syncEventTypes = action({
  args: {},
  handler: async (ctx): Promise<{ count: number; summary: string }> => {
    const apiToken = token();
    if (!apiToken) throw new Error("CALENDLY_API_TOKEN is not set.");
    const me = await calendlyRequest(apiToken, "/users/me");
    if (!me.ok) throw new Error(me.message);
    const user = parseCurrentUser(me.json);
    if (!user) throw new Error("Calendly account payload was not usable.");
    const types = await calendlyRequest(
      apiToken,
      `/event_types?user=${encodeURIComponent(user.uri)}&active=true&count=100`,
    );
    if (!types.ok) throw new Error(types.message);
    const workspaceId = await ctx.runMutation(internal.calendly.currentWorkspaceForAction, {});
    const count = await ctx.runMutation(internal.calendly.replaceEventTypes, {
      workspaceId,
      eventTypes: parseEventTypes(types.json),
    });
    return { count, summary: `Saved ${count} event types for ${user.name}.` };
  },
});

export const createSingleUseLink = action({
  args: {
    eventTypeUri: v.string(),
    contactId: v.optional(v.id("contacts")),
  },
  handler: async (ctx, args): Promise<{ bookingUrl: string }> => {
    const apiToken = token();
    if (!apiToken) throw new Error("CALENDLY_API_TOKEN is not set.");
    const created = await calendlyRequest(apiToken, "/scheduling_links", {
      method: "POST",
      body: singleUseLinkBody(args.eventTypeUri),
    });
    if (!created.ok) throw new Error(created.message);
    const link = parseSchedulingLink(created.json);
    if (!link) throw new Error("Calendly did not return a booking link.");
    const workspaceId = await ctx.runMutation(internal.calendly.currentWorkspaceForAction, {});
    await ctx.runMutation(internal.calendly.recordSchedulingLink, {
      workspaceId,
      eventTypeUri: args.eventTypeUri,
      bookingUrl: link.bookingUrl,
      contactId: args.contactId,
    });
    return { bookingUrl: link.bookingUrl };
  },
});

export const syncScheduledEvents = action({
  args: {},
  handler: async (ctx): Promise<{ stored: number }> => {
    const apiToken = token();
    if (!apiToken) throw new Error("CALENDLY_API_TOKEN is not set.");
    const me = await calendlyRequest(apiToken, "/users/me");
    if (!me.ok) throw new Error(me.message);
    const user = parseCurrentUser(me.json);
    if (!user) throw new Error("Calendly account payload was not usable.");
    const workspaceId = await ctx.runMutation(internal.calendly.currentWorkspaceForAction, {});
    const cursor = await ctx.runQuery(internal.calendly.pollTargetForWorkspace, { workspaceId });
    const result = await pullChangedInvitees(apiToken, user.uri, cursor.watermarkMs);
    let stored = 0;
    if (result.invitees.length > 0) {
      stored = await ctx.runMutation(internal.calendly.upsertInvitees, {
        workspaceId,
        invitees: result.invitees,
      });
    }
    const watermarkMs = advancePollWatermark(
      cursor.watermarkMs,
      result.processedUpdatedAt,
      result.deferredSameStamp,
    );
    await ctx.runMutation(internal.calendly.recordPollResult, {
      workspaceId,
      watermarkMs,
      status: "ok",
      detail: syncDetail(stored, result.deferred, result.truncated),
    });
    return { stored };
  },
});

/**
 * Free Calendly plans cannot subscribe to webhooks. This poll lists active and
 * canceled events and stores them through the same upsert as the webhook.
 * No claimed workspace, or no token, returns without writing and without throwing.
 */
export const pollScheduledEvents = internalAction({
  args: {},
  handler: async (ctx): Promise<{ skipped: boolean; stored: number; detail: string }> => {
    const apiToken = token();
    if (!apiToken) return { skipped: true, stored: 0, detail: "no_token" };
    const target = await ctx.runQuery(internal.calendly.pollTarget, {});
    if (!target) return { skipped: true, stored: 0, detail: "no_workspace" };
    try {
      const me = await calendlyRequest(apiToken, "/users/me");
      if (!me.ok) {
        await ctx.runMutation(internal.calendly.recordPollResult, {
          workspaceId: target.workspaceId,
          watermarkMs: target.watermarkMs,
          status: "error",
          detail: me.message,
        });
        return { skipped: false, stored: 0, detail: me.message };
      }
      const user = parseCurrentUser(me.json);
      if (!user) {
        const detail = "Calendly account payload was not usable.";
        await ctx.runMutation(internal.calendly.recordPollResult, {
          workspaceId: target.workspaceId,
          watermarkMs: target.watermarkMs,
          status: "error",
          detail,
        });
        return { skipped: false, stored: 0, detail };
      }
      const result = await pullChangedInvitees(apiToken, user.uri, target.watermarkMs);
      let stored = 0;
      if (result.invitees.length > 0) {
        stored = await ctx.runMutation(internal.calendly.upsertInvitees, {
          workspaceId: target.workspaceId,
          invitees: result.invitees,
        });
      }
      const watermarkMs = advancePollWatermark(
        target.watermarkMs,
        result.processedUpdatedAt,
        result.deferredSameStamp,
      );
      const detail = syncDetail(stored, result.deferred, result.truncated);
      await ctx.runMutation(internal.calendly.recordPollResult, {
        workspaceId: target.workspaceId,
        watermarkMs,
        status: "ok",
        detail,
      });
      return { skipped: false, stored, detail };
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Calendly poll failed.";
      await ctx.runMutation(internal.calendly.recordPollResult, {
        workspaceId: target.workspaceId,
        watermarkMs: target.watermarkMs,
        status: "error",
        detail: detail.slice(0, 300),
      });
      return { skipped: false, stored: 0, detail };
    }
  },
});

function syncDetail(stored: number, deferred: number, truncated: boolean): string {
  const extra = [
    deferred > 0 ? `${deferred} newer events wait for the next poll` : "",
    truncated ? "the list was longer than this run read" : "",
  ].filter(Boolean);
  const tail = extra.length > 0 ? ` ${extra.join("; ")}.` : "";
  return `Stored ${stored} invitees.${tail}`;
}

async function pullChangedInvitees(
  apiToken: string,
  userUri: string,
  watermarkMs: number,
): Promise<{
  invitees: ReturnType<typeof parseInviteeList>;
  processedUpdatedAt: number[];
  deferred: number;
  deferredSameStamp: boolean;
  truncated: boolean;
}> {
  const window = pollStartWindow(Date.now());
  const listed: ScheduledEventSummary[] = [];
  let truncated = false;
  for (const status of ["active", "canceled"] as const) {
    const page = await listEvents(apiToken, userUri, status, window.min, window.max);
    listed.push(...page.events);
    if (page.truncated) truncated = true;
  }
  const pending = selectEventsToSync(dedupeEventsByUri(listed), watermarkMs).sort(
    (a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0),
  );
  const batch = pending.slice(0, POLL_EVENT_CAP);
  const invitees: CalendlyInvitee[] = [];
  const processedUpdatedAt: number[] = [];
  let fetched = 0;
  for (const event of batch) {
    const loaded = await fetchInvitees(apiToken, event);
    if (loaded === null) break;
    invitees.push(...loaded);
    if (event.updatedAt !== null) processedUpdatedAt.push(event.updatedAt);
    fetched += 1;
  }
  const lastProcessed = fetched > 0 ? batch[fetched - 1] : undefined;
  const deferredSameStamp = Boolean(
    lastProcessed?.updatedAt != null &&
      pending.slice(fetched).some((event) => event.updatedAt === lastProcessed.updatedAt),
  );
  return {
    invitees,
    processedUpdatedAt,
    deferred: pending.length - fetched,
    deferredSameStamp,
    truncated,
  };
}

async function listEvents(
  apiToken: string,
  userUri: string,
  status: "active" | "canceled",
  min: string,
  max: string,
): Promise<{ events: ScheduledEventSummary[]; truncated: boolean }> {
  const events: ScheduledEventSummary[] = [];
  let pageToken: string | null = null;
  for (let page = 0; page < POLL_MAX_PAGES; page++) {
    const params = new URLSearchParams({
      user: userUri,
      status,
      min_start_time: min,
      max_start_time: max,
      count: "50",
      sort: "start_time:asc",
    });
    if (pageToken) params.set("page_token", pageToken);
    const response = await calendlyRequest(apiToken, `/scheduled_events?${params.toString()}`);
    if (!response.ok) throw new Error(response.message);
    events.push(...parseScheduledEventList(response.json));
    pageToken = parsePageToken(response.json);
    if (!pageToken) return { events, truncated: false };
  }
  return { events, truncated: true };
}

async function fetchInvitees(
  apiToken: string,
  event: ScheduledEventSummary,
): Promise<ReturnType<typeof parseInviteeList> | null> {
  const uuid = event.uri.split("/").pop();
  if (!uuid) return [];
  const first = await calendlyRequest(
    apiToken,
    `/scheduled_events/${encodeURIComponent(uuid)}/invitees?count=20`,
  );
  if (!first.ok) return null;
  const listed = parseInviteeList(first.json, event);
  if (listed.length > 0 || event.status !== "canceled") return listed;
  const canceled = await calendlyRequest(
    apiToken,
    `/scheduled_events/${encodeURIComponent(uuid)}/invitees?status=canceled&count=20`,
  );
  if (!canceled.ok) return null;
  return parseInviteeList(canceled.json, event);
}

/** Writes email and SMS drafts for a person who asked to meet. Does not send them. */
export const createSchedulingOffer = internalAction({
  args: { followUpCallId: v.id("followUpCalls") },
  handler: async (ctx, { followUpCallId }) => {
    const loaded = await ctx.runQuery(internal.followUpCalls.loadForOffer, { followUpCallId });
    if (!loaded || loaded.alreadyDrafted) return { drafted: false as const };
    let link = loaded.schedulingUrl ?? "";
    const apiToken = token();
    if (apiToken && loaded.eventTypeUri) {
      const created = await calendlyRequest(apiToken, "/scheduling_links", {
        method: "POST",
        body: singleUseLinkBody(loaded.eventTypeUri),
      });
      if (created.ok) {
        const parsed = parseSchedulingLink(created.json);
        if (parsed) {
          link = parsed.bookingUrl;
          await ctx.runMutation(internal.calendly.recordSchedulingLink, {
            workspaceId: loaded.row.workspaceId,
            eventTypeUri: loaded.eventTypeUri,
            bookingUrl: parsed.bookingUrl,
            contactId: loaded.row.contactId,
            followUpCallId,
          });
        }
      }
    }
    if (!link) {
      link = "Calendly is not connected yet. Add CALENDLY_API_TOKEN, sync event types, and generate a link.";
    }
    const copy = meetingOfferCopy({
      contactName: loaded.contactName,
      link,
      personaName: loaded.personaName,
    });
    await ctx.runMutation(internal.calendly.insertDrafts, {
      workspaceId: loaded.row.workspaceId,
      contactId: loaded.row.contactId,
      followUpCallId,
      subject: copy.subject,
      email: copy.email,
      sms: copy.sms,
      link,
    });
    return { drafted: true as const };
  },
});
