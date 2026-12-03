import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

const templates = [
  {
    slug: "web-lead-sms-voice",
    title: "Web lead: SMS then voice",
    description: "Text new web leads quickly, wait, then call if they stay silent.",
  },
  {
    slug: "booked-confirm-email-sms",
    title: "Booked confirmation",
    description: "Confirm booked appointments by email and SMS.",
  },
  {
    slug: "call-objection-followup",
    title: "Objection follow-up",
    description: "Create a follow-up path after a call ends with an objection.",
  },
];

export const metadata: Metadata = {
  title: "Workflow Templates",
};

export default function Page() {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Workflow templates
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Start from a known-good automation, then tune the trigger and steps.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {templates.map((template) => (
          <div
            key={template.slug}
            className="rounded-lg border border-border/60 bg-card p-4 shadow-xs"
          >
            <h2 className="text-sm font-semibold text-foreground">
              {template.title}
            </h2>
            <p className="mt-2 min-h-16 text-sm text-muted-foreground">
              {template.description}
            </p>
            <Link
              href={`/dashboard/workflows/new?template=${template.slug}`}
              className={buttonVariants({ size: "sm", className: "mt-4 w-full" })}
            >
              Use template
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
