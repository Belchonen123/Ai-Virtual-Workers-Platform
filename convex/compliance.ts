import { internalMutation, internalQuery } from "./_generated/server";
import { query, openMutation } from "./functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import {
  isSmsStartKeyword,
  isSmsStopKeyword,
} from "../lib/complianceSmsKeywords";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

function toDigits(p: string): string {
  return p.replace(/\D/g, "");
}

/** Best-effort E.164 for US-style numbers. */
function normalizeInboundPhone(raw: string): { e164: string | null; rawTrim: string } {
  const rawTrim = raw.trim();
  if (!rawTrim) {
    return { e164: null, rawTrim };
  }
  if (rawTrim.startsWith("+")) {
    const digits = toDigits(rawTrim);
    return digits ? { e164: `+${digits}`, rawTrim } : { e164: null, rawTrim };
  }
  const digits = toDigits(rawTrim);
  if (digits.length === 10) {
    return { e164: `+1${digits}`, rawTrim };
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return { e164: `+${digits}`, rawTrim };
  }
  return { e164: digits ? `+${digits}` : null, rawTrim };
}

async function findContactForInboundSms(
  ctx: import("./_generated/server").MutationCtx,
  workspaceId: Id<"workspaces">,
  fromRaw: string,
): Promise<Doc<"contacts"> | null> {
  const { e164, rawTrim } = normalizeInboundPhone(fromRaw);
  const ws = workspaceId as string;

  const candidates: Doc<"contacts">[] = [];
  if (e164) {
    const a = await ctx.db
      .query("contacts")
      .withIndex("by_phoneE164", (q) => q.eq("phoneE164", e164))
      .first();
    if (a) {
      candidates.push(a);
    }
  }
  const b = await ctx.db
    .query("contacts")
    .withIndex("by_phone", (q) => q.eq("phone", rawTrim))
    .first();
  if (b) {
    candidates.push(b);
  }
  if (e164) {
    const c = await ctx.db
      .query("contacts")
      .withIndex("by_phone", (q) => q.eq("phone", e164))
      .first();
    if (c) {
      candidates.push(c);
    }
  }

  for (const contact of candidates) {
    if ((contact.workspaceId as string | undefined) === ws) {
      return contact;
    }
  }
  return null;
}

export function contactSmsOptedOut(c: Doc<"contacts">): boolean {
  return c.optedOutSms === true || c.marketingOptOutSms === true;
}

export function contactEmailOptedOut(c: Doc<"contacts">): boolean {
  return c.optedOutEmail === true || c.marketingOptOutEmail === true;
}

export const processInboundSmsKeywords = internalMutation({
  args: {
    fromRaw: v.string(),
    ourNumberRaw: v.string(),
    body: v.string(),
    workspaceId: v.optional(v.id("workspaces")),
  },
  handler: async (ctx, { fromRaw, ourNumberRaw, body, workspaceId }) => {
    const wsId = workspaceId ?? (await getOrCreateDefaultWorkspaceId(ctx));
    if (!isSmsStopKeyword(body) && !isSmsStartKeyword(body)) {
      return { handled: false as const };
    }
    const contact = await findContactForInboundSms(ctx, wsId, fromRaw);
    if (!contact) {
      return { handled: false as const, reason: "contact_not_found" as const };
    }
    const subPhone =
      normalizeInboundPhone(fromRaw).e164 ?? fromRaw.trim();
    const ourNumber =
      normalizeInboundPhone(ourNumberRaw).e164 ?? ourNumberRaw.trim();
    const now = Date.now();
    if (isSmsStopKeyword(body)) {
      await ctx.db.patch(contact._id, {
        optedOutSms: true,
        marketingOptOutSms: true,
        optedOutAt: now,
        optOutReason: "stop_keyword",
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(
        0,
        internal.twilio.sendMandatoryStopConfirmation,
        {
          subscriberPhone: subPhone,
          ourNumber,
        },
      );
      return { handled: true as const, action: "opt_out" as const };
    }
    await ctx.db.patch(contact._id, {
      optedOutSms: false,
      marketingOptOutSms: false,
      optedOutAt: now,
      optOutReason: "start_keyword",
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.twilio.sendStartConfirmation, {
      subscriberPhone: subPhone,
      ourNumber,
    });
    return { handled: true as const, action: "opt_in" as const };
  },
});

export const getOrCreateUnsubscribeToken = internalMutation({
  args: {
    contactId: v.id("contacts"),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, { contactId, workspaceId }) => {
    const existing = await ctx.db
      .query("emailUnsubscribeTokens")
      .withIndex("by_contactId", (q) => q.eq("contactId", contactId))
      .first();
    if (existing) {
      return existing.token;
    }
    const token = [...crypto.getRandomValues(new Uint8Array(24))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    await ctx.db.insert("emailUnsubscribeTokens", {
      token,
      contactId,
      workspaceId,
      createdAt: Date.now(),
    });
    return token;
  },
});

export const unsubscribeEmailByToken = openMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const row = await ctx.db
      .query("emailUnsubscribeTokens")
      .withIndex("by_token", (q) => q.eq("token", token.trim()))
      .unique();
    if (!row) {
      return { ok: false as const, error: "invalid_token" as const };
    }
    const contact = await ctx.db.get(row.contactId);
    if (!contact) {
      return { ok: false as const, error: "contact_missing" as const };
    }
    const now = Date.now();
    await ctx.db.patch(contact._id, {
      optedOutEmail: true,
      marketingOptOutEmail: true,
      optedOutAt: now,
      optOutReason: "unsubscribe_link",
      updatedAt: now,
    });
    return { ok: true as const };
  },
});

export const unsubscribeTokenPreview = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const row = await ctx.db
      .query("emailUnsubscribeTokens")
      .withIndex("by_token", (q) => q.eq("token", token.trim()))
      .unique();
    if (!row) {
      return null;
    }
    const contact = await ctx.db.get(row.contactId);
    if (!contact) {
      return null;
    }
    return {
      displayName: contact.displayName,
      workspaceId: row.workspaceId,
    };
  },
});

export const assertBulkSmsCompliance = internalMutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const ws = await ctx.db.get(workspaceId);
    if (!ws) {
      throw new Error("Workspace not found.");
    }
    if (ws.a2p10dlcSelfAttested !== true) {
      throw new Error(
        "Bulk SMS requires A2P 10DLC registration. Enable the attestation under Settings → Compliance.",
      );
    }
  },
});
