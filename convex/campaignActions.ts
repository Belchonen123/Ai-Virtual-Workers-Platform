"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal, api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";

import { applyMessageTemplate } from "../lib/applyMessageTemplate";
import {
  buildComposerTemplateRoot,
  type MergeProfileContact,
  type MergeProfileWorkspace,
} from "../lib/composerTemplateRoot";

function minGapMs(channel: string): number {
  return channel === "sms" ? 1000 : 100;
}

function workspaceToMergeRow(w: Doc<"workspaces">): MergeProfileWorkspace {
  return {
    _id: w._id,
    name: w.name,
    slug: w.slug,
    defaultOutboundEmailFrom: w.defaultOutboundEmailFrom ?? null,
    customValues: w.customValues as Record<string, unknown> | undefined,
  };
}

/**
 * Token-bucket style spacing: SMS ~1/s; email ~10/s (Resend).
 */
export const processCampaignStep = internalAction({
  args: { campaignId: v.id("campaigns") },
  handler: async (ctx, { campaignId }) => {
    const campaign = await ctx.runQuery(internal.campaigns.getCampaignForWorker, {
      campaignId,
    });
    if (!campaign || campaign.status !== "sending") {
      return;
    }

    const gap = minGapMs(campaign.channel);
    const last = campaign.lastDispatchAt ?? 0;
    const elapsed = Date.now() - last;
    if (last > 0 && elapsed < gap) {
      await ctx.scheduler.runAfter(
        gap - elapsed,
        internal.campaignActions.processCampaignStep,
        { campaignId },
      );
      return;
    }

    const claimed = await ctx.runMutation(
      internal.campaigns.claimNextQueuedSend,
      { campaignId },
    );
    if (!claimed) {
      await ctx.runMutation(internal.campaigns.tryFinishCampaign, {
        campaignId,
      });
      return;
    }

    const { sendId, contactId } = claimed;

    const contact = await ctx.runQuery(api.contacts.mergeProfile, {
      contactId,
    });
    const fullContact = await ctx.runQuery(internal.campaigns.getContactDoc, {
      contactId,
    });
    const template = await ctx.runQuery(internal.campaigns.getTemplateDoc, {
      templateId: campaign.templateId,
    });
    const workspace = await ctx.runQuery(internal.campaigns.getWorkspaceDoc, {
      workspaceId: campaign.workspaceId,
    });

    const now = Date.now();
    await ctx.runMutation(internal.campaigns.bumpLastDispatch, {
      campaignId,
      at: now,
    });

    if (!template || !fullContact || !workspace) {
      await ctx.runMutation(internal.campaigns.markSendResult, {
        sendId,
        campaignId,
        status: "failed",
        errorMessage: "missing_template_contact_or_workspace",
      });
      await ctx.scheduler.runAfter(0, internal.campaignActions.processCampaignStep, {
        campaignId,
      });
      return;
    }

    const mergeContact: MergeProfileContact = contact
      ? {
          _id: contact._id,
          displayName: contact.displayName,
          firstName: contact.firstName,
          lastName: contact.lastName,
          email: contact.email,
          phone: contact.phone,
          phoneE164: contact.phoneE164,
          jobTitle: contact.jobTitle,
          company: contact.company,
          leadStage: contact.leadStage,
          tags: contact.tags,
          customFields: contact.customFields,
          workspaceId: contact.workspaceId,
        }
      : {
          _id: fullContact._id,
          displayName: fullContact.displayName,
          firstName: fullContact.firstName?.trim() || null,
          lastName: fullContact.lastName?.trim() || null,
          email: fullContact.email?.trim() || null,
          phone: fullContact.phone?.trim() || null,
          phoneE164: fullContact.phoneE164?.trim() || null,
          jobTitle: fullContact.jobTitle?.trim() || null,
          company: fullContact.company?.trim() || null,
          leadStage: fullContact.leadStage?.trim() || null,
          tags: fullContact.tags ?? [],
          customFields: { ...(fullContact.customFields ?? {}) },
          workspaceId: fullContact.workspaceId ?? null,
        };

    const root = buildComposerTemplateRoot(
      mergeContact,
      workspaceToMergeRow(workspace),
    );

    const applied = applyMessageTemplate(
      {
        channel: template.channel,
        subject: template.subject,
        body: template.body,
        bodyHtml: template.bodyHtml,
      },
      root,
    );

    try {
      if (campaign.channel === "email") {
        if (!("html" in applied)) {
          throw new Error("Email template produced no HTML body.");
        }
        const to = (fullContact.email ?? "").trim();
        if (!to.includes("@")) {
          throw new Error("Invalid email.");
        }
        const res = await ctx.runAction(api.resend.sendEmail, {
          workspaceId: campaign.workspaceId,
          contactId,
          to,
          subject: applied.subject,
          html: applied.html,
          text: applied.text,
        });
        await ctx.runMutation(internal.campaigns.markSendResult, {
          sendId,
          campaignId,
          status: "sent",
          messageId: res.messageId,
        });
      } else {
        if (!("text" in applied) || "html" in applied) {
          throw new Error("SMS template invalid.");
        }
        let to = fullContact.phoneE164?.trim() || fullContact.phone?.trim() || "";
        if (to && !to.startsWith("+")) {
          const digits = to.replace(/\D/g, "");
          to = digits ? `+${digits}` : "";
        }
        if (!to.startsWith("+")) {
          throw new Error("SMS requires E.164 phone on contact.");
        }
        const res = await ctx.runAction(api.telnyx.sendSms, {
          workspaceId: campaign.workspaceId,
          contactId,
          to,
          text: applied.text,
        });
        await ctx.runMutation(internal.campaigns.markSendResult, {
          sendId,
          campaignId,
          status: "sent",
          messageId: res.messageId,
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await ctx.runMutation(internal.campaigns.markSendResult, {
        sendId,
        campaignId,
        status: "failed",
        errorMessage: msg.slice(0, 500),
      });
    }

    await ctx.runMutation(internal.campaigns.tryFinishCampaign, { campaignId });
    await ctx.scheduler.runAfter(0, internal.campaignActions.processCampaignStep, {
      campaignId,
    });
  },
});
