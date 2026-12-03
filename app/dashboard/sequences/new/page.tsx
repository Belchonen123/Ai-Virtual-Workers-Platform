import type { Metadata } from "next";

import { WorkflowLinearBuilderPage } from "@/components/dashboard/WorkflowLinearBuilderPage";

export const metadata: Metadata = {
  title: "New Sequence",
};

export default function Page() {
  return <WorkflowLinearBuilderPage mode="new" variant="sequence" />;
}
