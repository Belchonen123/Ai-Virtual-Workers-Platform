import type { Metadata } from "next";

import { ExceptionDetailPage } from "@/components/dashboard/ExceptionDetailPage";

export const metadata: Metadata = {
  title: "Exception",
  description: "Exception detail, context, and resolution workflow.",
};

export default async function ExceptionDetailRoutePage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <ExceptionDetailPage exceptionId={id} />;
}
