"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { LeadStageBadge } from "@/components/dashboard/LeadStageBadge";
import { dashSurface } from "@/components/dashboard/dashboard-states";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const COLORS = [
  "slate",
  "blue",
  "cyan",
  "violet",
  "green",
  "red",
  "amber",
  "orange",
  "pink",
  "teal",
  "gray",
] as const;

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

type StageRow = {
  _id: Id<"leadStages"> | null;
  key: string;
  label: string;
  color: string;
  order: number;
};

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  return "Something went wrong.";
}

export function LeadStagesSettingsContent() {
  const bootstrap = useMutation(api.leadStages.bootstrapDefaults);
  const stagesRaw = useQuery(api.leadStages.list) as StageRow[] | undefined;
  const create = useMutation(api.leadStages.create);
  const update = useMutation(api.leadStages.update);
  const remove = useMutation(api.leadStages.remove);
  const reorder = useMutation(api.leadStages.reorder);

  const [bootErr, setBootErr] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void bootstrap().catch((e) => {
      if (!cancelled) {
        setBootErr(errMsg(e));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bootstrap]);

  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [color, setColor] = useState<(typeof COLORS)[number]>("slate");
  const [creating, setCreating] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<Id<"leadStages"> | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editColor, setEditColor] = useState<(typeof COLORS)[number]>("slate");

  const stages = stagesRaw ?? [];
  const persisted = stages.filter(
    (s): s is StageRow & { _id: Id<"leadStages"> } => s._id !== null,
  );

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    setCreating(true);
    try {
      await create({ key, label, color });
      setKey("");
      setLabel("");
      setColor("slate");
    } catch (e) {
      setFormErr(errMsg(e));
    } finally {
      setCreating(false);
    }
  }

  function startEdit(row: StageRow & { _id: Id<"leadStages"> }) {
    setEditingId(row._id);
    setEditLabel(row.label);
    setEditColor(
      COLORS.includes(row.color as (typeof COLORS)[number])
        ? (row.color as (typeof COLORS)[number])
        : "slate",
    );
  }

  async function saveEdit(stageId: Id<"leadStages">) {
    await update({
      stageId,
      label: editLabel,
      color: editColor,
    });
    setEditingId(null);
  }

  async function move(
    stageId: Id<"leadStages">,
    dir: -1 | 1,
  ) {
    if (persisted.length < 2) return;
    const i = persisted.findIndex((s) => s._id === stageId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= persisted.length) return;
    const next = [...persisted];
    [next[i], next[j]] = [next[j], next[i]];
    await reorder({
      orderedStageIds: next.map((s) => s._id),
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/dashboard/settings"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          ← Settings
        </Link>
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
          Lead stages
        </h1>
        <p className="text-sm text-muted-foreground">
          Define pipeline stages for contacts. Keys are stored on each contact;
          labels and colors appear in the CRM.
        </p>
      </div>

      {bootErr ? (
        <p className="text-sm text-destructive" role="alert">
          {bootErr}
        </p>
      ) : null}

      <form
        onSubmit={onCreate}
        className={cn(
          "space-y-4 rounded-xl border border-border/60 bg-card p-4 shadow-xs",
          dashSurface,
        )}
      >
        <h2 className="text-sm font-semibold text-foreground">Add stage</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Key (snake_case)
            </span>
            <input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="negotiation"
              required
              disabled={creating}
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Label
            </span>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="Negotiation"
              required
              disabled={creating}
            />
          </label>
        </div>
        <label className="block max-w-xs space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">
            Color
          </span>
          <select
            value={color}
            onChange={(e) =>
              setColor(e.target.value as (typeof COLORS)[number])
            }
            className={cn(fieldClass, "h-9")}
            disabled={creating}
          >
            {COLORS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        {formErr ? (
          <p className="text-sm text-destructive" role="alert">
            {formErr}
          </p>
        ) : null}
        <Button type="submit" size="sm" disabled={creating}>
          {creating ? "Adding…" : "Add stage"}
        </Button>
      </form>

      <div
        className={cn(
          "rounded-xl border border-border/60 bg-card p-4 shadow-xs",
          dashSurface,
        )}
      >
        <h2 className="text-sm font-semibold text-foreground">Pipeline</h2>
        {stagesRaw === undefined ? (
          <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
        ) : stages.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No stages.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {stages.map((row) => {
              const pid = row._id;
              return (
              <li
                key={pid ?? row.key}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-border/50 bg-muted/10 px-3 py-2"
              >
                {pid !== null && editingId === pid ? (
                  <div className="flex min-w-[240px] flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {row.key}
                    </p>
                    <input
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      className={cn(fieldClass, "h-9 flex-1")}
                    />
                    <select
                      value={editColor}
                      onChange={(e) =>
                        setEditColor(e.target.value as (typeof COLORS)[number])
                      }
                      className={cn(fieldClass, "h-9 w-full sm:w-36")}
                    >
                      {COLORS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void saveEdit(pid)}
                      >
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <LeadStageBadge
                      stageKey={row.key}
                      stages={stages}
                      className="text-[10px]"
                    />
                    <span className="text-[11px] text-muted-foreground">
                      <span className="font-mono">{row.key}</span>
                      {pid === null ? (
                        <span className="ml-2 text-amber-600 dark:text-amber-400">
                          (defaults — save by using contacts or refresh)
                        </span>
                      ) : null}
                    </span>
                    {pid !== null ? (
                      <div className="ml-auto flex flex-wrap items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          aria-label="Move up"
                          onClick={() => void move(pid, -1)}
                          disabled={persisted.length < 2}
                        >
                          ↑
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          aria-label="Move down"
                          onClick={() => void move(pid, 1)}
                          disabled={persisted.length < 2}
                        >
                          ↓
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7"
                          onClick={() =>
                            startEdit({ ...row, _id: pid })
                          }
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          className="h-7"
                          onClick={() => void remove({ stageId: pid })}
                          disabled={persisted.length <= 1}
                        >
                          Delete
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
