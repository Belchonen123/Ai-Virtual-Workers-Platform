"use node";

/**
 * Email the site owner when a lead or form submission arrives (Resend).
 * Requires RESEND_API_KEY and RESEND_DEFAULT_FROM on the Convex deployment.
 */
import { Resend } from "resend";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { SITE_INQUIRIES_EMAIL } from "../lib/siteContact";

export const sendInquiryEmail = internalAction({
  args: {
    subject: v.string(),
    textBody: v.string(),
  },
  handler: async (_ctx, { subject, textBody }) => {
    const to =
      process.env.INQUIRY_NOTIFICATION_EMAIL?.trim() || SITE_INQUIRIES_EMAIL;
    const from = process.env.RESEND_DEFAULT_FROM?.trim();
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey || !from) {
      console.warn(
        "[inquiryNotifications] RESEND_API_KEY or RESEND_DEFAULT_FROM missing; skipping owner email.",
      );
      return { ok: false as const, reason: "resend_not_configured" as const };
    }
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to: [to],
      subject: subject.slice(0, 998),
      text: textBody.slice(0, 100_000),
    });
    if (error) {
      console.error("[inquiryNotifications]", error);
      return { ok: false as const, reason: error.message } as const;
    }
    return { ok: true as const };
  },
});
