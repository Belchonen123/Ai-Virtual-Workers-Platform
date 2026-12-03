import type { Metadata } from "next";

import { PublicLandingPage } from "@/components/public/PublicLandingPage";
import { api } from "@/convex/_generated/api";
import { convexServer } from "@/lib/convex-server";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const key = slug.trim();
  if (!key) {
    return { title: "Page" };
  }
  try {
    const data = await convexServer().query(api.landingPages.getPublicBySlug, {
      slug: key,
    });
    if (!data) {
      return { title: "Page not found" };
    }
    return {
      title: data.title,
      description: data.subtitle ?? undefined,
    };
  } catch {
    return { title: "Landing page" };
  }
}

export default async function HostedLandingPage({
  params,
}: Readonly<{
  params: Promise<{ slug: string }>;
}>) {
  const { slug } = await params;
  return <PublicLandingPage slug={slug} />;
}
