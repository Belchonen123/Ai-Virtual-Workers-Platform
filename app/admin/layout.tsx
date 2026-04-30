import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin",
  description: "Internal demo analytics and session overview (not indexed).",
  robots: { index: false, follow: false },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
