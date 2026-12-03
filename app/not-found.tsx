import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto flex w-full max-w-2xl flex-1 flex-col items-start justify-center px-6 py-20">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          404
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          We couldn&apos;t find that page
        </h1>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground">
          The link may be out of date, or the page may have moved. Here are the
          places people usually want.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/" className={cn(buttonVariants({ size: "lg" }))}>
            Go to the home page
          </Link>
          <Link
            href="/demo"
            className={cn(buttonVariants({ size: "lg", variant: "outline" }))}
          >
            Try a live demo
          </Link>
          <Link
            href="/contact"
            className={cn(buttonVariants({ size: "lg", variant: "ghost" }))}
          >
            Contact us
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
