import { paginationOptsValidator } from "convex/server";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation, query } from "./functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { contactEmailOptedOut, contactSmsOptedOut } from "./compliance";

const INBOUND_LOCAL_REGEX = /^inbound\+([^+@]+)@/i;

function requireIngestSecret(provided: string) {
  const expected = process.env.INBOUND_INGEST_SECRET?.trim();
  if (!expected || provided !== expected) {
    throw new Error("Unauthorized");
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function findContactByEmailInWorkspace(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">,
  email: string,
) {
  const normalized = normalizeEmail(email);
  const hits = await ctx.db
    .query("contacts")
    .withIndex("by_email", (q) => q.eq("email", normalized))
    .collect();
  return hits.find((c) => c.workspaceId === workspaceId) ?? null;
}

async function getOrCreateEmailConversation(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  contactId: Id<"contacts">,
  preview: string,
  now: number,
): Promise<Id<"inboxConversations">> {
  let conv = await ctx.db
    .query("inboxConversations")
    .withIndex("by_workspace_contact_channel", (q) =>
      q
        .eq("workspaceId", workspaceId)
        .eq("contactId", contactId)
        .eq("channel", "email"),
    )
    .unique();
  if (conv) {
    await ctx.db.patch(conv._id, {
      lastPreview: preview.slice(0, 280),
      lastMessageAt: now,
      updatedAt: now,
    });
    return conv._id;
  }
  return await ctx.db.insert("inboxConversations", {
    workspaceId,
    contactId,
    channel: "email",
    lastPreview: preview.slice(0, 280),
    lastMessageAt: now,
    unreadCount: 0,
    inboxStatus: "open",
    createdAt: now,
    updatedAt: now,
  });
}

async function getOrCreateSmsConversation(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  contactId: Id<"contacts">,
  preview: string,
  now: number,
): Promise<Id<"inboxConversations">> {
  let conv = await ctx.db
    .query("inboxConversations")
    .withIndex("by_workspace_contact_channel", (q) =>
      q
        .eq("workspaceId", workspaceId)
        .eq("contactId", contactId)
        .eq("channel", "sms"),
    )
    .unique();
  if (conv) {
    await ctx.db.patch(conv._id, {
      lastPreview: preview.slice(0, 280),
      lastMessageAt: now,
      updatedAt: now,
    });
    return conv._id;
  }
  return await ctx.db.insert("inboxConversations", {
    workspaceId,
    contactId,
    channel: "sms",
    lastPreview: preview.slice(0, 280),
    lastMessageAt: now,
    unreadCount: 0,
    inboxStatus: "open",
    createdAt: now,
    updatedAt: now,
  });
}

/** Extract workspace slug from any To address matching inbound+slug@... */
export function parseInboundSlugFromAddress(toHeader: string): string | null {
  const parts = toHeader.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
  for (const raw of parts) {
    const angle = raw.match(/<([^>]+)>/);
    const addr = normalizeEmail(angle ? angle[1]! : raw);
    const m = addr.match(INBOUND_LOCAL_REGEX);
    if (m) return m[1]!.toLowerCase();
  }
  return null;
}

const listFilterValidator = v.union(
  v.literal("all"),
  v.literal("unread"),
  v.literal("assigned"),
  v.literal("open"),
  v.literal("snoozed"),
  v.literal("resolved"),
);

const channelFilterValidator = v.union(
  v.literal("all"),
  v.literal("email"),
  v.literal("sms"),
  v.literal("voice"),
);

function activelySnoozed(
  doc: Doc<"inboxConversations">,
  now: number,
): boolean {
  const st = doc.inboxStatus ?? "open";
  return (
    st === "snoozed" &&
    doc.snoozedUntil != null &&
    now < doc.snoozedUntil
  );
}

function matchesInboxFilters(
  doc: Doc<"inboxConversations">,
  args: {
    listFilter:
      | "all"
      | "unread"
      | "assigned"
      | "open"
      | "snoozed"
      | "resolved";
    channelFilter: "all" | "email" | "sms" | "voice";
    assignedToUserId?: string;
  },
  now: number,
  searchSet: Set<string> | null,
): boolean {
  if (searchSet && !searchSet.has(doc._id as string)) {
    return false;
  }
  if (
    args.channelFilter !== "all" &&
    doc.channel !== args.channelFilter
  ) {
    return false;
  }

  const status = doc.inboxStatus ?? "open";
  const unread = doc.unreadCount ?? 0;
  const snoozed = activelySnoozed(doc, now);

  switch (args.listFilter) {
    case "all":
      break;
    case "unread":
      if (unread <= 0) return false;
      break;
    case "assigned": {
      const me = args.assignedToUserId?.trim();
      if (!me || doc.assignedToUserId !== me) return false;
      break;
    }
    case "open":
      if (status === "resolved") return false;
      if (snoozed) return false;
      break;
    case "snoozed":
      if (!snoozed) return false;
      break;
    case "resolved":
      if (status !== "resolved") return false;
      break;
    default:
      break;
  }
  return true;
}

async function enrichConversations(
  ctx: QueryCtx,
  rows: Doc<"inboxConversations">[],
) {
  const out = [];
  for (const c of rows) {
    const contact = await ctx.db.get(c.contactId);
    out.push({
      ...c,
      contactDisplayName: contact?.displayName ?? "Unknown",
      contactEmail: contact?.email ?? null,
    });
  }
  return out;
}

export const listConversations = query({
  args: {
    workspaceId: v.id("workspaces"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { workspaceId, limit }) => {
    const lim = Math.min(Math.max(limit ?? 80, 1), 200);
    const rows = await ctx.db
      .query("inboxConversations")
      .withIndex("by_workspace_lastMessage", (q) =>
        q.eq("workspaceId", workspaceId),
      )
      .order("desc")
      .take(lim);

    const out = [];
    for (const c of rows) {
      const contact = await ctx.db.get(c.contactId);
      out.push({
        ...c,
        contactDisplayName: contact?.displayName ?? "Unknown",
        contactEmail: contact?.email ?? null,
      });
    }
    return out;
  },
});

export const listConversationsPaginated = query({
  args: {
    workspaceId: v.id("workspaces"),
    paginationOpts: paginationOptsValidator,
    listFilter: listFilterValidator,
    channelFilter: channelFilterValidator,
    assignedToUserId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const filterArgs = {
      listFilter: args.listFilter,
      channelFilter: args.channelFilter,
      assignedToUserId: args.assignedToUserId,
    };

    const baseQuery = () => {
      const ch = args.channelFilter;
      if (ch !== "all") {
        return ctx.db
          .query("inboxConversations")
          .withIndex("by_workspace_channel_lastMessage", (q) =>
            q.eq("workspaceId", args.workspaceId).eq("channel", ch),
          )
          .order("desc");
      }
      return ctx.db
        .query("inboxConversations")
        .withIndex("by_workspace_lastMessage", (q) =>
          q.eq("workspaceId", args.workspaceId),
        )
        .order("desc");
    };

    const target = Math.min(Math.max(args.paginationOpts.numItems, 1), 80);
    const acc: Doc<"inboxConversations">[] = [];
    let cursor: string | null = args.paginationOpts.cursor;
    let lastContinue = "";
    let isDone = false;
    let pageStatus: "SplitRecommended" | "SplitRequired" | null | undefined;

    for (let attempt = 0; attempt < 12 && acc.length < target; attempt++) {
      const page = await baseQuery().paginate({
        numItems: 48,
        cursor,
        maximumRowsRead: 400,
      });
      lastContinue = page.continueCursor;
      isDone = page.isDone;
      pageStatus = page.pageStatus ?? pageStatus;
      for (const doc of page.page) {
        if (
          matchesInboxFilters(doc, filterArgs, now, null)
        ) {
          acc.push(doc);
          if (acc.length >= target) break;
        }
      }
      cursor = page.continueCursor;
      if (page.isDone) break;
    }

    const enriched = await enrichConversations(ctx, acc.slice(0, target));
    return {
      page: enriched,
      isDone,
      continueCursor: lastContinue,
      splitCursor: null as string | null,
      pageStatus: pageStatus ?? null,
    };
  },
});

export const searchConversations = query({
  args: {
    workspaceId: v.id("workspaces"),
    q: v.string(),
    listFilter: listFilterValidator,
    channelFilter: channelFilterValidator,
    assignedToUserId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const needle = args.q.trim().toLowerCase();
    if (needle.length < 2) {
      return [];
    }
    const now = Date.now();
    const filterArgs = {
      listFilter: args.listFilter,
      channelFilter: args.channelFilter,
      assignedToUserId: args.assignedToUserId,
    };
    const messages = await ctx.db
      .query("inboxMessages")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .order("desc")
      .take(2500);
    const idSet = new Set<string>();
    for (const m of messages) {
      const blob = `${m.subject ?? ""} ${m.textBody ?? ""} ${m.htmlBody ?? ""}`
        .toLowerCase()
        .replace(/<[^>]+>/g, " ");
      if (blob.includes(needle)) {
        idSet.add(m.conversationId as string);
      }
    }
    const ids = [...idSet];
    const docs: Doc<"inboxConversations">[] = [];
    for (const id of ids) {
      const d = await ctx.db.get(id as Id<"inboxConversations">);
      if (
        d &&
        d.workspaceId === args.workspaceId &&
        matchesInboxFilters(d, filterArgs, now, null)
      ) {
        docs.push(d);
      }
    }
    docs.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    return await enrichConversations(ctx, docs.slice(0, 150));
  },
});

export const markConversationRead = mutation({
  args: { conversationId: v.id("inboxConversations") },
  handler: async (ctx, { conversationId }) => {
    await ctx.db.patch(conversationId, {
      unreadCount: 0,
      updatedAt: Date.now(),
    });
  },
});

export const bulkUpdateConversations = mutation({
  args: {
    conversationIds: v.array(v.id("inboxConversations")),
    assignedToUserId: v.optional(v.union(v.string(), v.null())),
    inboxStatus: v.optional(
      v.union(
        v.literal("open"),
        v.literal("snoozed"),
        v.literal("resolved"),
      ),
    ),
    snoozedUntil: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    for (const conversationId of args.conversationIds) {
      const row = await ctx.db.get(conversationId);
      if (!row) continue;

      await ctx.db.patch(conversationId, {
        updatedAt: now,
        ...(args.assignedToUserId !== undefined
          ? {
              assignedToUserId:
                args.assignedToUserId === null
                  ? undefined
                  : args.assignedToUserId,
            }
          : {}),
        ...(args.inboxStatus !== undefined
          ? { inboxStatus: args.inboxStatus }
          : {}),
        ...(args.snoozedUntil !== undefined
          ? {
              snoozedUntil:
                args.snoozedUntil === null ? undefined : args.snoozedUntil,
            }
          : {}),
      });
    }
  },
});

/** Used by workflow `assign_conversation` steps (internal only). */
export const workflowAssignConversation = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    channel: v.union(
      v.literal("email"),
      v.literal("sms"),
      v.literal("voice"),
    ),
    assignedToUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const row = await ctx.db
      .query("inboxConversations")
      .withIndex("by_workspace_contact_channel", (q) =>
        q
          .eq("workspaceId", args.workspaceId)
          .eq("contactId", args.contactId)
          .eq("channel", args.channel),
      )
      .first();
    if (!row) {
      throw new Error(
        `assign_conversation: no inbox thread for contact ${args.contactId} on channel ${args.channel}`,
      );
    }
    await ctx.db.patch(row._id, {
      assignedToUserId: args.assignedToUserId,
      updatedAt: now,
    });
  },
});

