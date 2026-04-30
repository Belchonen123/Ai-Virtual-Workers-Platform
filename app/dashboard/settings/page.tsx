import type { Metadata } from "next";

import { AppearanceThemeSection } from "@/components/appearance-theme-section";
import { SettingsWebhookForm } from "@/components/dashboard/SettingsWebhookForm";

export const metadata: Metadata = {
  title: "Settings",
  description: "Webhooks, integration URLs, and workspace preferences.",
};

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Settings
        </h1>
        <p className="text-sm leading-snug text-muted-foreground">
          Workspace preferences, integrations, and billing.
        </p>
      </div>
      <AppearanceThemeSection />
      <SettingsWebhookForm />
    </div>
  );
}
