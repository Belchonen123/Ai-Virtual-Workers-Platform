import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation, query } from "./functions";

/**
 * Worker knowledge: notes and uploaded files a worker works from.
 *
 * - A voice worker's phone agent is written with this material, so it can answer
 *   from real prices, hours and policies instead of guessing.
 * - A browser worker gets it appended to its task.
 *
 * Changing knowledge clears the voice worker's Retell agent id, so the next call
 * builds a fresh agent from the new material.
 */

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_FILES_PER_WORKER = 12;

async function forgetVoiceAgent(ctx: MutationCtx, workerId: Id<"workers">) {
  const worker = await ctx.db.get(workerId);
  if (worker?.retellAgentId) {
    await ctx.db.patch(workerId, { retellAgentId: undefined });
  }
}

/** Notes first, then each ready file, trimmed to `maxChars`. Empty string when there is none. */
export async function buildWorkerReference(
  ctx: QueryCtx,
  workerId: Id<"workers">,
  maxChars: number,
): Promise<string> {
  const worker = await ctx.db.get(workerId);
  const parts: string[] = [];
  const notes = worker?.knowledge?.trim();
  if (notes) parts.push(`## Notes\n${notes}`);
  const files = await ctx.db
    .query("workerFiles")
    .withIndex("by_workerId", (q) => q.eq("workerId", workerId))
    .collect();
  for (const f of files) {
    if (f.status === "ready" && f.text?.trim()) {
      parts.push(`## File: ${f.name}\n${f.text.trim()}`);
    }
  }
  return parts.join("\n\n").slice(0, maxChars);
}

export const referenceForWorker = internalQuery({
  args: { workerId: v.id("workers"), maxChars: v.number() },
  handler: async (ctx, { workerId, maxChars }) => buildWorkerReference(ctx, workerId, maxChars),
});

export const list = query({
  args: { workerId: v.id("workers") },
  handler: async (ctx, { workerId }) => {
    const worker = await ctx.db.get(workerId);
    const files = await ctx.db
      .query("workerFiles")
      .withIndex("by_workerId", (q) => q.eq("workerId", workerId))
      .collect();
    return {
      notes: worker?.knowledge ?? "",
      files: files
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((f) => ({
          _id: f._id,
          name: f.name,
          size: f.size,
          status: f.status,
          error: f.error ?? null,
          chars: f.text?.length ?? 0,
          createdAt: f.createdAt,
        })),
    };
  },
});

export const saveNotes = mutation({
  args: { workerId: v.id("workers"), notes: v.string() },
  handler: async (ctx, { workerId, notes }) => {
    const worker = await ctx.db.get(workerId);
    if (!worker) throw new Error("Worker not found");
    const next = notes.trim().slice(0, 40_000);
    if ((worker.knowledge ?? "") === next) return;
    await ctx.db.patch(workerId, { knowledge: next || undefined });
    await forgetVoiceAgent(ctx, workerId);
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

export const addFile = mutation({
  args: {
    workerId: v.id("workers"),
    storageId: v.id("_storage"),
    name: v.string(),
    size: v.number(),
    contentType: v.string(),
  },
  handler: async (ctx, args) => {
    const worker = await ctx.db.get(args.workerId);
    if (!worker) throw new Error("Worker not found");
    const existing = await ctx.db
      .query("workerFiles")
      .withIndex("by_workerId", (q) => q.eq("workerId", args.workerId))
      .collect();
    if (existing.length >= MAX_FILES_PER_WORKER) {
      await ctx.storage.delete(args.storageId);
      throw new Error(`A worker can hold up to ${MAX_FILES_PER_WORKER} files. Remove one first.`);
    }
    if (args.size > MAX_FILE_BYTES) {
      await ctx.storage.delete(args.storageId);
      throw new Error("That file is over 8 MB. Upload a smaller one.");
    }
    const fileId = await ctx.db.insert("workerFiles", {
      workerId: args.workerId,
      storageId: args.storageId,
      name: args.name.trim().slice(0, 160) || "Untitled",
      size: args.size,
      contentType: args.contentType,
      status: "processing",
      createdAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.workerKnowledgeActions.extractText, { fileId });
    return fileId;
  },
});

export const removeFile = mutation({
  args: { fileId: v.id("workerFiles") },
  handler: async (ctx, { fileId }) => {
    const file = await ctx.db.get(fileId);
    if (!file) return;
    await ctx.storage.delete(file.storageId).catch(() => {});
    await ctx.db.delete(fileId);
    await forgetVoiceAgent(ctx, file.workerId);
  },
});

export const getFile = internalQuery({
  args: { fileId: v.id("workerFiles") },
  handler: async (ctx, { fileId }) => await ctx.db.get(fileId),
});

export const setFileResult = internalMutation({
  args: {
    fileId: v.id("workerFiles"),
    text: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { fileId, text, error }) => {
    const file = await ctx.db.get(fileId);
    if (!file) return;
    await ctx.db.patch(fileId, {
      status: text ? "ready" : "failed",
      text: text || undefined,
      error: text ? undefined : (error ?? "No text could be read from this file."),
    });
    if (text) await forgetVoiceAgent(ctx, file.workerId);
  },
});
