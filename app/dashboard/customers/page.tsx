import type { Metadata } from "next";

import { CustomersPageContent } from "@/components/dashboard/CustomersPageContent";

export const metadata: Metadata = {
  title: "Customers",
  description:
    "Accounts and companies with rolled-up activity from contacts, calls, captured data, and exceptions.",
};

export default function CustomersPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <CustomersPageContent />
    </div>
  );
}
