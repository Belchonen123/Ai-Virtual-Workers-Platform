"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { Button, buttonVariants } from "@/components/ui/button";
import { dashSurface } from "@/components/dashboard/dashboard-states";
import { cn } from "@/lib/utils";

const ENTITIES = [
  { id: "contact", label: "Contacts" },
  { id: "customer", label: "Customers" },
  { id: "deal", label: "Deals" },
] as const;

const TYPES = [
  "text",
  "number",
  "date",
  "url",
  "email",
  "phone",
  "boolean",
  "select",
] as const;

const fieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

type DefRow = {
  _id: Id<"customFieldDefs">;
  entity: string;
  key: string;
  label: string;
  type: string;
  options?: string[];
  order: number;
  createdAt: number;
};

function getErr(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}

export function CustomFieldsSettingsContent() {
  const [entity, setEntity] =
    useState<(typeof ENTITIES)[number]["id"]>("contact");
  const defs = useQuery(api.customFieldDefs.list, { entity }) as
    | DefRow[]
    | undefined;

  const create = useMutation(api.customFieldDefs.create);
  const update = useMutation(api.customFieldDefs.update);
  const remove = useMutation(api.customFieldDefs.remove);
  const reorder = useMutation(api.customFieldDefs.reorder);

  const [key, setKey] = useState("");
  const [label, setLabel] = useState("");
  const [type, setType] = useState<(typeof TYPES)[number]>("text");
  const [optionsText, setOptionsText] = useState("");
  const [creating, setCreating] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<Id<"customFieldDefs"> | null>(
    null,
  );
  const [editLabel, setEditLabel] = useState("");
  const [editType, setEditType] = useState<(typeof TYPES)[number]>("text");
  const [editOptionsText, setEditOptionsText] = useState("");

  const orderedIds = useMemo(
    () => (defs ?? []).map((d) => d._id),
    [defs],
  );

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    setCreating(true);
    try {
      const opts =
        type === "select"
          ? optionsText
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean)
          : undefined;
      await create({
        entity,
        key,
        label,
        type,
        ...(opts && opts.length ? { options: opts } : {}),
      });
      setKey("");
      setLabel("");
      setType("text");
      setOptionsText("");
    } catch (err) {
      setFormErr(getErr(err));
    } finally {
      setCreating(false);
    }
  }

  function startEdit(row: DefRow) {
    setEditingId(row._id);
    setEditLabel(row.label);
    setEditType(row.type as (typeof TYPES)[number]);
    setEditOptionsText((row.options ?? []).join("\n"));
  }

  async function saveEdit(defId: Id<"customFieldDefs">) {
    const opts =
      editType === "select"
        ? editOptionsText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
        : undefined;
    await update({
      defId,
      label: editLabel,
      type: editType,
      ...(editType === "select" && opts ? { options: opts } : {}),
    });
    setEditingId(null);
  }

  async function move(defId: Id<"customFieldDefs">, dir: -1 | 1) {
    if (!defs) return;
    const i = defs.findIndex((d) => d._id === defId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= defs.length) return;
    const next = [...defs];
    [next[i], next[j]] = [next[j], next[i]];
    await reorder({
      entity,
      orderedDefIds: next.map((d) => d._id),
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
          Custom fields
        </h1>
        <p className="text-sm text-muted-foreground">
          Define which extra fields appear on CRM records. Contact fields render
          on each contact detail page; extend definitions for customers and deals
          as you wire those UIs.
        </p>
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg border border-border/60 bg-muted/15 p-1">
        {ENTITIES.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setEntity(tab.id);
              setEditingId(null);
            }}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              entity === tab.id
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={onCreate}
        className={cn(
          "space-y-4 rounded-xl border border-border/60 bg-card p-4 shadow-xs",
          dashSurface,
        )}
      >
        <h2 className="text-sm font-semibold text-foreground">Add field</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Key (camelCase)
            </span>
            <input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              className={cn(fieldClass, "h-9")}
              placeholder="insuranceProvider"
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
              placeholder="Insurance Provider"
              required
              disabled={creating}
            />
          </label>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Type</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as (typeof TYPES)[number])}
            className={cn(fieldClass, "h-9")}
            disabled={creating}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        {type === "select" ? (
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Options (one per line)
            </span>
            <textarea
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              rows={4}
              className={cn(fieldClass, "min-h-[88px] resize-y")}
              disabled={creating}
            />
          </label>
        ) : null}
        {formErr ? (
          <p className="text-sm text-destructive" role="alert">
            {formErr}
          </p>
        ) : null}
        <Button type="submit" size="sm" disabled={creating}>
          {creating ? "Adding…" : "Add field"}
        </Button>
      </form>

      <div
        className={cn(
          "rounded-xl border border-border/60 bg-card p-4 shadow-xs",
          dashSurface,
        )}
      >
        <h2 className="text-sm font-semibold text-foreground">
          Fields for {ENTITIES.find((e) => e.id === entity)?.label}
        </h2>
        {defs === undefined ? (
          <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
        ) : defs.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No custom fields yet. Add one above.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {defs.map((d) => (
              <li
                key={d._id}
                className="rounded-lg border border-border/50 bg-muted/10 px-3 py-2"
              >
                {editingId === d._id ? (
                  <div className="space-y-2">
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {d.key}
                    </p>
                    <input
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      className={cn(fieldClass, "h-9")}
                    />
                    <select
                      value={editType}
                      onChange={(e) =>
                        setEditType(e.target.value as (typeof TYPES)[number])
                      }
                      className={cn(fieldClass, "h-9")}
                    >
                      {TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    {editType === "select" ? (
                      <textarea
                        value={editOptionsText}
                        onChange={(e) => setEditOptionsText(e.target.value)}
                        rows={3}
                        className={cn(fieldClass, "min-h-[72px] resize-y")}
                      />
                    ) : null}
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => saveEdit(d._id)}
                      >
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {d.label}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {d.key} · {d.type}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={orderedIds[0] === d._id}
                        onClick={() => move(d._id, -1)}
                      >
                        Up
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={
                          orderedIds[orderedIds.length - 1] === d._id
                        }
                        onClick={() => move(d._id, 1)}
                      >
                        Down
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => startEdit(d)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="xs"
                        onClick={async () => {
                          if (
                            confirm(
                              `Remove field “${d.label}”? Values stay on records until cleared manually.`,
                            )
                          ) {
                            await remove({ defId: d._id });
                          }
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
