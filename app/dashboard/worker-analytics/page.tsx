import type { Metadata } from "next";

import { WorkerAnalyticsPage } from "@/components/dashboard/VirtualWorkerPanels";

export const metadata: Metadata = { title: "Worker analytics" };

export default function Page() {
  return <WorkerAnalyticsPage />;
}
