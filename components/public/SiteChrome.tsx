"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";
import { Menu, X } from "lucide-react";
import {
  SITE_CONTACT_PHONE_DISPLAY,
  SITE_CONTACT_PHONE_E164,
  SITE_INQUIRIES_EMAIL,
} from "@/lib/siteContact";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/demo", label: "Demo" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/crm", label: "CRM" },
  { href: "/pricing", label: "Pricing" },
  { href: "/docs", label: "API" },
  { href: "/contact", label: "Contact" },
] as const;

const navLink =
  "rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted/90 hover:text-foreground";

const dashboardLink =
  "inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/45";

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();

  const isCurrent = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/90 shadow-[0_1px_0_0_rgb(0_0_0/0.03)] backdrop-blur-xl dark:border-border/45 dark:bg-background/85 dark:shadow-[0_1px_0_0_rgb(255_255_255/0.06)]">
      <div className="mx-auto flex min-h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="rounded-md px-1 py-0.5 text-sm font-semibold tracking-tight text-foreground transition-colors duration-150 hover:text-primary"
        >
          Actualizer
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={isCurrent(href) ? "page" : undefined}
              className={cn(navLink, isCurrent(href) && "text-foreground")}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle className="hidden sm:inline-flex" />
          <Link href="/dashboard" className={dashboardLink}>
            Open dashboard
          </Link>
          <button
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-border/70 text-foreground transition-colors hover:bg-muted md:hidden"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? (
              <X className="size-4" aria-hidden />
            ) : (
              <Menu className="size-4" aria-hidden />
            )}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav
          id={menuId}
          aria-label="Main"
          className="border-t border-border/60 px-4 pb-4 pt-2 md:hidden"
        >
          <ul className="flex flex-col">
            {NAV_LINKS.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isCurrent(href) ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className={cn(
                    "block rounded-md px-2 py-3 text-base font-medium text-muted-foreground hover:bg-muted/90 hover:text-foreground",
                    isCurrent(href) && "text-foreground",
                  )}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3 sm:hidden">
            <span className="text-sm text-muted-foreground">Theme</span>
            <ThemeToggle />
          </div>
        </nav>
      ) : null}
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
                <Link className={link} href="/dashboard/settings">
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
