import type { Metadata } from "next";
import Link from "next/link";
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
  children,
}: {
  name: string;
  blurb: string;
  plan: PlanParam;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-border/60 bg-card p-6 shadow-xs">
      <h2 className="text-lg font-semibold text-foreground">{name}</h2>
      <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
        {blurb}
      </p>
      <ul className="mt-4 flex-1 space-y-2 text-sm text-foreground">{children}</ul>
      <Link
        href={`/contact?plan=${plan}`}
        className={cn(buttonVariants(), "mt-6 w-full justify-center")}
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
      <main className="page-enter mx-auto max-w-5xl flex-1 px-6 py-16">
        <header className="mb-12 max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Pricing
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Simple tiers, serious automation
          </h1>
          <p className="text-muted-foreground leading-relaxed">
            Three options: prove value with one worker, run a small fleet, or go
            unlimited with custom integrations and enterprise support.{" "}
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
            after you pick <strong className="font-medium text-foreground">Get started</strong>.
          </p>
        </header>
        <div className="grid gap-6 md:grid-cols-3">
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
