import { redirect } from "next/navigation";

/** The old public settings page duplicated the dashboard one; send visitors there. */
export default function LegacySettingsPage() {
  redirect("/dashboard/settings");
}
