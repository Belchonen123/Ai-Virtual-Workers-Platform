import type { Metadata } from "next";

import { PublicBookingExperience } from "@/components/public/PublicBookingExperience";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ calendarSlug: string }>;
}): Promise<Metadata> {
  const { calendarSlug } = await params;
  return {
    title: `Book · ${calendarSlug}`,
    robots: { index: true, follow: true },
  };
}

export default async function PublicBookPage({
  params,
}: Readonly<{
  params: Promise<{ calendarSlug: string }>;
}>) {
  const { calendarSlug } = await params;
  return (
    <div className="min-h-screen bg-background">
      <PublicBookingExperience calendarSlug={calendarSlug} embed={false} />
    </div>
  );
}
