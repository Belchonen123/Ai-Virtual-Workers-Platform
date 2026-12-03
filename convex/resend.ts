"use node";

import { Resend } from "resend";
import { v } from "convex/values";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { internal, api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set in the Convex deployment environment.`);
  }
  return value;
}

const attachmentArgs = v.optional(
  v.array(
    v.object({
      filename: v.string(),
      /** Base64-encoded file bytes */
      content: v.string(),
    }),
  ),
);

/**
 * Queue an inbox row, send via Resend, patch external id + status.
 * From: arg → workspace.defaultOutboundEmailFrom → RESEND_DEFAULT_FROM.
 *
 * Delivery and engagement (delivered / opened / clicked / bounce / spam) are
 * updated from Resend webhooks → `POST /api/webhooks/resend/events` →
 * `resendWebhook.ingestResendEvent`.
 */
const sendEmailArgs = {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    to: v.string(),
    subject: v.string(),
    html: v.string(),
    text: v.optional(v.string()),
    fromAddress: v.optional(v.string()),
    replyTo: v.optional(v.string()),
    attachments: attachmentArgs,
};

type SendEmailArgs = {
  workspaceId: Id<"workspaces">;
  contactId: Id<"contacts">;
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromAddress?: string;
  replyTo?: string;
  attachments?: { filename: string; content: string }[];
};

async function sendEmailImpl(
  ctx: ActionCtx,
  { workspaceId, contactId, to, subject, html, text, fromAddress, replyTo, attachments }: SendEmailArgs,
): Promise<{ messageId: Id<"inboxMessages">; externalId: string }> {
  const apiKey = requireEnv("RESEND_API_KEY");
  const workspace = await ctx.runQuery(internal.workspaces.getByIdInternal, { workspaceId });
  if (!workspace) {
    throw new Error("Workspace not found");
  }

  const from =
    fromAddress?.trim() ||
    workspace.defaultOutboundEmailFrom?.trim() ||
    process.env.RESEND_DEFAULT_FROM?.trim();
  if (!from) {
    throw new Error(
      "No From address: set fromAddress, workspace default under Settings, or RESEND_DEFAULT_FROM in Convex.",
    );
  }

  const siteBase =
    process.env.PUBLIC_APP_URL?.trim().replace(/\/$/, "") || "";
  let htmlToSend = html;
  let textToSend = text?.trim() || undefined;
  const complianceHeaders: Record<string, string> = {};
  if (siteBase) {
    const token = await ctx.runMutation(
      internal.compliance.getOrCreateUnsubscribeToken,
      { contactId, workspaceId },
    );
    const unsubUrl = `${siteBase}/api/unsubscribe?token=${encodeURIComponent(token)}`;
    const footerHtml = `<hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0" /><p style="font-size:12px;color:#666">You're receiving this as a contact of ours. <a href="${unsubUrl}">Unsubscribe</a></p>`;
    if (!htmlToSend.toLowerCase().includes("unsubscribe")) {
      htmlToSend = `${htmlToSend}\n${footerHtml}`;
    }
    const footerText = `\n\nUnsubscribe: ${unsubUrl}`;
    if (textToSend) {
      if (!textToSend.toLowerCase().includes("unsubscribe")) {
        textToSend = `${textToSend}${footerText}`;
      }
    } else {
      textToSend = footerText.trim();
    }
    complianceHeaders["List-Unsubscribe"] = `<${unsubUrl}>`;
    complianceHeaders["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }

  let messageId: Id<"inboxMessages">;
  try {
    const prep = await ctx.runMutation(internal.inbox.prepareOutboundEmail, {
      workspaceId,
      contactId,
      to,
      subject,
      html: htmlToSend,
      text: textToSend,
      fromAddress: from,
      replyTo,
    });
    messageId = prep.messageId as Id<"inboxMessages">;
  } catch (e) {
    throw e;
  }

  const resend = new Resend(apiKey);
  try {
    const payload: Parameters<typeof resend.emails.send>[0] = {
      from,
      to: [to.trim()],
      subject,
      html: htmlToSend,
      text: textToSend,
      replyTo: replyTo?.trim() || undefined,
      attachments: attachments?.map((a) => ({
        filename: a.filename,
        content: Buffer.from(a.content, "base64"),
      })),
      ...(Object.keys(complianceHeaders).length > 0
        ? { headers: complianceHeaders }
        : {}),
    };

    const result = await resend.emails.send(payload);
    if (result.error) {
      const msg =
        typeof result.error === "object" && result.error !== null && "message" in result.error
          ? String((result.error as { message?: string }).message)
          : JSON.stringify(result.error);
      await ctx.runMutation(internal.inbox.markOutboundEmailFailed, {
        messageId,
        errorMessage: msg || "Resend error",
      });
      throw new Error(msg || "Resend send failed");
    }
    const externalId = result.data?.id;
    if (!externalId) {
      await ctx.runMutation(internal.inbox.markOutboundEmailFailed, {
        messageId,
        errorMessage: "Resend returned no message id",
      });
      throw new Error("Resend returned no message id");
    }

    await ctx.runMutation(internal.inbox.markOutboundEmailSending, {
      messageId,
      externalId,
    });

    return { messageId, externalId };
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    await ctx.runMutation(internal.inbox.markOutboundEmailFailed, {
      messageId,
      errorMessage: errMsg,
    });
    throw e;
  }
}

/** Send an email as the signed-in caller. The workspace must be the caller's own. */
export const sendEmail = action({
  args: sendEmailArgs,
  handler: async (ctx, args): Promise<{ messageId: Id<"inboxMessages">; externalId: string }> => {
    const visible = await ctx.runQuery(api.workspaces.getById, { workspaceId: args.workspaceId });
    if (!visible) {
      throw new Error("Workspace not found");
    }
    return await sendEmailImpl(ctx, args);
  },
});

/** For background jobs (post-call follow-up): no caller to check, the job supplies the workspace. */
export const sendEmailInternal = internalAction({
  args: sendEmailArgs,
  handler: async (ctx, args): Promise<{ messageId: Id<"inboxMessages">; externalId: string }> =>
    await sendEmailImpl(ctx, args),
});

export const listDomains = action({
  args: {},
  handler: async () => {
    const apiKey = requireEnv("RESEND_API_KEY");
    const resend = new Resend(apiKey);
    const { data, error } = await resend.domains.list();
    if (error) {
      throw new Error(
        typeof error === "object" && error !== null && "message" in error
          ? String((error as { message?: string }).message)
          : "Resend domains.list failed",
      );
    }
    const rows = data?.data ?? [];
    return rows.map((d) => ({
      id: d.id,
      name: d.name,
      status: d.status,
      region: d.region,
      capabilities: d.capabilities,
    }));
  },
});

/** DNS records to verify a domain in Resend. */
export const getDomainRecords = action({
  args: { domainId: v.string() },
  handler: async (_ctx, { domainId }) => {
    const apiKey = requireEnv("RESEND_API_KEY");
    const resend = new Resend(apiKey);
    const { data, error } = await resend.domains.get(domainId);
    if (error) {
      throw new Error(
        typeof error === "object" && error !== null && "message" in error
          ? String((error as { message?: string }).message)
          : "Resend domains.get failed",
      );
    }
    if (!data) {
      throw new Error("Domain not found");
    }
    return {
      id: data.id,
      name: data.name,
      status: data.status,
      records: data.records ?? [],
    };
  },
});
