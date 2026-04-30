import Retell from "retell-sdk";

/**
 * Returns a configured Retell API client.
 * Use only from server-side code (Route Handlers, Server Actions, Convex `action`s).
 * Do not import from client components — the API key must never ship to the browser.
 */
export function getRetellClient(): Retell {
  const apiKey = process.env.RETELL_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "RETELL_API_KEY is not set. Add it to .env.local for Next.js and set the same variable in the Convex dashboard for Node actions.",
    );
  }
  return new Retell({ apiKey });
}
