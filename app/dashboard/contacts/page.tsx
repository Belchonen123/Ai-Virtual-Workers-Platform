import type { Metadata } from "next";

import { DashboardContactsView } from "@/components/dashboard/DashboardContactsView";

export const metadata: Metadata = {
  title: "Contacts",
  description:
    "People your workers reached—history, captures, and follow-ups in one place.",
};

export default function ContactsPage() {
  return <DashboardContactsView />;
}
