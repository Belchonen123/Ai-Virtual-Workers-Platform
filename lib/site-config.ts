/** Canonical marketing URL (no trailing slash). */
export function getSiteOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ?? "https://actualizer.app"
  ).replace(/\/$/, "");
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
