"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

const navLink = "transition-colors hover:text-foreground text-muted-foreground";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-border/80 bg-background/80 backdrop-blur-sm">
      <div className="mx-auto flex min-h-14 max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-3 sm:min-h-0 sm:py-0">
        <Link
          href="/"
          className="text-sm font-semibold tracking-tight text-foreground transition-opacity hover:opacity-80"
        >
          Actualizer
        </Link>
        <nav
          aria-label="Main"
          className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm sm:gap-x-6"
        >
          <Link className={navLink} href="/">
            Home
          </Link>
          <Link className={navLink} href="/demo">
            Demo
          </Link>
          <Link className={cn(navLink)} href="/how-it-works">
            How It Works
          </Link>
          <Link className={navLink} href="/pricing">
            Pricing
          </Link>
          <Link className={navLink} href="/settings">
            Settings
          </Link>
          <Link className={navLink} href="/contact">
            Contact
          </Link>
          <Link className={navLink} href="/docs">
            API
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const link =
    "text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline";
  return (
    <footer className="border-t border-border bg-muted/10">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-sm font-semibold text-foreground">Actualizer</p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Virtual workers for phone and browser—with transcripts, captured data,
              and integrations your team can trust.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Product
            </p>
            <ul className="mt-3 space-y-2 text-sm">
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
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Developers
            </p>
            <ul className="mt-3 space-y-2 text-sm">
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
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Company
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link className={link} href="/contact">
                  Contact
                </Link>
              </li>
              <li>
                <Link className={link} href="/">
                  Home
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <p className="mt-10 border-t border-border/70 pt-6 text-center text-sm text-muted-foreground">
          © {new Date().getFullYear()} Actualizer
        </p>
      </div>
    </footer>
  );
}
