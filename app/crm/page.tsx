import type { Metadata } from "next";

import { CrmHub } from "@/components/crm/CrmHub";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";

export const metadata: Metadata = {
  title: "CRM",
  description:
    "Accounts, contacts, and captured data from virtual workers—what you sync to your CRM or warehouse.",
};

export default function CrmPublicPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="flex-1 px-5 py-10 md:px-8 md:py-12">
        <CrmHub variant="public" />
      </main>
      <SiteFooter />
    </div>
  );
}
