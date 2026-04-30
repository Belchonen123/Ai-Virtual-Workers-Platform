"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

function ConvexPingInner() {
  const result = useQuery(api.connectionTest.ping);

  if (result === undefined) {
    return (
      <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        Loading Convex…
      </p>
    );
  }

  return (
    <p
      className="rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-foreground"
      data-testid="convex-ping"
    >
      <span className="font-medium text-primary">{result.message}</span>
      <span className="text-muted-foreground"> · deployment reachable</span>
    </p>
  );
}

export function ConvexPing() {
  if (!process.env.NEXT_PUBLIC_CONVEX_URL) {
    return (
      <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        Run <code className="font-mono text-foreground">npx convex dev</code> to
        create <code className="font-mono text-foreground">.env.local</code>{" "}
        with <code className="font-mono text-foreground">NEXT_PUBLIC_CONVEX_URL</code>
        .
      </p>
    );
  }

  return <ConvexPingInner />;
}
