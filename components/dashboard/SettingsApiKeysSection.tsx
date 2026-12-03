"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";

import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import type { Id } from "@/convex/_generated/dataModel";

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function SettingsApiKeysSection() {
  const rows = useQuery(api.apiKeys.list);
  const create = useMutation(api.apiKeys.create);
  const revoke = useMutation(api.apiKeys.revoke);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<Id<"apiKeys"> | null>(null);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Name is required");
      return;
    }
    setCreating(true);
    try {
      const out = await create({ name: trimmed });
      setRevealedKey(out.key);
      setName("");
      toast.success("API key created — copy it now; it will not be shown again.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create key");
    } finally {
      setCreating(false);
    }
  }

  async function onRevoke(keyId: Id<"apiKeys">) {
    setRevokingId(keyId);
    try {
      await revoke({ keyId });
      toast.success("API key revoked");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not revoke");
    } finally {
      setRevokingId(null);
    }
  }

  if (rows === undefined) {
    return (
      <div className="h-40 animate-pulse rounded-lg border border-border/50 bg-muted/30" />
    );
  }

  return (
    <div className="space-y-6 rounded-xl border border-border/60 bg-card p-5">
      <div>
        <h2 className="text-sm font-semibold text-foreground">API keys</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Keys authenticate requests to{" "}
          <code className="rounded bg-muted px-1 text-xs">/api/v1/*</code> when{" "}
          <code className="rounded bg-muted px-1 text-xs">REQUIRE_API_AUTH=1</code>{" "}
          is set on the Next.js server. Send{" "}
          <code className="rounded bg-muted px-1 text-xs">x-api-key</code> or{" "}
          <code className="rounded bg-muted px-1 text-xs">Authorization: Bearer …</code>
          .
        </p>
      </div>

      {revealedKey ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4">
          <p className="text-sm font-medium text-foreground">Copy this secret now</p>
          <p className="mt-1 text-xs text-muted-foreground">
            It is only shown once. After you leave this page, only the key prefix is visible.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="max-w-full break-all rounded-md bg-muted px-2 py-1.5 text-xs">
              {revealedKey}
            </code>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(revealedKey);
                toast.success("Copied to clipboard");
              }}
            >
              Copy
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRevealedKey(null)}
            >
              Done
            </Button>
          </div>
        </div>
      ) : null}

      <form onSubmit={onCreate} className="space-y-3">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="api-key-name">
            New key name
          </label>
          <input
            id="api-key-name"
            className={fieldClass}
            placeholder="Production export, CI runner, …"
            value={name}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
            autoComplete="off"
          />
        </div>
        <Button type="submit" size="sm" disabled={creating}>
          {creating ? "Creating…" : "Create API key"}
        </Button>
      </form>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Existing keys
        </h3>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No keys yet.</p>
        ) : (
          <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
            {rows.map((row) => (
              <li
                key={row.keyId}
                className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="text-sm font-medium text-foreground">{row.name}</div>
                  <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                    {row.prefix}…
                    {row.revokedAt != null ? (
                      <span className="ml-2 text-destructive">revoked</span>
                    ) : null}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Scopes: {row.scopes.join(", ")}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Created {new Date(row.createdAt).toLocaleString()}
                    {row.lastUsedAt != null
                      ? ` · Last used ${new Date(row.lastUsedAt).toLocaleString()}`
                      : ""}
                  </div>
                </div>
                {row.revokedAt == null ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0 border-destructive/50 text-destructive hover:bg-destructive/10"
                    disabled={revokingId === row.keyId}
                    onClick={() => onRevoke(row.keyId)}
                  >
                    {revokingId === row.keyId ? "Revoking…" : "Revoke"}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
