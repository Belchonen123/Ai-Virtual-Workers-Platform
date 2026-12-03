import type { Metadata } from "next";

import { PublicBookingExperience } from "@/components/public/PublicBookingExperience";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ calendarSlug: string }>;
}): Promise<Metadata> {
  const { calendarSlug } = await params;
  return {
    title: `Schedule · ${calendarSlug}`,
    robots: { index: false, follow: false },
  };
}

export default async function EmbedCalendarBookPage({
  params,
}: Readonly<{
  params: Promise<{ calendarSlug: string }>;
}>) {
  const { calendarSlug } = await params;
  return (
    <div className="min-h-0 bg-background">
      <PublicBookingExperience calendarSlug={calendarSlug} embed />
    </div>
  );
}
