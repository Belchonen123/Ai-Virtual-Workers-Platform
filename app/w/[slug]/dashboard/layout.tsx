import type { Metadata } from "next";

import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { DashboardToastHost } from "@/components/dashboard/DashboardToastHost";
import { GlobalSearch } from "@/components/dashboard/GlobalSearch";

export const metadata: Metadata = {
  title: "Workspace dashboard",
  description: "Executive dashboard for your workspace.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function WsDashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-screen w-full bg-background">
      <DashboardSidebar />
      <div className="relative flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex border-b border-border/40 bg-background/85 px-5 py-3 backdrop-blur-sm md:px-10">
          <GlobalSearch />
        </header>
        <DashboardToastHost />
        <main className="page-enter flex-1 px-5 py-6 md:px-10 md:py-8">{children}</main>
      </div>
    </div>
  );
}
