import type { Metadata } from "next";

import { CampaignsPage } from "@/components/dashboard/DashboardFeaturePages";

export const metadata: Metadata = {
  title: "Campaigns",
};

export default function Page() {
  return <CampaignsPage />;
}
