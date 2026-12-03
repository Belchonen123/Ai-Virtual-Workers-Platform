"use client";

import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";

export default function UnsubscribePage() {
  const params = useParams();
  const router = useRouter();
  const raw = params.token;
  const token = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : "";
  const preview = useQuery(
    api.compliance.unsubscribeTokenPreview,
    token ? { token } : "skip",
  );
  const unsub = useMutation(api.compliance.unsubscribeEmailByToken);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run() {
    if (!token) return;
    setErr(null);
    setBusy(true);
    try {
      const r = await unsub({ token });
      if (!r.ok) {
        setErr("This link is invalid or has already been used.");
        return;
      }
      setDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-muted-foreground">
        Missing unsubscribe token.
      </div>
    );
  }

  if (preview === undefined) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (preview === null) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-destructive">
        This unsubscribe link is not valid.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-6 px-4 py-16">
      <h1 className="text-xl font-semibold text-foreground">Unsubscribe</h1>
      {done ? (
        <p className="text-sm text-muted-foreground">
          You will no longer receive marketing email at this address for{" "}
          <span className="font-medium text-foreground">{preview.displayName}</span>.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Confirm that you want to stop marketing emails for{" "}
            <span className="font-medium text-foreground">{preview.displayName}</span>.
          </p>
          {err ? <p className="text-sm text-destructive">{err}</p> : null}
          <Button type="button" disabled={busy} onClick={() => void run()}>
            {busy ? "Updating…" : "Unsubscribe"}
          </Button>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        <button
          type="button"
          className="text-primary underline"
          onClick={() => router.push("/")}
        >
          Back to home
        </button>
      </p>
    </div>
  );
}
