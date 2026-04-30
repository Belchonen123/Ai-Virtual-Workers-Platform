import type { Metadata } from "next";
import Link from "next/link";
import { AppearanceThemeSection } from "@/components/appearance-theme-section";
import { SiteFooter, SiteHeader } from "@/components/public/SiteChrome";
import { SettingsWebhookForm } from "@/components/dashboard/SettingsWebhookForm";
import { publicPageMeta } from "@/lib/page-metadata";

export const metadata: Metadata = publicPageMeta({
  title: "Settings",
  description:
    "Configure outbound webhooks and integration endpoints for your Actualizer workspace (pilot / pre-production).",
  path: "/settings",
});

export default function PublicSettingsPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <SiteHeader />
      <main className="page-enter mx-auto max-w-2xl flex-1 px-6 py-16">
        <header className="mb-8 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Workspace
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">
            Settings
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            <strong className="font-medium text-foreground">No authentication yet</strong>
            —this page is for development and internal pilots. Do not rely on it for
            production tenant isolation until auth ships.
          </p>
        </header>

        <AppearanceThemeSection />

        <section className="space-y-4 rounded-xl border border-border/60 bg-muted/15 p-5 text-sm leading-relaxed text-muted-foreground">
          <h2 className="text-base font-semibold text-foreground">Outbound webhook</h2>
          <p>
            When a URL is saved, Convex delivers{" "}
            <strong className="font-medium text-foreground">POST</strong> requests with{" "}
            <code className="rounded bg-muted px-1 py-px text-xs">Content-Type: application/json</code>.
          </p>
          <ul className="list-inside list-disc space-y-1.5 pl-1">
            <li>
              <code className="rounded bg-muted px-1 text-[13px]">task.completed</code> /{" "}
              <code className="rounded bg-muted px-1 text-[13px]">task.failed</code> — task
              summary, captured data rows, and linked exception rows (if any).
            </li>
            <li>
              <code className="rounded bg-muted px-1 text-[13px]">exception.created</code>{" "}
              — fired when a new exception is recorded (e.g. browser/voice automation
              failure). You may receive this before or in addition to the task event for
              the same run.
            </li>
          </ul>
          <p>
            API details:{" "}
            <Link href="/docs" className="font-medium text-primary underline-offset-4 hover:underline">
              /docs
            </Link>
            .
          </p>
        </section>

        <div className="mt-8">
          <SettingsWebhookForm />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
