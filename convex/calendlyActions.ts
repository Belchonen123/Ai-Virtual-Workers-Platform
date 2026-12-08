import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  calendlyRequest,
  parseCurrentUser,
  parseEventTypes,
  parseInviteeList,
  parseScheduledEventList,
  parseSchedulingLink,
  singleUseLinkBody,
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
      ? "Webhook signature checks are on."
      : "CALENDLY_WEBHOOK_SIGNING_KEY is not set, so webhooks will be rejected.";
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
    const min = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const max = new Date(Date.now() + 60 * 86_400_000).toISOString();
    const events = await calendlyRequest(
      apiToken,
      `/scheduled_events?user=${encodeURIComponent(user.uri)}&min_start_time=${encodeURIComponent(min)}&max_start_time=${encodeURIComponent(max)}&count=25`,
    );
    if (!events.ok) throw new Error(events.message);
    const workspaceId = await ctx.runMutation(internal.calendly.currentWorkspaceForAction, {});
    let stored = 0;
    for (const event of parseScheduledEventList(events.json)) {
      const uuid = event.uri.split("/").pop();
      if (!uuid) continue;
      const invitees = await calendlyRequest(apiToken, `/scheduled_events/${encodeURIComponent(uuid)}/invitees?count=10`);
      if (!invitees.ok) continue;
      const parsed = parseInviteeList(invitees.json, event);
      if (parsed.length === 0) continue;
      stored += await ctx.runMutation(internal.calendly.upsertInvitees, { workspaceId, invitees: parsed });
    }
    return { stored };
  },
});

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
