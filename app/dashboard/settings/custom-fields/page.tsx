import type { Metadata } from "next";

import { CustomFieldsSettingsContent } from "@/components/dashboard/CustomFieldsSettingsContent";

export const metadata: Metadata = {
  title: "Custom fields",
  description: "Add your own fields to contacts, customers and deals.",
};

export default function CustomFieldsSettingsPage() {
  return <CustomFieldsSettingsContent />;
}
