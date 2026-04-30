import type { Metadata } from "next";

import { ContactsTable } from "@/components/dashboard/ContactsTable";

export const metadata: Metadata = {
  title: "Contacts",
  description:
    "People your workers reached—history, captures, and follow-ups in one place.",
};

export default function ContactsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Contacts
        </h1>
        <p className="max-w-xl text-sm leading-snug text-muted-foreground">
          People your workers reach by phone or automation. Stats combine call
          logs and captured data linked to each contact.
        </p>
      </div>
      <ContactsTable />
    </div>
  );
}
