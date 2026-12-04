import type { Metadata } from "next";

import { WorkersPageShell } from "@/components/dashboard/WorkersPageShell";

export const metadata: Metadata = {
  title: "Workers",
  description:
    "Configure and monitor virtual workers, templates, and voice agents.",
};

export default async function WorkersPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const { new: createNew } = await searchParams;
  return <WorkersPageShell initialCreateOpen={createNew === "1"} />;
}
