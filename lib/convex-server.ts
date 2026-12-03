import { ConvexHttpClient } from "convex/browser";

import { runtimeEnv } from "@/lib/runtime-env";

export function convexServer(): ConvexHttpClient {
  const url =
    runtimeEnv("NEXT_PUBLIC_CONVEX_URL") ?? process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url?.trim()) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL is not configured.");
  }
  return new ConvexHttpClient(url);
}
