import type { Metadata } from "next";

import { TemplatesPage } from "@/components/dashboard/DashboardFeaturePages";

export const metadata: Metadata = {
  title: "Templates",
};

export default function Page() {
  return <TemplatesPage />;
}
