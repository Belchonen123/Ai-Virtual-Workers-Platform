import type { Metadata } from "next";

import { WorkflowLinearBuilderPage } from "@/components/dashboard/WorkflowLinearBuilderPage";
import type { Id } from "@/convex/_generated/dataModel";

export const metadata: Metadata = {
  title: "Edit Sequence",
};

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <WorkflowLinearBuilderPage
      mode={{ workflowId: id as Id<"workflows"> }}
      variant="sequence"
    />
  );
}
