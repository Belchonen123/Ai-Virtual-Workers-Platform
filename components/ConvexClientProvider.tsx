"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { useMemo, type ReactNode } from "react";

export function ConvexClientProvider({
  children,
  url: urlFromServer,
}: {
  children: ReactNode;
  /** Passed by the root layout so the address can be set on the host, not only at build time. */
  url?: string;
}) {
  const url = urlFromServer ?? process.env.NEXT_PUBLIC_CONVEX_URL;
  const convex = useMemo(
    () => (url ? new ConvexReactClient(url) : null),
    [url],
  );

  if (!convex) {
    return <>{children}</>;
  }

  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
