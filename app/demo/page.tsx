import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { DemoMarketingPage } from "@/components/demo/DemoMarketingPage";
import { publicPageMeta } from "@/lib/page-metadata";

export const metadata: Metadata = publicPageMeta({
  title: "Demo",
  description:
    "Run preset virtual workers for intake, scheduling, insurance verification, QA, and billing—or describe your own scenario in minutes.",
  path: "/demo",
});

function DemoLoadingShell() {
  return (
    <div
      className="page-enter mx-auto max-w-4xl px-6 py-14"
      role="status"
      aria-busy="true"
      aria-label="Loading demo"
    >
      <div className="space-y-3">
        <div className="h-4 w-44 animate-pulse rounded-md bg-muted/40" />
        <div className="h-9 max-w-lg animate-pulse rounded-lg bg-muted/35" />
        <div className="h-4 max-w-2xl animate-pulse rounded-md bg-muted/30" />
      </div>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-36 animate-pulse rounded-xl border border-border/50 bg-muted/15"
          />
        ))}
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Preparing your demo workspace…
      </p>
    </div>
  );
}

export default function DemoPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="flex-1">
        <Suspense fallback={<DemoLoadingShell />}>
          <DemoMarketingPage />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
