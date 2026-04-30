import { query } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";

export type BrowserLiveSessionView = Doc<"browserLiveSessions"> & {
  displayScreenshotUrl: string | null;
};

export const getByTaskId = query({
  args: { taskId: v.id("tasks") },
  handler: async (ctx, { taskId }): Promise<BrowserLiveSessionView | null> => {
    const row = await ctx.db
      .query("browserLiveSessions")
      .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
      .unique();
    if (!row) {
      return null;
    }
    let displayScreenshotUrl: string | null = row.screenshotUrl ?? null;
    if (row.screenshotStorageId) {
      const url = await ctx.storage.getUrl(row.screenshotStorageId);
      if (url) {
        displayScreenshotUrl = url;
      }
    }
    return { ...row, displayScreenshotUrl };
  },
});
