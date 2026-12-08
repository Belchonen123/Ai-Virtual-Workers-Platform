import type { Metadata } from "next";

import { FollowUpQueuePage } from "@/components/dashboard/VirtualWorkerPanels";

export const metadata: Metadata = { title: "Follow-up calls" };

export default function Page() {
  return <FollowUpQueuePage />;
}
