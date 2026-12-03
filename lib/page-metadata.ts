import type { Metadata } from "next";

import {
  DEFAULT_DESCRIPTION,
  DEFAULT_KEYWORDS,
  getSiteOrigin,
  SITE_NAME,
  TAGLINE,
} from "@/lib/site-config";

type PublicPageMetaOptions = {
  /** Short title segment (becomes `Title · Actualizer` when root template applies). */
  title: string;
  description?: string;
  /** Path only, e.g. `/pricing` */
  path: string;
  noIndex?: boolean;
};

/** Home uses an absolute title so the root `%s · …` template does not double the product name. */
export function homePageMetadata(): Metadata {
  const title = `${SITE_NAME} — ${TAGLINE}`;
  const url = `${getSiteOrigin()}/`;
  return {
    title: { absolute: title },
    description: DEFAULT_DESCRIPTION,
    keywords: DEFAULT_KEYWORDS,
    alternates: { canonical: url },
    openGraph: {
      title,
      description: DEFAULT_DESCRIPTION,
      url,
      siteName: SITE_NAME,
      locale: "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: DEFAULT_DESCRIPTION,
    },
  };
}

export function publicPageMeta({
  title,
  description = DEFAULT_DESCRIPTION,
  path,
  noIndex = false,
}: PublicPageMetaOptions): Metadata {
  const origin = getSiteOrigin();
  const url = `${origin}${path}`;
  return {
    title,
    description,
    keywords: [...new Set([...DEFAULT_KEYWORDS, title, SITE_NAME])],
    alternates: { canonical: url },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true },
    openGraph: {
      title: `${title} · ${SITE_NAME}`,
      description,
      url,
      siteName: SITE_NAME,
      locale: "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} · ${SITE_NAME}`,
      description,
    },
  };
}
