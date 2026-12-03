import { mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

export const replayWebhookDelivery = mutation({
  args: { deliveryId: v.id("webhookDeliveries") },
  handler: async (ctx, { deliveryId }) => {
    const d = await ctx.db.get(deliveryId);
    if (!d) {
      throw new Error("Delivery not found");
    }
    await ctx.db.patch(deliveryId, {
      attemptCount: 0,
      nextAttemptAt: undefined,
      lastAttemptAt: undefined,
      lastStatusCode: undefined,
      lastError: undefined,
      succeededAt: undefined,
      abandonedAt: undefined,
    });
    await ctx.scheduler.runAfter(0, internal.integrationWebhooks.attemptWebhookDelivery, {
      deliveryId,
    });
  },
});
