import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";
import { internal } from "./_generated/api";

export const create = mutation({
  args: {
    email: v.string(),
    name: v.string(),
    company: v.optional(v.string()),
    intent: v.optional(v.string()),
    notes: v.optional(v.string()),
    source: v.string(),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("Valid email is required.");
    }
    const name = args.name?.trim() ?? "";
    if (!name) {
      throw new Error("Name is required.");
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("leads")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        name,
        company: args.company ?? existing.company,
        intent: args.intent ?? existing.intent,
        notes: args.notes ?? existing.notes,
      });
      return existing._id;
    }
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const leadId = await ctx.db.insert("leads", {
      email,
      name,
      company: args.company,
      intent: args.intent,
      notes: args.notes,
      source: args.source,
      createdAt: now,
      workspaceId,
    });
    await ctx.runMutation(internal.workflowDispatch.emit, {
      workspaceId,
      kind: "form.submitted",
      payload: {
        leadId,
        formSource: args.source,
        lead: {
          email,
          name,
          company: args.company ?? null,
          intent: args.intent ?? null,
        },
      },
    });
    const lines = [
      `Source: ${args.source}`,
      `Name: ${name}`,
      `Email: ${email}`,
      args.company ? `Company: ${args.company}` : null,
      args.intent ? `Intent: ${args.intent}` : null,
      args.notes ? `Notes:\n${args.notes}` : null,
    ].filter(Boolean);
    await ctx.scheduler.runAfter(0, internal.inquiryNotifications.sendInquiryEmail, {
      subject: `New inquiry (${args.source}): ${name}`,
      textBody: lines.join("\n"),
    });
    return leadId;
  },
});

export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const take = Math.min(limit ?? 100, 500);
    return await ctx.db
      .query("leads")
      .withIndex("by_createdAt")
      .order("desc")
      .take(take);
  },
});