export const listMessages = query({
  args: {
    conversationId: v.id("inboxConversations"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { conversationId, limit }) => {
    const lim = Math.min(Math.max(limit ?? 100, 1), 300);
    return await ctx.db
      .query("inboxMessages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
      .order("asc")
      .take(lim);
  },
});

export const listContactsWithEmail = query({
  args: {
    workspaceId: v.id("workspaces"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { workspaceId, limit }) => {
    const lim = Math.min(Math.max(limit ?? 200, 1), 500);
    const rows = await ctx.db
      .query("contacts")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .take(2000);
    return rows
      .filter((c) => Boolean(c.email?.trim()) && c.archived !== true)
      .slice(0, lim)
      .map((c) => ({
        _id: c._id,
        displayName: c.displayName,
        email: c.email!.trim(),
      }));
  },
});

export const listContactsWithPhone = query({
  args: {
    workspaceId: v.id("workspaces"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { workspaceId, limit }) => {
    const lim = Math.min(Math.max(limit ?? 200, 1), 500);
    const rows = await ctx.db
      .query("contacts")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .take(2000);
    return rows
      .filter(
        (c) =>
          Boolean(c.phoneE164?.trim() || c.phone?.trim()) &&
          c.archived !== true,
      )
      .slice(0, lim)
      .map((c) => ({
        _id: c._id,
        displayName: c.displayName,
        phoneE164: (c.phoneE164 ?? "").trim(),
        phone: (c.phone ?? "").trim(),
      }));
  },
});

export const prepareOutboundEmail = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    to: v.string(),
    subject: v.string(),
    html: v.string(),
    text: v.optional(v.string()),
    fromAddress: v.string(),
    replyTo: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    if (!contact) {
      throw new Error("Contact not found");
    }
    if (contact.workspaceId !== args.workspaceId) {
      throw new Error("Contact does not belong to this workspace");
    }

    if (contactEmailOptedOut(contact)) {
      const now = Date.now();
      const convId = await getOrCreateEmailConversation(
        ctx,
        args.workspaceId,
        args.contactId,
        args.subject,
        now,
      );
      await ctx.db.insert("inboxMessages", {
        conversationId: convId,
        workspaceId: args.workspaceId,
        contactId: args.contactId,
        direction: "outbound",
        channel: "email",
        status: "skipped",
        subject: args.subject,
        htmlBody: args.html,
        textBody: args.text,
        fromAddress: args.fromAddress,
        toAddress: normalizeEmail(args.to),
        replyTo: args.replyTo,
        provider: "resend",
        errorMessage: "opted_out",
        createdAt: now,
      });
      throw new Error("Email skipped: recipient opted out");
    }

    const now = Date.now();
    const convId = await getOrCreateEmailConversation(
      ctx,
      args.workspaceId,
      args.contactId,
      args.subject,
      now,
    );

    const messageId = await ctx.db.insert("inboxMessages", {
      conversationId: convId,
      workspaceId: args.workspaceId,
      contactId: args.contactId,
      direction: "outbound",
      channel: "email",
      status: "queued",
      subject: args.subject,
      htmlBody: args.html,
      textBody: args.text,
      fromAddress: args.fromAddress,
      toAddress: normalizeEmail(args.to),
      replyTo: args.replyTo,
      provider: "resend",
      createdAt: now,
    });

    return { messageId, conversationId: convId };
  },
});

export const markOutboundEmailSending = internalMutation({
  args: {
    messageId: v.id("inboxMessages"),
    externalId: v.string(),
  },
  handler: async (ctx, { messageId, externalId }) => {
    await ctx.db.patch(messageId, {
      externalId,
      status: "sent",
    });
  },
});

export const prepareOutboundSms = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    to: v.string(),
    text: v.string(),
    fromNumber: v.string(),
  },
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    if (!contact) {
      throw new Error("Contact not found");
    }
    if (contact.workspaceId !== args.workspaceId) {
      throw new Error("Contact does not belong to this workspace");
    }

    const now = Date.now();
    const textTrim = args.text.trim();
    if (contactSmsOptedOut(contact)) {
      const convId = await getOrCreateSmsConversation(
        ctx,
        args.workspaceId,
        args.contactId,
        textTrim,
        now,
      );
      await ctx.db.insert("inboxMessages", {
        conversationId: convId,
        workspaceId: args.workspaceId,
        contactId: args.contactId,
        direction: "outbound",
        channel: "sms",
        status: "skipped",
        textBody: textTrim,
        fromAddress: args.fromNumber.trim(),
        toAddress: args.to.trim(),
        provider: "telnyx",
        errorMessage: "opted_out",
        createdAt: now,
      });
      throw new Error("SMS skipped: recipient opted out");
    }

    const convId = await getOrCreateSmsConversation(
      ctx,
      args.workspaceId,
      args.contactId,
      textTrim,
      now,
    );

    const messageId = await ctx.db.insert("inboxMessages", {
      conversationId: convId,
      workspaceId: args.workspaceId,
      contactId: args.contactId,
      direction: "outbound",
      channel: "sms",
      status: "queued",
      textBody: textTrim,
      fromAddress: args.fromNumber.trim(),
      toAddress: args.to.trim(),
      provider: "telnyx",
      createdAt: now,
    });

    return { messageId, conversationId: convId };
  },
});

