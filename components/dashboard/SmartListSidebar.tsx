"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  ChevronRight,
  Filter,
  ListFilter,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import type { ConditionOp } from "@/lib/workflow-conditions";
import type { SmartFilter, SmartFilterGroup } from "@/lib/smart-list-filters";
import {
  defaultContactFilterGroup,
  hotHomecareLeadsFilterGroup,
  isSmartFilterGroup,
} from "@/lib/smart-list-filters";

export type ContactFilterFieldMeta = {
  field: string;
  label: string;
  /** text | relativeDays (last call window) | leadStage */
  valueKind: "text" | "relativeDays" | "leadStage";
  ops: ConditionOp[];
};

const CONTACT_FIELDS: ContactFilterFieldMeta[] = [
  {
    field: "tags",
    label: "Tags",
    valueKind: "text",
    ops: ["contains", "eq", "starts_with"],
  },
  {
    field: "lastCallAt",
    label: "Last call",
    valueKind: "relativeDays",
    ops: ["gte", "lte", "gt", "lt"],
  },
  {
    field: "lastContactedAt",
    label: "Last contacted",
    valueKind: "relativeDays",
    ops: ["gte", "lte", "gt", "lt"],
  },
  {
    field: "leadStage",
    label: "Lead stage",
    valueKind: "leadStage",
    ops: ["eq", "neq"],
  },
  {
    field: "company",
    label: "Company",
    valueKind: "text",
    ops: ["contains", "eq", "starts_with"],
  },
  {
    field: "displayName",
    label: "Name",
    valueKind: "text",
    ops: ["contains", "eq", "starts_with"],
  },
  {
    field: "email",
    label: "Email",
    valueKind: "text",
    ops: ["contains", "eq", "starts_with"],
  },
];

function fieldMetaFor(
  entity: string,
  field: string,
): ContactFilterFieldMeta | undefined {
  if (entity !== "contact") return undefined;
  return CONTACT_FIELDS.find((f) => f.field === field);
}

function newEmptyCondition(entity: string): SmartFilter {
  if (entity === "contact") {
    return { field: "tags", op: "contains", value: "" };
  }
  return { field: "name", op: "contains", value: "" };
}

function FilterRowEditor({
  entity,
  filter,
  onChange,
  leadStageOptions,
}: {
  entity: string;
  filter: SmartFilter;
  onChange: (f: SmartFilter) => void;
  leadStageOptions: { key: string; label: string }[];
}) {
  const meta = fieldMetaFor(entity, filter.field);
  const ops = meta?.ops ?? (["eq", "contains"] as ConditionOp[]);

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border/50 bg-muted/15 p-2 sm:flex-row sm:items-center sm:flex-wrap">
      <select
        className="h-8 min-w-[7rem] rounded-md border border-border/60 bg-background px-2 text-[12px]"
        value={filter.field}
        onChange={(e) => {
          const f = e.target.value;
          const m = fieldMetaFor(entity, f);
          onChange({
            field: f,
            op: m?.ops[0] ?? "eq",
            value: m?.valueKind === "relativeDays" ? { relativeDays: 30 } : "",
          });
        }}
      >
        {entity === "contact"
          ? CONTACT_FIELDS.map((cf) => (
              <option key={cf.field} value={cf.field}>
                {cf.label}
              </option>
            ))
          : (
              <>
                <option value="name">Name</option>
                <option value="status">Status</option>
              </>
            )}
      </select>
      <select
        className="h-8 min-w-[6rem] rounded-md border border-border/60 bg-background px-2 text-[12px]"
        value={filter.op}
        onChange={(e) =>
          onChange({ ...filter, op: e.target.value as ConditionOp })
        }
      >
        {ops.map((op) => (
          <option key={op} value={op}>
            {op}
          </option>
        ))}
      </select>
      {meta?.valueKind === "relativeDays" ? (
        <div className="flex flex-1 flex-wrap items-center gap-1.5">
          <input
            type="number"
            min={1}
            className="h-8 w-20 rounded-md border border-border/60 bg-background px-2 text-[12px]"
            value={
              typeof filter.value === "object" &&
              filter.value !== null &&
              "relativeDays" in filter.value
                ? Number((filter.value as { relativeDays: number }).relativeDays)
                : 30
            }
            onChange={(e) => {
              const n = Math.max(1, Math.floor(Number(e.target.value) || 1));
              onChange({ ...filter, value: { relativeDays: n } });
            }}
          />
          <span className="text-[11px] text-muted-foreground">
            days ({filter.op === "gte" || filter.op === "gt"
              ? "recent / within window"
              : "older than window"})
          </span>
        </div>
      ) : meta?.valueKind === "leadStage" ? (
        <select
          className="h-8 min-w-[8rem] flex-1 rounded-md border border-border/60 bg-background px-2 text-[12px]"
          value={String(filter.value ?? "")}
          onChange={(e) => onChange({ ...filter, value: e.target.value })}
        >
          {leadStageOptions.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          className="h-8 min-w-[8rem] flex-1 rounded-md border border-border/60 bg-background px-2 text-[12px]"
          value={String(filter.value ?? "")}
          onChange={(e) => onChange({ ...filter, value: e.target.value })}
          placeholder="Value"
        />
      )}
    </div>
  );
}

