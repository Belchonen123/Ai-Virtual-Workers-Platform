import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

/**
 * After an inbound message is persisted, dispatch workflow triggers.
 * (Email today via inbox; SMS/other channels should call the same hook.)
 */
export const recordInbound = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    contactId: v.id("contacts"),
    conversationId: v.id("inboxConversations"),
    messageId: v.id("inboxMessages"),
    channel: v.string(),
    subject: v.optional(v.string()),
    fromAddress: v.optional(v.string()),
    provider: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const contact = await ctx.db.get(args.contactId);
    await ctx.runMutation(internal.sequences.cancelRunsOnInboundReply, {
      workspaceId: args.workspaceId,
      contactId: args.contactId,
    });
    await ctx.runMutation(internal.workflowDispatch.emit, {
      workspaceId: args.workspaceId,
      kind: "message.received",
      payload: {
        ...args,
        contact: contact
          ? {
              _id: contact._id,
              displayName: contact.displayName,
              email: contact.email ?? null,
              tags: contact.tags ?? [],
            }
          : { _id: args.contactId },
      },
    });
  },
});
