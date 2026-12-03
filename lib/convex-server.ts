import { ConvexHttpClient } from "convex/browser";

export function convexServer(): ConvexHttpClient {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url?.trim()) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL is not configured.");
  }
  return new ConvexHttpClient(url);
}

/**
 * A client that acts as whoever is signed in on this request. Use it for anything the
 * dashboard itself triggers (CSV exports), so a signed-in user gets their own
 * workspace's data. Signed out, it behaves like `convexServer()` and sees the demo.
 */
export async function convexServerForCaller(): Promise<ConvexHttpClient> {
  const client = convexServer();
  try {
    const { auth } = await import("@clerk/nextjs/server");
    const token = await (await auth()).getToken();
    if (token) {
      client.setAuth(token);
    }
  } catch {
    /* no session on this request: stay anonymous */
  }
  return client;
}
