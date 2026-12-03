import type { Metadata } from "next";

import { WorkspaceInbox } from "@/components/inbox/WorkspaceInbox";

export const metadata: Metadata = {
  title: "Inbox",
};

export default function Page() {
  return <WorkspaceInbox />;
}
