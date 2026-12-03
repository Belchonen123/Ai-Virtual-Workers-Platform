import type { Metadata } from "next";

import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { WorkspaceBar } from "@/components/dashboard/WorkspaceBar";
import { DashboardToastHost } from "@/components/dashboard/DashboardToastHost";

export const metadata: Metadata = {
  title: {
    default: "Dashboard",
    template: "%s · Actualizer",
  },
  description:
    "Operational console for virtual workers—metrics, tasks, contacts, and live sessions.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-screen w-full bg-background">
      <DashboardSidebar />
      <div className="relative flex min-h-screen min-w-0 flex-1 flex-col">
        <DashboardToastHost />
        <main className="page-enter flex-1 px-3 pb-6 pt-18 sm:px-5 md:px-10 md:py-8">
          <div className="mx-auto max-w-7xl">
            <WorkspaceBar />
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
