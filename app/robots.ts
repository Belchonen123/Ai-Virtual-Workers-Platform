import type { MetadataRoute } from "next";

import { getSiteOrigin } from "@/lib/site-config";

export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Operational screens and machine endpoints are not search results.
        disallow: ["/dashboard", "/admin", "/api/", "/w/", "/embed/", "/u/"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
