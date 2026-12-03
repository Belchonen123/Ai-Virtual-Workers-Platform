"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

import { CallDispositionBadge } from "@/components/dashboard/CallDispositionBadge";
import { TagPicker } from "@/components/dashboard/TagPicker";
import {
  DashboardEmptyState,
  DashboardTableSkeleton,
  dashRow,
} from "@/components/dashboard/dashboard-states";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function formatLastContacted(ts: number | null): string {
  if (ts == null) return "Never";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

const empty = () => (
  <span className="text-muted-foreground">—</span>
);

const editInputClass =
  "h-8 w-full min-w-[10rem] rounded-md border border-input bg-background px-2 text-[13px] text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/35";

const dialogFieldClass =
  "flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50";

function getConvexErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = (err as { message: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "Something went wrong.";
}

import type { SmartFilterGroup } from "@/lib/smart-list-filters";

function InlineEditPhoneEmail({
  contactId,
  field,
  value,
}: {
  contactId: Id<"contacts">;
  field: "phone" | "email";
  value: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const updateContact = useMutation(api.contacts.update);

  useEffect(() => {
    if (!editing) {
      setDraft(value ?? "");
    }
  }, [value, editing]);

  const cancel = useCallback(() => {
    setDraft(value ?? "");
    setEditing(false);
    setError(null);
  }, [value]);

  const save = useCallback(async () => {
    setError(null);
    setSaving(true);
    try {
      const result = await updateContact({
        contactId,
        [field]: draft.trim() || undefined,
      });
      if (result.conflict) {
        setError("In use by another contact");
        return;
      }
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }, [contactId, draft, field, updateContact]);

  if (editing) {
    return (
      <div
        className="flex min-w-[12rem] max-w-[280px] flex-col gap-1"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <input
            type={field === "email" ? "email" : "tel"}
            className={editInputClass}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={saving}
            autoFocus
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              }
            }}
            aria-label={field === "phone" ? "Edit phone" : "Edit email"}
          />
          {saving ? (
            <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
              Saving…
            </span>
          ) : null}
        </div>
        {error ? (
          <span className="text-[10px] text-destructive">{error}</span>
        ) : null}
      </div>
    );
  }

  const display = value?.trim();
  return (
    <div
      role="button"
      tabIndex={0}
      className={cn(
        "cursor-text rounded-md px-1.5 py-1 text-left outline-none transition-colors",
        "hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/35",
      )}
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
        setError(null);
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setEditing(true);
          setError(null);
        }
      }}
    >
      {display ? (
        <span
          className={cn(
            "text-foreground",
            field === "email" && "block max-w-[200px] truncate",
          )}
          title={display}
        >
          {display}
        </span>
      ) : (
        <span className="text-muted-foreground/80 italic">Add {field}…</span>
      )}
    </div>
  );
}

type ContactsTableProps = {
  includeDemo: boolean;
  /** P11.2 — when set, server filters the list */
  filterGroup?: SmartFilterGroup;
  sortBy?: string;
  sortDir?: string;
};

