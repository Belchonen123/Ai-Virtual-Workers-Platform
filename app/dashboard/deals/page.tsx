import type { Metadata } from "next";

import { DealsPipeline } from "@/components/dashboard/DealsPipeline";

export const metadata: Metadata = {
  title: "Deals",
};

export default function Page() {
  return (
    <div className="mx-auto max-w-7xl">
      <DealsPipeline />
    </div>
  );
}
