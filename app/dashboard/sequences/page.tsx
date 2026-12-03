import type { Metadata } from "next";

import { SequencesPage } from "@/components/dashboard/DashboardFeaturePages";

export const metadata: Metadata = {
  title: "Sequences",
};

export default function Page() {
  return <SequencesPage />;
}
