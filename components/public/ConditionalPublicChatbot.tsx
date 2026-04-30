"use client";

import { usePathname } from "next/navigation";
import { PublicChatbot } from "@/components/public/PublicChatbot";

export function ConditionalPublicChatbot() {
  const pathname = usePathname();
  if (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/admin")
  ) {
    return null;
  }
  return <PublicChatbot />;
}
