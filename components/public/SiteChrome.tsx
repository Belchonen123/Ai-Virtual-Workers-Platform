"use client";

import Link from "next/link";
import {
  SITE_CONTACT_PHONE_DISPLAY,
  SITE_CONTACT_PHONE_E164,
  SITE_INQUIRIES_EMAIL,
} from "@/lib/siteContact";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const navLinkBase =
  "rounded-md px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors duration-150";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/90 shadow-[0_1px_0_0_rgb(0_0_0/0.03)] backdrop-blur-xl dark:border-border/45 dark:bg-background/85 dark:shadow-[0_1px_0_0_rgb(255_255_255/0.06)]">
      <div className="mx-auto flex min-h-14 max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-3 sm:min-h-[3.25rem] sm:py-2.5">
        <Link
          href="/"
          className="rounded-md px-1 py-0.5 text-sm font-semibold tracking-tight text-foreground transition-colors duration-150 hover:text-primary"
        >
          Actualizer
        </Link>
        <nav
          aria-label="Main"
          className="flex flex-wrap items-center gap-x-1 gap-y-1.5 text-sm sm:gap-x-1.5"
        >
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/"
          >
            Home
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/demo"
          >
            Demo
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/crm"
          >
            CRM
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/how-it-works"
          >
            How It Works
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/pricing"
          >
            Pricing
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/settings"
          >
            Settings
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/contact"
          >
            Contact
          </Link>
          <Link
            className={cn(navLinkBase, "hover:bg-muted/90 hover:text-foreground")}
            href="/docs"
          >
            API
          </Link>
          <span
            className="mx-1 hidden h-5 w-px shrink-0 bg-border/80 sm:block"
            aria-hidden
          />
          <ThemeToggle className="sm:ml-0.5" />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const link =
    "rounded-sm text-muted-foreground underline-offset-4 transition-colors duration-150 hover:text-foreground hover:underline";
  return (
    <footer className="border-t border-border bg-muted/[0.35] dark:bg-muted/[0.06]">
      <div className="mx-auto max-w-5xl px-6 py-14 sm:py-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-12">
          <div className="lg:pr-4">
            <p className="text-sm font-semibold tracking-tight text-foreground">
              Actualizer
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Virtual workers for phone and browser—with transcripts, captured data,
              and integrations your team can trust.
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Product
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link className={link} href="/crm">
                  CRM
                </Link>
              </li>
              <li>
                <Link className={link} href="/demo">
                  Demo
                </Link>
              </li>
              <li>
                <Link className={link} href="/how-it-works">
                  How it works
                </Link>
              </li>
              <li>
                <Link className={link} href="/pricing">
                  Pricing
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Developers
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link className={link} href="/docs">
                  API reference
                </Link>
              </li>
              <li>
                <Link className={link} href="/settings">
                  Webhooks
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Company
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li>
                <Link className={link} href="/contact">
                  Contact
                </Link>
              </li>
              <li>
                <a className={link} href={`tel:${SITE_CONTACT_PHONE_E164}`}>
                  {SITE_CONTACT_PHONE_DISPLAY}
                </a>
              </li>
              <li>
                <a className={link} href={`mailto:${SITE_INQUIRIES_EMAIL}`}>
                  {SITE_INQUIRIES_EMAIL}
                </a>
              </li>
              <li>
                <Link className={link} href="/">
                  Home
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <p className="mt-12 border-t border-border/60 pt-8 text-center text-sm text-muted-foreground dark:border-border/40">
          © {new Date().getFullYear()} Actualizer
        </p>
      </div>
    </footer>
  );
}
