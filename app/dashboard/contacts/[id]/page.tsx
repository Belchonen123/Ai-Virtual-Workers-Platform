import type { Metadata } from "next";

import { ContactDetailPage } from "@/components/dashboard/ContactDetailPage";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact timeline, captures, and related tasks.",
};

export default async function ContactDetailRoutePage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <ContactDetailPage contactId={id} />;
}
