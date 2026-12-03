import type { Metadata } from "next";

import { DocumentAutomationStudio } from "@/components/dashboard/DocumentAutomationStudio";

export const metadata: Metadata = {
  title: "Documents",
};

export default function Page() {
  return <DocumentAutomationStudio />;
}
