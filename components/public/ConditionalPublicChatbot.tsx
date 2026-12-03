"use client";

import { usePathname } from "next/navigation";
import { PublicChatbot } from "@/components/public/PublicChatbot";

export function ConditionalPublicChatbot() {
  const pathname = usePathname();
  if (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/book") ||
    pathname.startsWith("/embed")
  ) {
    return null;
  }
  return <PublicChatbot />;
}