export const markOutboundSmsSending = internalMutation({
  args: {
    messageId: v.id("inboxMessages"),
    externalId: v.string(),
  },
  handler: async (ctx, { messageId, externalId }) => {
    await ctx.db.patch(messageId, {
      externalId,
      status: "sending",
    });
  },
});

export const markOutboundSmsFailed = internalMutation({
  args: {
    messageId: v.id("inboxMessages"),
    errorMessage: v.string(),
  },
  handler: async (ctx, { messageId, errorMessage }) => {
    await ctx.db.patch(messageId, {
      status: "failed",
      errorMessage,
    });
  },
});

export const markOutboundSmsSent = internalMutation({
  args: {
    messageId: v.id("inboxMessages"),
  },
  handler: async (ctx, { messageId }) => {
    await ctx.db.patch(messageId, {
      status: "sent",
    });
  },
});

export const markOutboundEmailFailed = internalMutation({
  args: {
    messageId: v.id("inboxMessages"),
    errorMessage: v.string(),
  },
  handler: async (ctx, { messageId, errorMessage }) => {
    await ctx.db.patch(messageId, {
      status: "failed",
      errorMessage,
    });
  },
});

const attachmentMetaValidator = v.optional(
  v.array(
    v.object({
      name: v.string(),
      contentType: v.optional(v.string()),
      contentLength: v.optional(v.number()),
    }),
  ),
);

