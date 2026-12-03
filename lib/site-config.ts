import { runtimeEnv } from "./runtime-env";

/** Used only when no environment variable gives us a public address. */
export const FALLBACK_SITE_ORIGIN =
  "https://ai-virtual-workers-platform.vercel.app";

type OriginEnv = Record<string, string | undefined>;

function normalizeOrigin(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return null;
  }
}

function isLocalOrigin(origin: string): boolean {
  const host = new URL(origin).hostname;
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host.endsWith(".localhost")
  );
}

/**
 * Works out the public address of the site (no trailing slash).
 *
 * Order: `NEXT_PUBLIC_APP_URL`, then the host's own production address
 * (`VERCEL_PROJECT_PRODUCTION_URL`), then the fallback. In a production build a
 * localhost value is skipped, because it would put `http://localhost:3000` into
 * social preview tags and outbound links.
 */
export function resolveSiteOrigin(env: OriginEnv): string {
  const production = env.NODE_ENV === "production";
  const candidates = [
    env.NEXT_PUBLIC_APP_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
  ];
  for (const candidate of candidates) {
    const origin = normalizeOrigin(candidate);
    if (!origin) continue;
    if (production && isLocalOrigin(origin)) continue;
    return origin;
  }
  return production ? FALLBACK_SITE_ORIGIN : "http://localhost:3000";
}

/** Canonical marketing URL (no trailing slash). */
export function getSiteOrigin(): string {
  return resolveSiteOrigin({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_URL:
      runtimeEnv("NEXT_PUBLIC_APP_URL") ?? process.env.NEXT_PUBLIC_APP_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
  });
}

export const SITE_NAME = "Actualizer";

export const TAGLINE = "Hire Virtual Workers";

export const DEFAULT_DESCRIPTION =
  "AI workers that place calls and run browser tasks—with transcripts, captured data, and integrations your ops team can trust.";

export const DEFAULT_KEYWORDS = [
  "AI voice agents",
  "phone automation",
  "browser automation",
  "virtual workers",
  "Retell",
  "healthcare intake",
  "operations automation",
  "Actualizer",
];

/** Public marketing pages, used for the sitemap. */
export const PUBLIC_MARKETING_PATHS = [
  "/",
  "/demo",
  "/how-it-works",
  "/pricing",
  "/crm",
  "/docs",
  "/contact",
] as const;
