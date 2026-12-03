import type { MetadataRoute } from "next";

import { getSiteOrigin, PUBLIC_MARKETING_PATHS } from "@/lib/site-config";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getSiteOrigin();
  return PUBLIC_MARKETING_PATHS.map((path) => ({
    url: `${origin}${path === "/" ? "" : path}`,
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : 0.7,
  }));
}
