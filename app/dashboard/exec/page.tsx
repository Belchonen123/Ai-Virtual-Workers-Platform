import type { Metadata } from "next";

import { ExecDashboardHome } from "@/components/dashboard/ExecDashboardHome";

export const metadata: Metadata = {
  title: "Executive",
};

export default function ExecutivePage() {
  return (
    <div className="mx-auto max-w-7xl">
      <ExecDashboardHome allWorkspaces />
    </div>
  );
}
