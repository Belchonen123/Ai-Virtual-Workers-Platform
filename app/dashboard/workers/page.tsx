import type { Metadata } from "next";

import { WorkersPageShell } from "@/components/dashboard/WorkersPageShell";

export const metadata: Metadata = {
  title: "Workers",
  description:
    "Configure and monitor virtual workers, templates, and voice agents.",
};

export default function WorkersPage() {
  return <WorkersPageShell />;
}