function FilterGroupEditor({
  entity,
  group,
  onChange,
  leadStageOptions,
  depth,
}: {
  entity: string;
  group: SmartFilterGroup;
  onChange: (g: SmartFilterGroup) => void;
  leadStageOptions: { key: string; label: string }[];
  depth: number;
}) {
  const setLogic = (logic: "AND" | "OR") => onChange({ ...group, logic });

  const updateFilter = (index: number, f: SmartFilter | SmartFilterGroup) => {
    const next = [...group.filters];
    next[index] = f;
    onChange({ ...group, filters: next });
  };

  const removeAt = (index: number) => {
    const next = group.filters.filter((_, i) => i !== index);
    onChange({ ...group, filters: next });
  };

  const addCondition = () => {
    onChange({
      ...group,
      filters: [...group.filters, newEmptyCondition(entity)],
    });
  };

  const addGroup = () => {
    onChange({
      ...group,
      filters: [
        ...group.filters,
        { logic: "AND", filters: [newEmptyCondition(entity)] },
      ],
    });
  };

  return (
    <div
      className={cn(
        "space-y-2 rounded-lg border border-border/50 bg-background/40 p-2",
        depth > 0 && "ml-2 border-dashed",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">
          Match
        </span>
        <select
          className="h-7 rounded-md border border-border/60 bg-background px-2 text-[11px]"
          value={group.logic}
          onChange={(e) => setLogic(e.target.value as "AND" | "OR")}
        >
          <option value="AND">All (AND)</option>
          <option value="OR">Any (OR)</option>
        </select>
        <Button type="button" variant="outline" size="sm" onClick={addCondition}>
          <Plus className="mr-1 size-3.5" />
          Condition
        </Button>
        {depth < 4 ? (
          <Button type="button" variant="outline" size="sm" onClick={addGroup}>
            <Plus className="mr-1 size-3.5" />
            Group
          </Button>
        ) : null}
      </div>
      <ul className="space-y-2">
        {group.filters.map((item, i) => (
          <li key={i} className="flex flex-col gap-1 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              {isSmartFilterGroup(item) ? (
                <FilterGroupEditor
                  entity={entity}
                  group={item}
                  onChange={(g) => updateFilter(i, g)}
                  leadStageOptions={leadStageOptions}
                  depth={depth + 1}
                />
              ) : (
                <FilterRowEditor
                  entity={entity}
                  filter={item}
                  onChange={(f) => updateFilter(i, f)}
                  leadStageOptions={leadStageOptions}
                />
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0 text-muted-foreground"
              aria-label="Remove"
              onClick={() => removeAt(i)}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type SmartListSidebarProps = {
  entity: string;
  selectedListId: Id<"smartLists"> | null;
  onSelectList: (row: Doc<"smartLists"> | null) => void;
};

export function SmartListSidebar({
  entity,
  selectedListId,
  onSelectList,
}: SmartListSidebarProps) {
  const lists = useQuery(api.smartLists.listForEntity, { entity });
  const leadStages = useQuery(
    api.leadStages.list,
    entity === "contact" ? {} : "skip",
  );

  const createList = useMutation(api.smartLists.create);
  const updateList = useMutation(api.smartLists.update);
  const removeList = useMutation(api.smartLists.remove);

  const [editingId, setEditingId] = useState<Id<"smartLists"> | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftGroup, setDraftGroup] = useState<SmartFilterGroup>(
    defaultContactFilterGroup(),
  );
  const [busy, setBusy] = useState(false);
  const [pendingSelectId, setPendingSelectId] =
    useState<Id<"smartLists"> | null>(null);

  const editing = useMemo(() => {
    if (!editingId || !lists) return null;
    return lists.find((l) => l._id === editingId) ?? null;
  }, [editingId, lists]);

  useEffect(() => {
    if (!editing) return;
    setDraftName(editing.name);
    const fg = editing.filterGroup;
    if (isSmartFilterGroup(fg)) {
      setDraftGroup(fg);
    } else {
      setDraftGroup(defaultContactFilterGroup());
    }
  }, [editing]);

  useEffect(() => {
    if (!pendingSelectId || !lists) return;
    const row = lists.find((l) => l._id === pendingSelectId);
    if (row) {
      onSelectList(row);
      setPendingSelectId(null);
    }
  }, [pendingSelectId, lists, onSelectList]);

  const leadStageOptions = useMemo(() => {
    const rows = leadStages ?? [];
    return rows.map((s) => ({ key: s.key, label: s.label }));
  }, [leadStages]);

  const startCreate = useCallback(async () => {
    if (entity !== "contact") {
      toast.message("Smart list editor for this entity is minimal — use contact for full fields.");
    }
    setBusy(true);
    try {
      const id = await createList({
        entity,
        name: "New smart list",
        filterGroup: defaultContactFilterGroup() as unknown as Record<
          string,
          unknown
        >,
      });
      setEditingId(id);
      setPendingSelectId(id);
      toast.success("Smart list created — edit filters and save.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create");
    } finally {
      setBusy(false);
    }
  }, [createList, entity]);

  const startEdit = useCallback((row: Doc<"smartLists">) => {
    setEditingId(row._id);
  }, []);

  const saveDraft = useCallback(async () => {
    if (!editingId) return;
    setBusy(true);
    try {
      await updateList({
        listId: editingId,
        name: draftName.trim() || "Untitled",
        filterGroup: draftGroup as unknown as Record<string, unknown>,
      });
      toast.success("Smart list saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }, [updateList, editingId, draftName, draftGroup]);

  const deleteEditing = useCallback(async () => {
    if (!editingId) return;
    if (!globalThis.confirm("Delete this smart list?")) return;
    setBusy(true);
    try {
      await removeList({ listId: editingId });
      setEditingId(null);
      if (selectedListId === editingId) onSelectList(null);
      toast.message("Smart list removed.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }, [removeList, editingId, selectedListId, onSelectList]);

  const addHotHomecareTemplate = useCallback(async () => {
    setBusy(true);
    try {
      const id = await createList({
        entity: "contact",
        name: "Hot homecare leads",
        filterGroup: hotHomecareLeadsFilterGroup() as unknown as Record<
          string,
          unknown
        >,
      });
      setPendingSelectId(id);
      toast.success('Added "Hot homecare leads" — applying when synced.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add template");
    } finally {
      setBusy(false);
    }
  }, [createList]);

  return (
    <aside className="w-full shrink-0 space-y-3 lg:w-72">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <ListFilter className="size-4 text-primary" strokeWidth={1.75} />
        Smart lists
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        Saved filters run on the server. Select a list to narrow the table; clear
        to show everyone again.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || entity !== "contact"}
          onClick={() => void startCreate()}
        >
          <Plus className="mr-1 size-3.5" strokeWidth={1.75} />
          New list
        </Button>
        {entity === "contact" ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void addHotHomecareTemplate()}
          >
            <Filter className="mr-1 size-3.5" strokeWidth={1.75} />
            Hot homecare
          </Button>
        ) : null}
      </div>

      <div className="rounded-xl border border-border/60 bg-card/40 p-1">
        {lists === undefined ? (
          <p className="p-3 text-xs text-muted-foreground">Loading…</p>
        ) : lists.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground">
            No smart lists yet. Create one or add the sample segment.
          </p>
        ) : (
          <ul className="max-h-[40vh] overflow-y-auto">
            {lists.map((row) => {
              const active = selectedListId === row._id;
              return (
                <li key={row._id}>
                  <div
                    className={cn(
                      "flex items-center gap-1 rounded-lg px-2 py-1.5",
                      active ? "bg-primary/[0.1]" : "hover:bg-muted/50",
                    )}
                  >
                    <button
                      type="button"
                      className={cn(
                        "flex min-w-0 flex-1 items-center gap-1.5 text-left text-[13px]",
                        active ? "font-medium text-foreground" : "text-foreground",
                      )}
                      onClick={() => onSelectList(active ? null : row)}
                    >
                      <ChevronRight
                        className={cn(
                          "size-3.5 shrink-0 text-muted-foreground",
                          active && "text-primary",
                        )}
                        strokeWidth={1.75}
                      />
                      <span className="truncate">{row.name}</span>
                    </button>
                    <button
                      type="button"
                      className={cn(
                        buttonVariants({ variant: "ghost", size: "sm" }),
                        "size-8 shrink-0 p-0",
                      )}
                      aria-label={`Edit ${row.name}`}
                      onClick={() => startEdit(row)}
                    >
                      <Pencil className="size-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {editingId && editing ? (
        <div className="rounded-xl border border-border/60 bg-card p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              Edit list
            </span>
            <button
              type="button"
              className="rounded-md p-1 text-muted-foreground hover:bg-muted/60"
              aria-label="Close editor"
              onClick={() => setEditingId(null)}
            >
              <X className="size-4" strokeWidth={1.75} />
            </button>
          </div>
          <label className="block text-[11px] font-medium text-muted-foreground">
            Name
            <input
              className="mt-1 w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-[13px]"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
            />
          </label>
          {entity === "contact" ? (
            <FilterGroupEditor
              entity={entity}
              group={draftGroup}
              onChange={setDraftGroup}
              leadStageOptions={leadStageOptions}
              depth={0}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              Filter builder for this entity coming soon; lists are still stored
              for future screens.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void saveDraft()}
            >
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={() => void deleteEditing()}
            >
              Delete
            </Button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
