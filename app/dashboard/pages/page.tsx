import type { Metadata } from "next";

import { PagesPage } from "@/components/dashboard/DashboardFeaturePages";

export const metadata: Metadata = {
  title: "Pages",
};

export default function Page() {
  return <PagesPage />;
}
