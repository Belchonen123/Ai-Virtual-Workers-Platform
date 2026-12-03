import type { Metadata } from "next";

import { FunnelReportPage } from "@/components/dashboard/DashboardFeaturePages";

export const metadata: Metadata = {
  title: "Funnel",
};

export default function Page() {
  return <FunnelReportPage />;
}
