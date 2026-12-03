"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";

const STOP_CONFIRMATION =
  "You have successfully been unsubscribed. You will not receive any more messages from us. Reply START to resubscribe.";

const START_CONFIRMATION =
  "You have been resubscribed. You may receive messages from us again. Reply STOP to opt out.";

async function sendViaTwilio(
  to: string,
  from: string,
  body: string,
): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!sid || !token || !to || !from) {
    return false;
  }
  const auth = Buffer.from(`${sid}:${token}`).toString("base64");
  const form = new URLSearchParams({ To: to, From: from, Body: body });
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    },
  );
  return res.ok;
}

async function sendViaTelnyx(
  to: string,
  from: string,
  text: string,
): Promise<boolean> {
  const apiKey = process.env.TELNYX_API_KEY?.trim();
  const profileId = process.env.TELNYX_MESSAGING_PROFILE_ID?.trim();
  if (!apiKey || !from || !to) {
    return false;
  }
  const payload: Record<string, string> = { from, to, text };
  if (profileId) {
    payload.messaging_profile_id = profileId;
  }
  const res = await fetch("https://api.telnyx.com/v2/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });
  return res.ok;
}

async function sendComplianceReply(
  subscriberPhone: string,
  ourNumber: string,
  body: string,
): Promise<void> {
  if (!subscriberPhone || !ourNumber) {
    return;
  }
  const twilioOk = await sendViaTwilio(subscriberPhone, ourNumber, body);
  if (twilioOk) {
    return;
  }
  const telnyxOk = await sendViaTelnyx(subscriberPhone, ourNumber, body);
  if (!telnyxOk) {
    console.warn(
      "[P8.4] Could not send compliance SMS (configure Twilio or Telnyx).",
    );
  }
}

/** Twilio/TCPA-style mandatory reply after STOP (also sent when using Telnyx if Twilio unavailable). */
export const sendMandatoryStopConfirmation = internalAction({
  args: {
    subscriberPhone: v.string(),
    ourNumber: v.string(),
  },
  handler: async (_ctx, { subscriberPhone, ourNumber }) => {
    void _ctx;
    await sendComplianceReply(
      subscriberPhone.trim(),
      ourNumber.trim(),
      STOP_CONFIRMATION,
    );
  },
});

export const sendStartConfirmation = internalAction({
  args: {
    subscriberPhone: v.string(),
    ourNumber: v.string(),
  },
  handler: async (_ctx, { subscriberPhone, ourNumber }) => {
    void _ctx;
    await sendComplianceReply(
      subscriberPhone.trim(),
      ourNumber.trim(),
      START_CONFIRMATION,
    );
  },
});
