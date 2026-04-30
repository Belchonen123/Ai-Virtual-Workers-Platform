import type { Metadata } from "next";

import { ExceptionsTable } from "@/components/dashboard/ExceptionsTable";

export const metadata: Metadata = {
  title: "Exceptions",
  description:
    "Escalations and anomalies that need a human—prioritized for review.",
};

export default function ExceptionsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Exceptions
        </h1>
        <p className="max-w-xl text-sm leading-snug text-muted-foreground">
          Task-linked failures and escalations. Resolve items when they are
          handled or no longer need action.
        </p>
      </div>
      <ExceptionsTable />
    </div>
  );
}
