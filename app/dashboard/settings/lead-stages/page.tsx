import type { Metadata } from "next";

import { LeadStagesSettingsContent } from "@/components/dashboard/LeadStagesSettingsContent";

export const metadata: Metadata = {
  title: "Lead stages",
  description: "Name, color and order the stages a contact moves through.",
};

export default function LeadStagesSettingsPage() {
  return <LeadStagesSettingsContent />;
}
