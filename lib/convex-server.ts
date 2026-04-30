import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";

export function convexServer(): ConvexHttpClient {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url?.trim()) {
    throw new Error("NEXT_PUBLIC_CONVEX_URL is not configured.");
  }
  return new ConvexHttpClient(url);
}
