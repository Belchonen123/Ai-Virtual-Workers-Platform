import type { Metadata } from "next";

import { CalendlyStudio } from "@/components/dashboard/VirtualWorkerPanels";

export const metadata: Metadata = { title: "Calendly" };

export default function Page() {
  const site = process.env.NEXT_PUBLIC_CONVEX_SITE_URL?.trim().replace(/\/$/, "") ?? "";
  return <CalendlyStudio webhookUrl={site ? `${site}/calendly-webhook` : ""} />;
}
