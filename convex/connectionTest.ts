import { query } from "./_generated/server";

/**
 * Lightweight query to verify the Convex deployment is reachable from the app.
 */
export const ping = query({
  args: {},
  handler: async () => {
    return {
      ok: true as const,
      message: "Convex is connected",
    };
  },
});

/** Used by the marketing demo to gate outbound dials (boolean only; never exposes the number). */
export const retellOutboundReady = query({
  args: {},
  handler: async () => ({
    hasCallerId: Boolean(process.env.RETELL_OUTBOUND_FROM_NUMBER?.trim()),
  }),
});
