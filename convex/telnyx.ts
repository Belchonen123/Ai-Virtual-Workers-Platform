"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal, api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DEFAULT_SMS_COMPLIANCE_FOOTER } from "../lib/complianceSmsKeywords";

/**
 * Outbound SMS for inbox / workflows — [Telnyx Messages API](https://developers.telnyx.com/api/messaging/create-message).
 * Set `TELNYX_API_KEY` and `TELNYX_FROM_NUMBER` (E.164) in the Convex deployment environment.
 * Optional: `TELNYX_MESSAGING_PROFILE_ID` if your account requires it on the payload.
 */
export const sendSms = action({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    to: v.string(),
    text: v.string(),
  },
  handler: async (
    ctx,
    { workspaceId, contactId, to, text },
  ): Promise<{ messageId: Id<"inboxMessages">; externalId: string }> => {
    const apiKey = process.env.TELNYX_API_KEY?.trim();
    const from = process.env.TELNYX_FROM_NUMBER?.trim();
    const profileId = process.env.TELNYX_MESSAGING_PROFILE_ID?.trim();
    if (!apiKey || !from) {
      throw new Error(
        "Set TELNYX_API_KEY and TELNYX_FROM_NUMBER in Convex environment variables.",
      );
    }

    const toNorm = to.trim();
    let textTrim = text.trim();
    if (!toNorm || !textTrim) {
      throw new Error("SMS `to` and `text` are required.");
    }

    const workspace = await ctx.runQuery(api.workspaces.getById, { workspaceId });
    if (!workspace) {
      throw new Error("Workspace not found");
    }
    const footer =
      workspace?.smsComplianceFooter?.trim() || DEFAULT_SMS_COMPLIANCE_FOOTER;
    if (!textTrim.endsWith(footer) && !textTrim.includes(footer)) {
      textTrim = `${textTrim}\n\n${footer}`;
    }

    let messageId: Id<"inboxMessages">;
    try {
      const prep = await ctx.runMutation(internal.inbox.prepareOutboundSms, {
        workspaceId,
        contactId,
        to: toNorm,
        text: textTrim,
        fromNumber: from,
      });
      messageId = prep.messageId as Id<"inboxMessages">;
    } catch (e) {
      throw e;
    }

    const body: Record<string, string> = {
      from,
      to: toNorm,
      text: textTrim,
    };
    if (profileId) {
      body.messaging_profile_id = profileId;
    }

    try {
      const res = await fetch("https://api.telnyx.com/v2/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });
      const raw = await res.text();
      if (!res.ok) {
        const errMsg = `Telnyx ${res.status}: ${raw.slice(0, 500)}`;
        await ctx.runMutation(internal.inbox.markOutboundSmsFailed, {
          messageId,
          errorMessage: errMsg,
        });
        throw new Error(errMsg);
      }
      let externalId = "";
      try {
        const parsed = JSON.parse(raw) as { data?: { id?: string } };
        externalId = parsed.data?.id ?? "";
      } catch {
        externalId = "";
      }
      if (externalId) {
        await ctx.runMutation(internal.inbox.markOutboundSmsSending, {
          messageId,
          externalId,
        });
      }
      await ctx.runMutation(internal.inbox.markOutboundSmsSent, {
        messageId,
      });
      return { messageId, externalId };
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      await ctx.runMutation(internal.inbox.markOutboundSmsFailed, {
        messageId,
        errorMessage: errMsg,
      });
      throw e;
    }
  },
});
