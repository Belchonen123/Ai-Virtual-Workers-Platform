import type { Metadata } from "next";

import { WorkflowsPage } from "@/components/dashboard/DashboardFeaturePages";

export const metadata: Metadata = {
  title: "Workflows",
};

export default function Page() {
  return <WorkflowsPage />;
}
