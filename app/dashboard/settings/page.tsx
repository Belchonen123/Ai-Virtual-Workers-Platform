import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ListChecks, SlidersHorizontal } from "lucide-react";

import { AppearanceThemeSection } from "@/components/appearance-theme-section";
import { SettingsAiNextActionForm } from "@/components/dashboard/SettingsAiNextActionForm";
import { SettingsWebhooksSection } from "@/components/dashboard/SettingsWebhooksSection";

export const metadata: Metadata = {
  title: "Settings",
  description:
    "Appearance, lead stages, custom fields, suggestion guidance and webhooks for this workspace.",
};

const crmLinks = [
  {
    href: "/dashboard/settings/lead-stages",
    title: "Lead stages",
    description: "Name, color and order the stages a contact moves through.",
    icon: ListChecks,
  },
  {
    href: "/dashboard/settings/custom-fields",
    title: "Custom fields",
    description: "Add your own fields to contacts, customers and deals.",
    icon: SlidersHorizontal,
  },
] as const;

const sectionLabel =
  "text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground";

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Settings
        </h1>
        <p className="text-sm leading-snug text-muted-foreground">
          How this workspace looks, how your CRM is organized, and where
          finished work is sent.
        </p>
      </div>

      <AppearanceThemeSection />

      <section aria-labelledby="settings-crm" className="space-y-3">
        <h2 id="settings-crm" className={sectionLabel}>
          CRM
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {crmLinks.map(({ href, title, description, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                className="group flex h-full items-start gap-3 rounded-xl border border-border/60 bg-card p-4 outline-none transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">
                    {title}
                  </span>
                  <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">
                    {description}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
        <SettingsAiNextActionForm />
      </section>

      <section aria-labelledby="settings-webhooks" className="space-y-3">
        <h2 id="settings-webhooks" className={sectionLabel}>
          Webhooks
        </h2>
        <SettingsWebhooksSection />
      </section>
    </div>
  );
}
