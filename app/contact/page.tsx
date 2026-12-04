import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { ContactUsForm } from "@/components/public/ContactUsForm";
import { publicPageMeta } from "@/lib/page-metadata";
import {
  SITE_CONTACT_PHONE_DISPLAY,
  SITE_CONTACT_PHONE_E164,
  SITE_INQUIRIES_EMAIL,
} from "@/lib/siteContact";

export const metadata: Metadata = publicPageMeta({
  title: "Contact",
  description:
    "Talk to us about Starter, Growth, or Custom—share your workflow and we’ll map a pilot on Actualizer.",
  path: "/contact",
});

function ContactFormFallback() {
  return (
    <div
      className="space-y-4 rounded-xl border border-border/60 bg-card/50 p-6 shadow-xs"
      role="status"
      aria-busy="true"
      aria-label="Loading contact form"
    >
      <div className="h-4 w-36 animate-pulse rounded-md bg-muted/45" />
      <div className="h-10 w-full animate-pulse rounded-md bg-muted/35" />
      <div className="h-10 w-full animate-pulse rounded-md bg-muted/35" />
      <div className="h-28 w-full animate-pulse rounded-md bg-muted/30" />
    </div>
  );
}

export default function ContactPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-lg flex-1 px-6 py-16">
        <header className="mb-8 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Contact
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">
            Contact us
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Tell us which plan fits and how to reach you. You can already
            create a free private workspace from the dashboard; paid plans
            start with a quick conversation.
          </p>
          <p className="text-sm text-muted-foreground">
            <Link href="/pricing" className="font-medium text-primary underline-offset-4 hover:underline">
              ← Pricing
            </Link>
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Prefer to reach us directly? Call{" "}
            <a
              href={`tel:${SITE_CONTACT_PHONE_E164}`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {SITE_CONTACT_PHONE_DISPLAY}
            </a>{" "}
            or email{" "}
            <a
              href={`mailto:${SITE_INQUIRIES_EMAIL}`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {SITE_INQUIRIES_EMAIL}
            </a>
            . Inquiry submissions from this page and our forms are sent to the same address.
          </p>
        </header>
        <Suspense fallback={<ContactFormFallback />}>
          <ContactUsForm />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
