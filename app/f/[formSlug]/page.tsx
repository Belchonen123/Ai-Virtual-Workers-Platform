import type { Metadata } from "next";

import { PublicFormView } from "@/components/public/PublicFormView";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ formSlug: string }>;
}): Promise<Metadata> {
  const { formSlug } = await params;
  return {
    title: `Form · ${formSlug}`,
    robots: { index: false, follow: false },
  };
}

export default async function PublicFormPage({
  params,
}: Readonly<{
  params: Promise<{ formSlug: string }>;
}>) {
  const { formSlug } = await params;
  return (
    <div className="min-h-screen bg-background py-10">
      <PublicFormView formSlug={formSlug} embed={false} />
    </div>
  );
}
