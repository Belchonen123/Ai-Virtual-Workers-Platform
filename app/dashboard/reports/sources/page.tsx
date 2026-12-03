import type { Metadata } from "next";

import { SourceReportPage } from "@/components/dashboard/DashboardFeaturePages";

export const metadata: Metadata = {
  title: "Sources",
};

export default function Page() {
  return <SourceReportPage />;
}
