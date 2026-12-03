import type { Metadata } from "next";

import { CalendarsPage } from "@/components/dashboard/DashboardFeaturePages";

export const metadata: Metadata = {
  title: "Calendars",
};

export default function Page() {
  return <CalendarsPage />;
}
