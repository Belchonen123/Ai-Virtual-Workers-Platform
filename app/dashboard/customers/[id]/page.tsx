import type { Metadata } from "next";

import { CustomerDetailPage } from "@/components/dashboard/CustomerDetailPage";

export const metadata: Metadata = {
  title: "Customer",
  description: "Customer profile, linked contacts, activity, and settings.",
};

export default async function CustomerDetailRoutePage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <CustomerDetailPage customerId={id} />;
}
