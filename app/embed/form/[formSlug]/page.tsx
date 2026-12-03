import type { Metadata } from "next";

import { PublicFormView } from "@/components/public/PublicFormView";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ formSlug: string }>;
}): Promise<Metadata> {
  const { formSlug } = await params;
  return {
    title: `Embed · ${formSlug}`,
    robots: { index: false, follow: false },
  };
}

export default async function EmbedFormPage({
  params,
}: Readonly<{
  params: Promise<{ formSlug: string }>;
}>) {
  const { formSlug } = await params;
  return (
    <div className="min-h-0 bg-background">
      <PublicFormView formSlug={formSlug} embed />
    </div>
  );
}
