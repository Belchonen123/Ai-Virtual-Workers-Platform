import type { Metadata } from "next";

import { WorkerDetailPage } from "@/components/dashboard/WorkerDetailPage";

export const metadata: Metadata = {
  title: "Worker",
  description: "Worker profile, tasks, configuration, and live tooling.",
};

export default async function WorkerDetailRoutePage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  return <WorkerDetailPage workerId={id} />;
}
