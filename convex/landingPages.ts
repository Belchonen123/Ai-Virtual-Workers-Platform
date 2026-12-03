import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getOrCreateDefaultWorkspaceId } from "./workspaces";

const jsonObject = v.record(v.string(), v.any());
const DEFAULT_WORKSPACE_SLUG = "default";

async function defaultWorkspaceIdQuery(
  ctx: QueryCtx,
): Promise<Id<"workspaces"> | null> {
  const ws = await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", DEFAULT_WORKSPACE_SLUG))
    .unique();
  return ws?._id ?? null;
}

function slugify(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return s.length > 0 ? s : "page";
}

async function uniquePageSlug(ctx: MutationCtx, base: string): Promise<string> {
  let slug = base;
  let n = 0;
  for (;;) {
    const hit = await ctx.db
      .query("landingPages")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!hit) return slug;
    n += 1;
    slug = `${base}-${n}`;
  }
}

export const listForDefaultWorkspace = query({
  args: {},
  handler: async (ctx) => {
    const workspaceId = await defaultWorkspaceIdQuery(ctx);
    if (!workspaceId) return [];
    const rows = await ctx.db
      .query("landingPages")
      .withIndex("by_workspaceId", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    return rows;
  },
});

export const get = query({
  args: { pageId: v.id("landingPages") },
  handler: async (ctx, { pageId }) => {
    const workspaceId = await defaultWorkspaceIdQuery(ctx);
    if (!workspaceId) return null;
    const row = await ctx.db.get(pageId);
    if (!row || row.workspaceId !== workspaceId) return null;
    return row;
  },
});

export const getPublicBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const row = await ctx.db
      .query("landingPages")
      .withIndex("by_slug", (q) => q.eq("slug", slug.trim()))
      .first();
    if (!row || row.publishedAt == null) {
      return null;
    }

    const ws = await ctx.db.get(row.workspaceId);
    let embeddedFormSlug: string | null = null;
    if (row.embeddedFormId) {
      const form = await ctx.db.get(row.embeddedFormId);
      if (form && form.workspaceId === row.workspaceId) {
        embeddedFormSlug = form.slug;
      }
    }

    return {
      title: row.title,
      subtitle: row.subtitle ?? null,
      bodyMarkdown: row.bodyMarkdown,
      ctaText: row.ctaText ?? null,
      ctaUrl: row.ctaUrl ?? null,
      styling: row.styling ?? null,
      embeddedFormSlug,
      branding: {
        workspaceName: ws?.name ?? "Workspace",
        logoUrl: ws?.brandLogoUrl ?? null,
        primaryHex: ws?.brandPrimaryHex ?? null,
      },
    };
  },
});

export const create = mutation({
  args: {
    title: v.string(),
    slug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const now = Date.now();
    const title = args.title.trim();
    if (!title) throw new Error("Title is required");

    const base = slugify(args.slug?.trim() || title);
    const slug = await uniquePageSlug(ctx, base);

    return await ctx.db.insert("landingPages", {
      workspaceId,
      slug,
      title,
      bodyMarkdown: "Write your **markdown** here.",
      publishedAt: undefined,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    pageId: v.id("landingPages"),
    title: v.string(),
    slug: v.string(),
    subtitle: v.optional(v.string()),
    bodyMarkdown: v.string(),
    embeddedFormId: v.optional(v.union(v.id("forms"), v.null())),
    ctaText: v.optional(v.string()),
    ctaUrl: v.optional(v.string()),
    styling: v.optional(v.union(jsonObject, v.null())),
    published: v.boolean(),
  },
  handler: async (ctx, args) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const row = await ctx.db.get(args.pageId);
    if (!row || row.workspaceId !== workspaceId) {
      throw new Error("Page not found");
    }

    const title = args.title.trim();
    if (!title) throw new Error("Title is required");

    let slug = slugify(args.slug);
    if (!slug) slug = row.slug;
    if (slug !== row.slug) {
      slug = await uniquePageSlug(ctx, slug);
    }

    const body = args.bodyMarkdown ?? "";
    const now = Date.now();

    const patch: Record<string, unknown> = {
      title,
      slug,
      subtitle: args.subtitle?.trim() || undefined,
      bodyMarkdown: body,
      ctaText: args.ctaText?.trim() || undefined,
      ctaUrl: args.ctaUrl?.trim() || undefined,
      publishedAt: args.published ? (row.publishedAt ?? now) : undefined,
      updatedAt: now,
    };

    if (args.embeddedFormId !== undefined) {
      if (args.embeddedFormId === null) {
        patch.embeddedFormId = undefined;
      } else {
        const form = await ctx.db.get(args.embeddedFormId);
        if (!form || form.workspaceId !== workspaceId) {
          throw new Error("Form not found in this workspace.");
        }
        patch.embeddedFormId = args.embeddedFormId;
      }
    }

    if (args.styling !== undefined) {
      patch.styling = args.styling === null ? undefined : args.styling;
    }

    await ctx.db.patch(args.pageId, patch);
  },
});

export const remove = mutation({
  args: { pageId: v.id("landingPages") },
  handler: async (ctx, { pageId }) => {
    const workspaceId = await getOrCreateDefaultWorkspaceId(ctx);
    const row = await ctx.db.get(pageId);
    if (!row || row.workspaceId !== workspaceId) {
      throw new Error("Page not found");
    }
    await ctx.db.delete(pageId);
  },
});
