import type { Metadata } from "next";

import { TasksPageContent } from "@/components/dashboard/TasksPageContent";

export const metadata: Metadata = {
  title: "Tasks",
  description:
    "Every phone and browser run, searchable and filterable with live status.",
};

export default function TasksPage() {
  return <TasksPageContent />;
}