export const recordInboundEmail = mutation({
  args: {
    ingestSecret: v.string(),
    fromEmail: v.string(),
    fromName: v.optional(v.string()),
    toRaw: v.string(),
    subject: v.string(),
    textBody: v.optional(v.string()),
    htmlBody: v.optional(v.string()),
    messageId: v.string(),
    provider: v.optional(v.string()),
    attachments: attachmentMetaValidator,
  },
  handler: async (
    ctx,
    {
      ingestSecret,
      fromEmail,
      fromName,
      toRaw,
      subject,
      textBody,
      htmlBody,
      messageId,
      provider,
      attachments,
    },
  ) => {
    requireIngestSecret(ingestSecret);

    const slug = parseInboundSlugFromAddress(toRaw);
    if (!slug) {
      throw new Error("Could not parse workspace slug from To address");
    }

    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();
    if (!ws) {
      throw new Error(`Unknown workspace slug: ${slug}`);
    }

    const normalizedFrom = normalizeEmail(fromEmail);
    let contact = await findContactByEmailInWorkspace(ctx, ws._id, normalizedFrom);
    const now = Date.now();
    if (!contact) {
      const contactId = await ctx.db.insert("contacts", {
        displayName: fromName?.trim() || normalizedFrom,
        email: normalizedFrom,
        firstSeenSource: "email_inbound",
        createdAt: now,
        updatedAt: now,
        workspaceId: ws._id,
      });
      contact = await ctx.db.get(contactId);
    }
    if (!contact) {
      throw new Error("Failed to create contact");
    }

    const preview = subject.trim() || textBody?.slice(0, 120) || "(no subject)";
    const convId = await getOrCreateEmailConversation(
      ctx,
      ws._id,
      contact._id,
      preview,
      now,
    );

    const toParts = toRaw.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
    let toAddr: string | undefined;
    if (toParts[0]) {
      const t0 = toParts[0]!;
      const angle = t0.match(/<([^>]+)>/);
      toAddr = (angle ? angle[1]! : t0).trim();
    }

    const msgId = await ctx.db.insert("inboxMessages", {
      conversationId: convId,
      workspaceId: ws._id,
      contactId: contact._id,
      direction: "inbound",
      channel: "email",
      status: "received",
      externalId: messageId,
      subject: subject.trim() || undefined,
      htmlBody: htmlBody?.trim() || undefined,
      textBody: textBody?.trim() || undefined,
      fromAddress: normalizedFrom,
      toAddress: toAddr,
      provider: provider ?? "postmark",
      attachments,
      createdAt: now,
    });

    const convRow = await ctx.db.get(convId);
    await ctx.db.patch(convId, {
      unreadCount: (convRow?.unreadCount ?? 0) + 1,
      updatedAt: now,
    });

    await ctx.runMutation(internal.messages.recordInbound, {
      workspaceId: ws._id,
      contactId: contact._id,
      conversationId: convId,
      messageId: msgId,
      channel: "email",
      subject: subject.trim() || undefined,
      fromAddress: normalizedFrom,
      provider: provider ?? "postmark",
    });

    return { conversationId: convId, messageId: msgId, workspaceId: ws._id };
  },
});
