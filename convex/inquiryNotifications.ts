"use node";

/**
 * Email the site owner when a lead or form submission arrives (Resend).
 * Requires RESEND_API_KEY on the Convex deployment. RESEND_DEFAULT_FROM is
 * optional: set it once a sending domain is verified in Resend.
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
    // Without a verified sending domain, Resend still delivers from its shared
    // address to the account owner, so inquiries are not silently dropped.
    const from =
      process.env.RESEND_DEFAULT_FROM?.trim() ||
      "Actualizer inquiries <onboarding@resend.dev>";
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      console.warn(
        "[inquiryNotifications] RESEND_API_KEY missing; the inquiry was saved but no email was sent.",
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
