import type { Metadata } from "next";
import Link from "next/link";
import { LiveBrowserSession } from "@/components/dashboard/LiveBrowserSession";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { publicPageMeta } from "@/lib/page-metadata";
import { cn } from "@/lib/utils";

export const metadata: Metadata = publicPageMeta({
  title: "Browser demo",
  description:
    "Follow a live browser automation run from the demo hub—see steps, artifacts, and status in real time.",
  path: "/demo",
});

type PageProps = { params: Promise<{ taskId: string }> };

export default async function DemoBrowserPage({ params }: PageProps) {
  const { taskId } = await params;
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <div className="border-b border-border/60 px-6 py-3">
        <Link href="/demo" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
          ← Back to demo hub
        </Link>
      </div>
      <main className="page-enter flex-1 px-6 py-8">
        <LiveBrowserSession taskId={taskId} />
      </main>
      <SiteFooter />
    </div>
  );
}
