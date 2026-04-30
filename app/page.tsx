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
  ArrowRight,
} from "lucide-react";

import {
  MarketingEyebrow,
  MarketingSectionHeader,
} from "@/components/public/marketing-primitives";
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
          className="relative overflow-hidden border-b border-border/55 dark:border-border/40"
        >
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
            <div className="absolute inset-0 bg-gradient-to-b from-muted/40 via-background to-background dark:from-muted/15 dark:via-background dark:to-background" />
            <div className="absolute -top-[52%] left-1/2 h-[min(88vh,840px)] w-[min(132vw,1180px)] -translate-x-1/2 rounded-[50%] bg-primary/[0.07] blur-[100px] dark:bg-primary/[0.11]" />
            <div className="absolute top-[28%] -right-[12%] h-[min(52vw,440px)] w-[min(52vw,440px)] rounded-full bg-primary/[0.045] blur-[90px] dark:bg-primary/[0.075]" />
          </div>
          <div className="relative mx-auto flex max-w-5xl flex-col gap-12 px-6 py-20 sm:gap-14 sm:py-28 lg:py-36">
            <div className="max-w-3xl space-y-7">
              <MarketingEyebrow>Virtual workers</MarketingEyebrow>
              <h1
                id="hero-heading"
                className="text-balance text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-[3.35rem] lg:leading-[1.06]"
              >
                Actualizer — Hire Virtual Workers.
              </h1>
              <p className="max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl sm:leading-relaxed">
                We set up AI workers that place calls, follow scripts, and carry
                out web tasks on your behalf—so you can hand off repetitive
                outreach and browser work without hiring a full team.
              </p>
              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                <Link
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "group w-full gap-2 shadow-md shadow-primary/15 sm:w-auto",
                  )}
                  href="/demo"
                >
                  Try a live demo
                  <ArrowRight
                    className="size-4 opacity-90 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
                <Link
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "w-full sm:w-auto",
                  )}
                  href="#how-it-works"
                >
                  How it works
                </Link>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground/90">
                Voice via Retell · Browser automation · Dashboard transcripts &
                captured fields
              </p>
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-steps-heading"
          className="scroll-mt-16 border-b border-border/55 bg-muted/[0.28] dark:border-border/40 dark:bg-muted/[0.08]"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <MarketingSectionHeader
              eyebrow="How it works"
              titleId="how-steps-heading"
              title="From template to live run in three steps"
              description="Spin up a worker, describe the job in plain English, then follow along as they call or browse—with transcripts, screenshots, and structured data you can use downstream."
            />
            <ol className="mt-14 grid list-none gap-10 md:mt-20 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border/45 dark:md:divide-border/35">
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
                        className="flex size-9 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-foreground shadow-sm ring-4 ring-primary/10 dark:ring-primary/20"
                        aria-hidden
                      >
                        {index + 1}
                      </span>
                      <div
                        className="flex size-[3.75rem] items-center justify-center rounded-2xl border border-primary/18 bg-primary/[0.08] text-primary shadow-sm dark:border-primary/25 dark:bg-primary/[0.12]"
                        aria-hidden
                      >
                        <item.Icon className="size-7" strokeWidth={1.5} />
                      </div>
                    </div>
                    <div className="mt-5 min-w-0 sm:mt-0 md:mt-7">
                      <h3 className="text-lg font-semibold tracking-tight text-foreground">
                        {item.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                        {item.blurb}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-14 flex flex-wrap items-center gap-3 border-t border-border/50 pt-12 dark:border-border/35 md:mt-16">
              <Link
                href="/demo"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "group inline-flex gap-2",
                )}
              >
                Launch demo
                <ArrowRight
                  className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden
                />
              </Link>
              <Link
                href="/how-it-works"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "lg" }),
                  "inline-flex text-muted-foreground hover:text-foreground",
                )}
              >
                Full walkthrough
              </Link>
            </div>
          </div>
        </section>

        <section
          id="use-cases"
          aria-labelledby="use-cases-heading"
          className="scroll-mt-16 border-b border-border/55 dark:border-border/40"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <MarketingSectionHeader
              eyebrow="Use cases"
              titleId="use-cases-heading"
              title="Built for teams drowning in repeatable work"
              description="Voice workers handle calls and narration; browser workers tackle portals and forms—so humans stay on exceptions and relationships."
            />
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:mt-14 lg:gap-6">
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
                  className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/55 bg-card p-6 shadow-sm ring-1 ring-black/[0.03] transition-[border-color,box-shadow,transform] duration-200 hover:border-primary/28 hover:shadow-md hover:ring-primary/10 dark:ring-white/[0.04] dark:hover:border-primary/35 sm:p-7"
                >
                  <div className="flex size-12 items-center justify-center rounded-xl border border-primary/16 bg-primary/[0.07] text-primary transition-colors duration-200 group-hover:border-primary/28 group-hover:bg-primary/[0.11] dark:bg-primary/[0.10]">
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
                    className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-primary transition-colors duration-150 hover:gap-1.5 hover:text-primary/90"
                  >
                    Try a related demo
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="live-demo"
          aria-labelledby="demo-heading"
          className="scroll-mt-16 border-b border-border/55 dark:border-border/40"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <div className="rounded-2xl border border-border/55 bg-gradient-to-br from-muted/50 via-card to-card p-8 shadow-sm ring-1 ring-black/[0.03] dark:from-muted/12 dark:via-card dark:to-card dark:ring-white/[0.04] sm:p-10 md:p-12">
              <div className="max-w-2xl space-y-4">
                <MarketingEyebrow>Interactive</MarketingEyebrow>
                <h2
                  id="demo-heading"
                  className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
                >
                  Try a live demo
                </h2>
                <p className="text-pretty text-muted-foreground leading-relaxed sm:text-lg">
                  Hear a worker on your phone or watch a browser flow stream
                  screenshots with captured fields updating beside it.
                </p>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/demo"
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "group gap-2",
                  )}
                >
                  Open demo
                  <ArrowRight
                    className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
                <Link
                  href="/docs"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                  )}
                >
                  API overview
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section
          id="pricing"
          aria-labelledby="pricing-heading"
          className="scroll-mt-16 border-b border-border/55 bg-muted/[0.22] dark:border-border/40 dark:bg-muted/[0.06]"
        >
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <div className="flex flex-col gap-10 md:flex-row md:items-end md:justify-between md:gap-12">
              <MarketingSectionHeader
                eyebrow="Pricing"
                titleId="pricing-heading"
                title="Plans that scale with your automation"
                description="Start with a single worker, grow to a fleet, or talk to us for custom throughput and integrations."
                className="md:max-w-xl"
              />
              <Link
                href="/pricing"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "shrink-0 self-start md:self-auto",
                )}
              >
                Compare tiers
              </Link>
            </div>
          </div>
        </section>

        <section className="border-b border-border/55 bg-gradient-to-b from-primary/[0.07] via-background to-background dark:border-border/40 dark:from-primary/[0.11]">
          <div className="mx-auto flex max-w-5xl flex-col items-start gap-6 px-6 py-16 sm:flex-row sm:items-center sm:justify-between sm:py-20">
            <div className="max-w-xl space-y-2">
              <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                Ready to hand off the repetitive work?
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Talk through your workflows—we&apos;ll map voice and browser paths
                and show you a pilot on your real scenarios.
              </p>
            </div>
            <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:flex-row">
              <Link
                href="/contact"
                className={cn(buttonVariants({ size: "lg" }), "justify-center")}
              >
                Contact sales
              </Link>
              <Link
                href="/demo"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "justify-center",
                )}
              >
                Try demo first
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
