import type { Metadata } from "next";
import Link from "next/link";

import { DashboardEmptyState } from "@/components/dashboard/dashboard-states";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "New worker",
  description: "Create a virtual worker from a template or custom instructions.",
};

export default function NewWorkerPage() {
  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Create worker
        </h1>
        <p className="text-sm leading-snug text-muted-foreground">
          Guided setup is coming soon. You can add workers from the Workers
          page today.
        </p>
      </div>
      <DashboardEmptyState
        className="py-6"
        title="Form coming soon"
        description="Use Create New Worker on the Workers list, or insert records via Convex until this flow ships."
        action={
          <Link
            href="/dashboard/workers"
            className={cn(buttonVariants({ variant: "default" }), "inline-flex")}
          >
            Back to Workers
          </Link>
        }
      />
    </div>
  );
}
