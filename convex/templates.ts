import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { extractMergeFieldPaths } from "../lib/templateInterpolation";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const channelValidator = v.union(v.literal("email"), v.literal("sms"));

const DEFAULT_WORKSPACE_SLUG = "default";

export const listForDefaultWorkspace = query({
  args: {
    channel: v.optional(v.union(v.literal("email"), v.literal("sms"))),
  },
  handler: async (ctx, { channel }) => {
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
      .unique();
    if (!ws) {
      return [];
    }
    const rows = await ctx.db
      .query("messageTemplates")
      .withIndex("by_workspaceId_channel", (q) =>
        q.eq("workspaceId", ws._id),
      )
      .collect();
    const filtered =
      channel === undefined
        ? rows
        : rows.filter((r) => r.channel === channel);
    filtered.sort((a, b) => b.updatedAt - a.updatedAt);
    return filtered;
  },
});

export const get = query({
  args: { templateId: v.id("messageTemplates") },
  handler: async (ctx, { templateId }) => {
    const row = await ctx.db.get(templateId);
    if (!row) {
      return null;
    }
    const ws = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
      .unique();
    if (!ws || row.workspaceId !== ws._id) {
      return null;
    }
    return row;
  },
});

export const create = mutation({
  args: {
    channel: channelValidator,
    name: v.string(),
    subject: v.optional(v.string()),
    body: v.string(),
    bodyHtml: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const now = Date.now();
    const name = args.name.trim();
    if (!name) {
      throw new Error("Template name is required.");
    }
    const ch = args.channel;
    if (ch === "email") {
      const sub = args.subject?.trim() ?? "";
      if (!sub) {
        throw new Error("Email templates require a subject.");
      }
    }
    const body = args.body;
    const bodyHtml =
      args.bodyHtml?.trim() !== undefined
        ? args.bodyHtml.trim() || undefined
        : undefined;
    const subject = args.subject?.trim() || undefined;
    const variables = extractMergeFieldPaths(subject, body, bodyHtml);

    const tagList = (args.tags ?? [])
      .map((t) => t.trim())
      .filter(Boolean);

    return await ctx.db.insert("messageTemplates", {
      workspaceId,
      channel: ch,
      name,
      subject: ch === "email" ? subject : undefined,
      body,
      bodyHtml: ch === "email" ? bodyHtml : undefined,
      variables: variables.length > 0 ? variables : undefined,
      tags: tagList.length > 0 ? tagList : undefined,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    templateId: v.id("messageTemplates"),
    name: v.optional(v.string()),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
    bodyHtml: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { templateId, ...patch }) => {
    const row = await ctx.db.get(templateId);
    if (!row) {
      throw new Error("Template not found.");
    }
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    if (row.workspaceId !== workspaceId) {
      throw new Error("Template not found.");
    }

    const next: Record<string, unknown> = { updatedAt: Date.now() };
    if (patch.name !== undefined) {
      const n = patch.name.trim();
      if (!n) {
        throw new Error("Name cannot be empty.");
      }
      next.name = n;
    }
    if (patch.subject !== undefined) {
      if (row.channel !== "email") {
        throw new Error("Subject only applies to email templates.");
      }
      const s = patch.subject.trim();
      if (!s) {
        throw new Error("Subject cannot be empty for email.");
      }
      next.subject = s;
    }
    if (patch.body !== undefined) {
      next.body = patch.body;
    }
    if (patch.bodyHtml !== undefined) {
      if (row.channel !== "email") {
        throw new Error("HTML body only applies to email templates.");
      }
      next.bodyHtml = patch.bodyHtml.trim() || undefined;
    }
    if (patch.tags !== undefined) {
      const t = patch.tags.map((x) => x.trim()).filter(Boolean);
      next.tags = t.length > 0 ? t : undefined;
    }

    const subjectNext =
      (next.subject as string | undefined) !== undefined
        ? (next.subject as string)
        : row.subject;
    const bodyNext = (next.body as string | undefined) ?? row.body;
    const bodyHtmlNext =
      (next.bodyHtml as string | undefined) !== undefined
        ? (next.bodyHtml as string | undefined)
        : row.bodyHtml;

    const vars = extractMergeFieldPaths(subjectNext, bodyNext, bodyHtmlNext);
    next.variables = vars.length > 0 ? vars : undefined;

    await ctx.db.patch(templateId, next);
  },
});

export const remove = mutation({
  args: { templateId: v.id("messageTemplates") },
  handler: async (ctx, { templateId }) => {
    const row = await ctx.db.get(templateId);
    if (!row) {
      throw new Error("Template not found.");
    }
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    if (row.workspaceId !== workspaceId) {
      throw new Error("Template not found.");
    }
    await ctx.db.delete(templateId);
  },
});
