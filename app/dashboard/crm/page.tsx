import type { Metadata } from "next";

import { CrmHub } from "@/components/crm/CrmHub";

export const metadata: Metadata = {
  title: "CRM",
  description:
    "Accounts, contacts, and captured data from virtual workers in the dashboard.",
};

export default function DashboardCrmPage() {
  return (
    <div className="mx-auto max-w-7xl">
      <CrmHub variant="dashboard" />
    </div>
  );
}
