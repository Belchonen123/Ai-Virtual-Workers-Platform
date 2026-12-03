import type { Metadata } from "next";

import { WorkflowLinearBuilderPage } from "@/components/dashboard/WorkflowLinearBuilderPage";

export const metadata: Metadata = {
  title: "New Workflow",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const { template } = await searchParams;
  return <WorkflowLinearBuilderPage mode="new" templateSlug={template ?? null} />;
}
