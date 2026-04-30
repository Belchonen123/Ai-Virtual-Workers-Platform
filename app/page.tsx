import type { Metadata } from "next";
import Link from "next/link";
import {
  LayoutTemplate,
  MessageSquareText,
  MonitorPlay,
  Stethoscope,
  Headset,
  Calendar,
  Shield,
} from "lucide-react";

import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { buttonVariants } from "@/components/ui/button";
import { homePageMetadata } from "@/lib/page-metadata";
import { cn } from "@/lib/utils";

export const metadata: Metadata = homePageMetadata();

export default function Home() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />

      <main className="page-enter flex flex-1 flex-col">
        <section
          aria-labelledby="hero-heading"
          className="relative border-b border-border/60"
        >
          <div className="mx-auto flex max-w-5xl flex-col gap-10 px-6 py-20 sm:py-28 lg:py-32">
            <div className="max-w-3xl space-y-6">
              <p className="text-sm font-medium uppercase tracking-widest text-primary">
                Virtual workers
              </p>
              <h1
                id="hero-heading"
                className="text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-6xl lg:leading-[1.08]"
              >
                Actualizer — Hire Virtual Workers.
              </h1>
              <p className="max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl">
                We set up AI workers that place calls, follow scripts, and carry
                out web tasks on your behalf—so you can hand off repetitive
                outreach and browser work without hiring a full team.
              </p>
              <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
                  href="/demo"
                >
                  Try a Live Demo
                </Link>
                <Link
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "w-full sm:w-auto",
                  )}
                  href="#how-it-works"
                >
                  How It Works
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-steps-heading"
          className="scroll-mt-16 border-b border-border/60 bg-muted/[0.35]"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-24">
            <div className="max-w-2xl">
              <p className="text-sm font-medium uppercase tracking-widest text-primary">
                How It Works
              </p>
              <h2
                id="how-steps-heading"
                className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
              >
                From template to live run in three steps
              </h2>
              <p className="mt-4 text-muted-foreground leading-relaxed sm:text-lg">
                Spin up a worker, describe the job in plain English, then follow
                along as they call or browse—with transcripts, screenshots, and
                structured data you can use downstream.
              </p>
            </div>
            <ol className="mt-14 grid list-none gap-10 md:mt-16 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border/50">
              {[
                {
                  title: "Pick a worker",
                  blurb:
                    "Choose a template—intake, scheduling, insurance verification, QA, billing—or start blank and name it yourself.",
                  Icon: LayoutTemplate,
                },
                {
                  title: "Describe what they do",
                  blurb:
                    "Write the workflow in plain English. We turn that into voice prompts or a browser automation plan your team can refine.",
                  Icon: MessageSquareText,
                },
                {
                  title: "Watch them work",
                  blurb:
                    "Listen to calls and open live browser views. Captured fields land in your dashboard ready to sync to CRM or billing tools.",
                  Icon: MonitorPlay,
                },
              ].map((item, index) => (
                <li
                  key={item.title}
                  className="relative md:px-8 md:first:pl-0 md:last:pr-0"
                >
                  <div className="flex flex-col items-start sm:flex-row sm:gap-5 md:flex-col md:gap-0">
                    <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-start sm:gap-3">
                      <span
                        className="flex size-9 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-foreground shadow-sm"
                        aria-hidden
                      >
                        {index + 1}
                      </span>
                      <div
                        className="flex size-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary shadow-xs"
                        aria-hidden
                      >
                        <item.Icon className="size-7" strokeWidth={1.5} />
                      </div>
                    </div>
                    <div className="mt-5 min-w-0 sm:mt-0 md:mt-6">
                      <h3 className="text-lg font-semibold tracking-tight text-foreground">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                        {item.blurb}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-12 flex flex-wrap items-center gap-4 border-t border-border/50 pt-10">
              <Link
                href="/demo"
                className={cn(buttonVariants({ size: "lg" }), "inline-flex")}
              >
                Try a live demo
              </Link>
              <Link
                href="/how-it-works"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "lg" }),
                  "inline-flex text-muted-foreground",
                )}
              >
                Read the full walkthrough →
              </Link>
            </div>
          </div>
        </section>

        <section
          id="use-cases"
          aria-labelledby="use-cases-heading"
          className="scroll-mt-16 border-b border-border/60"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-24">
            <div className="max-w-2xl">
              <p className="text-sm font-medium uppercase tracking-widest text-primary">
                Use Cases
              </p>
              <h2
                id="use-cases-heading"
                className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
              >
                Built for teams drowning in repeatable work
              </h2>
              <p className="mt-4 text-muted-foreground leading-relaxed sm:text-lg">
                Voice workers handle calls and narration; browser workers tackle
                portals and forms—so humans stay on exceptions and relationships.
              </p>
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:gap-6">
              {[
                {
                  title: "Homecare Intake",
                  desc: "Qualify referrals, verify payer basics, capture care needs and preferred windows, and hand off a clean summary for scheduling.",
                  icon: Stethoscope,
                },
                {
                  title: "Insurance Verification",
                  desc: "Outbound or guided payer checks—eligibility, benefits, auth and referral requirements—with reference numbers your billing team can trust.",
                  icon: Shield,
                },
                {
                  title: "Customer QA Calls",
                  desc: "Structured follow-ups after a visit or delivery: ratings, verbatim feedback, and automatic flags when scores need a human callback.",
                  icon: Headset,
                },
                {
                  title: "Appointment Scheduling",
                  desc: "Browser automation that signs in, searches constraints, books the slot, and saves confirmation details where your ops stack expects them.",
                  icon: Calendar,
                },
              ].map((u) => (
                <div
                  key={u.title}
                  className="group flex flex-col rounded-2xl border border-border/60 bg-card p-6 shadow-xs transition-[border-color,box-shadow] duration-200 hover:border-primary/25 hover:shadow-md sm:p-7"
                >
                  <div className="flex size-12 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary transition-colors group-hover:border-primary/25 group-hover:bg-primary/[0.14]">
                    <u.icon className="size-6" strokeWidth={1.5} aria-hidden />
                  </div>
                  <h3 className="mt-5 text-lg font-semibold tracking-tight text-foreground">
                    {u.title}
                  </h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                    {u.desc}
                  </p>
                  <Link
                    href="/demo"
                    className="mt-5 inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    Try a related demo →
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="live-demo"
          aria-labelledby="demo-heading"
          className="scroll-mt-16 border-b border-border/60"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-24">
            <h2
              id="demo-heading"
              className="text-2xl font-semibold tracking-tight text-foreground"
            >
              Try a live demo
            </h2>
            <p className="mt-3 max-w-2xl text-muted-foreground leading-relaxed">
              Hear a worker on your phone or watch a browser flow stream
              screenshots with captured fields updating beside it.
            </p>
            <Link
              href="/demo"
              className={cn(buttonVariants({ size: "lg" }), "mt-6 inline-flex")}
            >
              Go to demo
            </Link>
          </div>
        </section>

        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="scroll-mt-16 border-b border-border/60 bg-muted/30"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-24">
            <h2
              id="pricing-heading"
              className="text-2xl font-semibold tracking-tight text-foreground"
            >
              Pricing
            </h2>
            <p className="mt-3 max-w-2xl text-muted-foreground leading-relaxed">
              Start with a single worker, grow to five, or talk to us for custom
              throughput, compliance, and integrations.
            </p>
            <Link
              href="/pricing"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "mt-6 inline-flex",
              )}
            >
              View plans
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
