"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { X } from "lucide-react";

import { api } from "@/convex/_generated/api";
import {
  dedupeContactTagsByKey,
  normalizeContactTagKey,
} from "@/lib/contactTagKeys";
import { cn } from "@/lib/utils";

export type TagPickerProps = {
  value: string[];
  onChange: (next: string[]) => void;
  /** When true, only one tag is kept (e.g. bulk add to contacts). */
  single?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  /** Show contact counts from registry in suggestions */
  showCounts?: boolean;
};

export function TagPicker({
  value,
  onChange,
  single = false,
  disabled = false,
  placeholder = "Add tag…",
  className,
  showCounts = true,
}: TagPickerProps) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const registry = useQuery(api.tags.listForDefaultWorkspace);
  const styleMap = useQuery(api.tags.tagStyleMap);

  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const suggestions = useMemo(() => {
    const q = draft.trim().toLowerCase();
    const rows = registry ?? [];
    const filtered = q
      ? rows.filter(
          (r) =>
            r.label.toLowerCase().includes(q) ||
            r.key.includes(q),
        )
      : rows;
    return filtered.slice(0, 12);
  }, [registry, draft]);

  const options = useMemo(() => {
    const qk = normalizeContactTagKey(draft);
    const opts = suggestions.map((r) => ({
      key: r.key,
      label: r.label,
      count: r.contactCount,
      isNew: false,
    }));
    if (
      draft.trim() &&
      !opts.some((o) => o.key === qk) &&
      !value.some((v) => normalizeContactTagKey(v) === qk)
    ) {
      opts.push({
        key: qk,
        label: draft.trim(),
        count: 0,
        isNew: true,
      });
    }
    return opts;
  }, [suggestions, draft, value]);

  useEffect(() => {
    setActiveIdx(0);
  }, [draft, open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const chipStyle = useCallback(
    (tag: string) => {
      const key = normalizeContactTagKey(tag);
      const meta = styleMap?.[key];
      const color = meta?.color ?? "#64748b";
      return {
        borderColor: `${color}55`,
        backgroundColor: `${color}18`,
        color: "var(--foreground)",
      } as React.CSSProperties;
    },
    [styleMap],
  );

  const addTag = useCallback(
    (raw: string) => {
      const t = raw.trim();
      if (!t) return;
      const next = single
        ? [t]
        : dedupeContactTagsByKey([...value, t]);
      onChange(next);
      setDraft("");
      setOpen(false);
      inputRef.current?.focus();
    },
    [value, onChange, single],
  );

  const removeAt = useCallback(
    (i: number) => {
      const next = value.filter((_, j) => j !== i);
      onChange(next);
    },
    [value, onChange],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && draft === "" && value.length > 0) {
      removeAt(value.length - 1);
      e.preventDefault();
      return;
    }
    if (!open && (e.key === "ArrowDown" || e.key === "Enter") && draft.trim()) {
      setOpen(true);
    }
    if (!open) {
      if (e.key === "Enter" && draft.trim()) {
        e.preventDefault();
        addTag(draft.trim());
      }
      return;
    }
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const opt = options[activeIdx];
      if (opt) addTag(opt.label);
      else if (draft.trim()) addTag(draft.trim());
    }
  };

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <div
        className={cn(
          "flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1.5 shadow-xs",
          disabled && "pointer-events-none opacity-60",
        )}
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((tag, i) => (
          <span
            key={`${normalizeContactTagKey(tag)}-${i}`}
            className="inline-flex max-w-[200px] items-center gap-1 rounded-md border px-2 py-0.5 text-[12px] font-medium"
            style={chipStyle(tag)}
          >
            <span className="truncate">{tag}</span>
            {!disabled ? (
              <button
                type="button"
                className="rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                aria-label={`Remove ${tag}`}
                onClick={(e) => {
                  e.stopPropagation();
                  removeAt(i);
                }}
              >
                <X className="size-3" strokeWidth={2} />
              </button>
            ) : null}
          </span>
        ))}
        <input
          ref={inputRef}
          id={listId}
          type="text"
          disabled={disabled}
          className="min-w-[6rem] flex-1 border-0 bg-transparent py-0.5 text-[13px] text-foreground outline-none focus:ring-0"
          placeholder={value.length === 0 ? placeholder : ""}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${listId}-listbox`}
          aria-autocomplete="list"
        />
      </div>
      {open && !disabled && (options.length > 0 || draft.trim()) ? (
        <ul
          id={`${listId}-listbox`}
          role="listbox"
          className="absolute z-50 mt-1 max-h-48 w-full overflow-auto rounded-md border border-border/80 bg-popover py-1 text-[13px] shadow-md"
        >
          {options.map((opt, idx) => (
            <li
              key={opt.key + "-" + opt.label + (opt.isNew ? "-new" : "")}
              role="option"
              aria-selected={idx === activeIdx}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5",
                idx === activeIdx ? "bg-muted/70" : "hover:bg-muted/50",
              )}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => addTag(opt.label)}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      styleMap?.[opt.key]?.color ?? "#64748b",
                  }}
                />
                <span className="truncate font-medium">
                  {opt.isNew ? <>Create “{opt.label}”</> : opt.label}
                </span>
              </span>
              {showCounts && !opt.isNew && opt.count > 0 ? (
                <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                  {opt.count}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
