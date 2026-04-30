import type { Metadata } from "next";
import { LiveBrowserSession } from "@/components/dashboard/LiveBrowserSession";

export const metadata: Metadata = {
  title: "Live browser run",
  description: "Live steps and artifacts for an in-flight browser task.",
};

type PageProps = { params: Promise<{ taskId: string }> };

export default async function LiveBrowserPage({ params }: PageProps) {
  const { taskId } = await params;
  return <LiveBrowserSession taskId={taskId} />;
}