export function ContactsTable({
  includeDemo,
  filterGroup,
  sortBy,
  sortDir,
}: ContactsTableProps) {
  const router = useRouter();
  const rows = useQuery(api.contacts.listForTable, {
    includeDemo,
    filterGroup:
      filterGroup !== undefined
        ? (filterGroup as unknown as Record<string, unknown>)
        : undefined,
    sortBy: sortBy ?? undefined,
    sortDir: sortDir ?? undefined,
  });
  const leadStages = useQuery(api.leadStages.list);

  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const [leadDialogOpen, setLeadDialogOpen] = useState(false);
  const [bulkTagPick, setBulkTagPick] = useState<string[]>([]);
  const [leadDraft, setLeadDraft] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);

  const tagFormId = useId();
  const leadFormId = useId();
  const selectAllRef = useRef<HTMLInputElement>(null);

  const bulkTag = useMutation(api.contacts.bulkTag);
  const bulkSetLeadStage = useMutation(api.contacts.bulkSetLeadStage);
  const bulkArchive = useMutation(api.contacts.bulkArchive);
  const bulkDelete = useMutation(api.contacts.bulkDelete);

  useEffect(() => {
    if (rows === undefined) return;
    setSelected((prev) => {
      const allowed = new Set(rows.map((r) => r._id as string));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (allowed.has(id)) next.add(id);
        else changed = true;
      }
      if (!changed && next.size === prev.size) return prev;
      return next;
    });
  }, [rows]);

  const selectedIds = useMemo(
    () => Array.from(selected) as Id<"contacts">[],
    [selected],
  );

  const allSelected =
    rows !== undefined &&
    rows.length > 0 &&
    rows.every((r) => selected.has(r._id as string));

  const someSelected =
    rows !== undefined &&
    rows.some((r) => selected.has(r._id as string)) &&
    !allSelected;

  useEffect(() => {
    const el = selectAllRef.current;
    if (el) {
      el.indeterminate = someSelected;
    }
  }, [someSelected]);

  const toggleSelectAll = useCallback(() => {
    if (rows === undefined) return;
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(rows.map((r) => r._id as string)));
    }
  }, [rows, allSelected]);

  const toggleRow = useCallback((id: Id<"contacts">) => {
    const key = id as string;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelected(new Set()), []);

  useEffect(() => {
    if (!tagDialogOpen && !leadDialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTagDialogOpen(false);
        setLeadDialogOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tagDialogOpen, leadDialogOpen]);

  useEffect(() => {
    if (!tagDialogOpen && !leadDialogOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [tagDialogOpen, leadDialogOpen]);

  useEffect(() => {
    if (tagDialogOpen) {
      setBulkTagPick([]);
      setDialogError(null);
      setDialogBusy(false);
    }
  }, [tagDialogOpen]);

  useEffect(() => {
    if (leadDialogOpen) {
      setLeadDraft(leadStages?.[0]?.key ?? "");
      setDialogError(null);
      setDialogBusy(false);
    }
  }, [leadDialogOpen, leadStages]);

  async function submitTag(e: React.FormEvent) {
    e.preventDefault();
    setDialogError(null);
    const t = bulkTagPick[0]?.trim() ?? "";
    if (!t) {
      setDialogError("Tag is required.");
      return;
    }
    setDialogBusy(true);
    try {
      await bulkTag({ ids: selectedIds, tag: t });
      setTagDialogOpen(false);
      clearSelection();
    } catch (err) {
      setDialogError(getConvexErrorMessage(err));
    } finally {
      setDialogBusy(false);
    }
  }

  async function submitLeadStage(e: React.FormEvent) {
    e.preventDefault();
    setDialogError(null);
    const t = leadDraft.trim();
    if (!t) {
      setDialogError("Lead stage is required.");
      return;
    }
    setDialogBusy(true);
    try {
      await bulkSetLeadStage({ ids: selectedIds, leadStage: t });
      setLeadDialogOpen(false);
      clearSelection();
    } catch (err) {
      setDialogError(getConvexErrorMessage(err));
    } finally {
      setDialogBusy(false);
    }
  }

  async function runArchive() {
    const n = selectedIds.length;
    if (
      !globalThis.confirm(
        `Archive ${n} contact${n === 1 ? "" : "s"}? They will be hidden from the default list.`,
      )
    ) {
      return;
    }
    try {
      await bulkArchive({ ids: selectedIds });
      clearSelection();
    } catch {
      globalThis.alert("Could not archive contacts.");
    }
  }

  async function runDelete() {
    const n = selectedIds.length;
    if (
      !globalThis.confirm(
        `Permanently delete ${n} contact${n === 1 ? "" : "s"}? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      await bulkDelete({ ids: selectedIds });
      clearSelection();
    } catch {
      globalThis.alert("Could not delete contacts.");
    }
  }

  function exportSelectedCsv() {
    const ids = selectedIds.join(",");
    globalThis.location.assign(
      `/api/v1/export/contacts?ids=${encodeURIComponent(ids)}`,
    );
  }

  if (rows === undefined) {
    return <DashboardTableSkeleton rows={6} />;
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        title={filterGroup ? "No matching contacts" : "No contacts yet"}
        description={
          filterGroup
            ? "Try clearing the smart list or loosening its filters."
            : "Add people in Convex or sync from your CRM. Link call logs and captured data to contacts to populate interactions automatically."
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      {selected.size > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/35 px-3 py-2.5"
          role="toolbar"
          aria-label="Bulk actions"
        >
          <span className="text-[13px] font-medium text-foreground">
            {selected.size} selected
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTagDialogOpen(true)}
            >
              Tag
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLeadDialogOpen(true)}
            >
              Set lead stage
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void runArchive()}
            >
              Archive
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void runDelete()}
            >
              Delete
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={exportSelectedCsv}
            >
              Export selected as CSV
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearSelection}
            >
              Clear
            </Button>
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[1020px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border/60 bg-muted/30">
              <th className="w-10 px-2 py-3">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="size-4 cursor-pointer rounded border-input accent-primary"
                  aria-label="Select all contacts"
                />
              </th>
              <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                Name
              </th>
              <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                Phone
              </th>
              <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                Email
              </th>
              <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                Last Contacted
              </th>
              <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                Last call
              </th>
              <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                Total Interactions
              </th>
              <th className="whitespace-nowrap px-4 py-3 font-medium text-muted-foreground">
                Source
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row._id}
                role="link"
                tabIndex={0}
                aria-label={`Open ${row.displayName}`}
                className={cn(
                  "cursor-pointer border-b border-border/40 last:border-b-0",
                  dashRow,
                  selected.has(row._id as string) && "bg-muted/20",
                  "hover:bg-muted/25 focus-visible:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                )}
                onClick={() => router.push(`/dashboard/contacts/${row._id}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    router.push(`/dashboard/contacts/${row._id}`);
                  }
                }}
              >
                <td
                  className="px-2 py-3"
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(row._id as string)}
                    onChange={() => toggleRow(row._id)}
                    className="size-4 cursor-pointer rounded border-input accent-primary"
                    aria-label={`Select ${row.displayName}`}
                  />
                </td>
                <td className="max-w-[220px] truncate px-4 py-3 font-medium text-foreground">
                  {row.displayName}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                  <InlineEditPhoneEmail
                    contactId={row._id}
                    field="phone"
                    value={row.phone}
                  />
                </td>
                <td className="max-w-[240px] px-4 py-3 text-muted-foreground">
                  <InlineEditPhoneEmail
                    contactId={row._id}
                    field="email"
                    value={row.email}
                  />
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                  {formatLastContacted(row.lastContactedAt)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                  {row.lastCallDisposition ? (
                    <CallDispositionBadge disposition={row.lastCallDisposition} />
                  ) : (
                    empty()
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                  {row.totalInteractions}
                </td>
                <td className="max-w-[160px] truncate px-4 py-3 text-muted-foreground">
                  {row.source ? (
                    <span title={row.source}>{row.source}</span>
                  ) : (
                    empty()
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {tagDialogOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={() => !dialogBusy && setTagDialogOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${tagFormId}-title`}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id={`${tagFormId}-title`}
              className="text-base font-semibold text-foreground"
            >
              Add tag
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The tag is added to {selectedIds.length} contact
              {selectedIds.length === 1 ? "" : "s"} (existing tags are kept).
            </p>
            <form className="mt-4 space-y-3" onSubmit={(e) => void submitTag(e)}>
              <TagPicker
                single
                value={bulkTagPick}
                onChange={setBulkTagPick}
                disabled={dialogBusy}
                placeholder="Search or create a tag…"
              />
              {dialogError ? (
                <p className="text-sm text-destructive">{dialogError}</p>
              ) : null}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" }),
                  )}
                  disabled={dialogBusy}
                  onClick={() => setTagDialogOpen(false)}
                >
                  Cancel
                </button>
                <Button type="submit" size="sm" disabled={dialogBusy}>
                  {dialogBusy ? "Applying…" : "Apply"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {leadDialogOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={() => !dialogBusy && setLeadDialogOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${leadFormId}-title`}
            className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id={`${leadFormId}-title`}
              className="text-base font-semibold text-foreground"
            >
              Set lead stage
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Updates lead stage for {selectedIds.length} contact
              {selectedIds.length === 1 ? "" : "s"}.
            </p>
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => void submitLeadStage(e)}
            >
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Stage
                </span>
                <select
                  id={`${leadFormId}-input`}
                  className={dialogFieldClass}
                  value={leadDraft}
                  onChange={(e) => setLeadDraft(e.target.value)}
                  disabled={dialogBusy || !leadStages?.length}
                  autoFocus
                >
                  {(leadStages ?? []).map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              {dialogError ? (
                <p className="text-sm text-destructive">{dialogError}</p>
              ) : null}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" }),
                  )}
                  disabled={dialogBusy}
                  onClick={() => setLeadDialogOpen(false)}
                >
                  Cancel
                </button>
                <Button type="submit" size="sm" disabled={dialogBusy}>
                  {dialogBusy ? "Saving…" : "Apply"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
