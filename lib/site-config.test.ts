import { describe, expect, it } from "vitest";

import { FALLBACK_SITE_ORIGIN, resolveSiteOrigin } from "./site-config";

describe("resolveSiteOrigin", () => {
  it("uses NEXT_PUBLIC_APP_URL and strips the trailing slash and path", () => {
    expect(
      resolveSiteOrigin({
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_URL: "https://example.com/",
      }),
    ).toBe("https://example.com");
  });

  it("ignores a localhost value in production and uses the host address", () => {
    expect(
      resolveSiteOrigin({
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
        VERCEL_PROJECT_PRODUCTION_URL: "my-app.vercel.app",
      }),
    ).toBe("https://my-app.vercel.app");
  });

  it("falls back to the known live address in production", () => {
    expect(
      resolveSiteOrigin({
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      }),
    ).toBe(FALLBACK_SITE_ORIGIN);
    expect(resolveSiteOrigin({ NODE_ENV: "production" })).toBe(
      FALLBACK_SITE_ORIGIN,
    );
  });

  it("keeps localhost while developing", () => {
    expect(
      resolveSiteOrigin({
        NODE_ENV: "development",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      }),
    ).toBe("http://localhost:3000");
    expect(resolveSiteOrigin({ NODE_ENV: "development" })).toBe(
      "http://localhost:3000",
    );
  });

  it("skips values that are not URLs", () => {
    expect(
      resolveSiteOrigin({
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_URL: "not a url",
        VERCEL_PROJECT_PRODUCTION_URL: "my-app.vercel.app",
      }),
    ).toBe("https://my-app.vercel.app");
  });
});
