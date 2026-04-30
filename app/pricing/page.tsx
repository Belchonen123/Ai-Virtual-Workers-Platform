import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { MarketingSectionHeader } from "@/components/public/marketing-primitives";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { publicPageMeta } from "@/lib/page-metadata";
import { cn } from "@/lib/utils";

export const metadata: Metadata = publicPageMeta({
  title: "Pricing",
  description:
    "Starter, Growth, and Custom plans for teams scaling phone and browser automation—transparent packaging you can share with procurement.",
  path: "/pricing",
});

type PlanParam = "starter" | "growth" | "custom";

function Tier({
  name,
  blurb,
  plan,
  emphasized,
  children,
}: {
  name: string;
  blurb: string;
  plan: PlanParam;
  emphasized?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex h-full flex-col rounded-2xl border border-border/55 bg-card p-6 shadow-sm ring-1 ring-black/[0.03] transition-[border-color,box-shadow] duration-200 hover:border-primary/25 hover:shadow-md dark:ring-white/[0.04] md:p-7",
        emphasized &&
          "border-primary/28 shadow-md ring-primary/15 hover:border-primary/35 md:relative md:z-[1]",
      )}
    >
      <h3 className="text-lg font-semibold tracking-tight text-foreground">
        {name}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {blurb}
      </p>
      <ul className="mt-5 flex-1 space-y-2.5 text-sm text-foreground">
        {children}
      </ul>
      <Link
        href={`/contact?plan=${plan}`}
        className={cn(buttonVariants({ size: "lg" }), "mt-8 w-full justify-center")}
      >
        Get started
      </Link>
    </div>
  );
}

export default function PricingPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-5xl flex-1 px-6 py-16 sm:py-20">
        <header className="mb-14 md:mb-16">
          <MarketingSectionHeader
            eyebrow="Pricing"
            heading="h1"
            title="Simple tiers, serious automation"
            description={
              <>
                Three options: prove value with one worker, run a small fleet,
                or go unlimited with custom integrations and enterprise support.{" "}
                <strong className="font-medium text-foreground">
                  Auth and billing are next
                </strong>
                —today, every plan uses{" "}
                <Link
                  href="/contact"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Contact us
                </Link>{" "}
                after you pick{" "}
                <strong className="font-medium text-foreground">
                  Get started
                </strong>
                .
              </>
            }
          />
        </header>
        <div className="grid gap-6 md:grid-cols-3 md:gap-7">
          <Tier
            name="Starter"
            plan="starter"
            blurb="Prove one workflow end-to-end with your team before you scale."
          >
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>
                <strong className="font-medium text-foreground">1</strong> concurrent
                virtual worker
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Dashboard + task history</span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Email support</span>
            </li>
          </Tier>
          <Tier
            name="Growth"
            plan="growth"
            emphasized
            blurb="Operational teams running several phone or browser flows at once."
          >
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>
                Up to <strong className="font-medium text-foreground">5</strong>{" "}
                workers
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Webhooks + HTTP API</span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Shared exception queue</span>
            </li>
          </Tier>
          <Tier
            name="Custom"
            plan="custom"
            blurb="High volume, compliance reviews, and deep integrations with your stack."
          >
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>
                <strong className="font-medium text-foreground">Unlimited</strong>{" "}
                workers
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>Dedicated success engineer</span>
            </li>
            <li className="flex gap-2">
              <span className="text-muted-foreground">•</span>
              <span>
                Custom integrations, SLAs, and rollout support
              </span>
            </li>
          </Tier>
        </div>
        <p className="mt-12 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Questions before you choose?{" "}
          <Link
            href="/contact"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Contact us
          </Link>{" "}
          or use the in-page assistant on any public site screen.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
