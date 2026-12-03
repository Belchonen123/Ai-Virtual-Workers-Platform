"use client";

import { useEffect, useRef, useState } from "react";

import { LeadStageBadge, type LeadStageListEntry } from "@/components/dashboard/LeadStageBadge";
import { cn } from "@/lib/utils";

const menuClass =
  "absolute left-0 top-full z-50 mt-1 max-h-64 min-w-[11rem] overflow-auto rounded-lg border border-border/60 bg-card py-1 shadow-md";

type LeadStagePickerProps = {
  value: string | null | undefined;
  stages: LeadStageListEntry[] | undefined;
  onCommit: (nextKey: string | undefined) => void | Promise<void>;
  disabled?: boolean;
  align?: "left" | "right";
};

export function LeadStagePicker({
  value,
  stages,
  onCommit,
  disabled,
  align = "left",
}: LeadStagePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const list = stages ?? [];

  async function pick(key: string | undefined) {
    setOpen(false);
    await onCommit(key);
  }

  return (
    <div
      ref={rootRef}
      className={cn("relative inline-flex", align === "right" && "flex-row-reverse")}
    >
      <button
        type="button"
        disabled={disabled}
        className={cn(
          "inline-flex items-center gap-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
          disabled && "pointer-events-none opacity-50",
        )}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((o) => !o)}
      >
        <LeadStageBadge stageKey={value} stages={list} />
        <span className="text-[10px] text-muted-foreground" aria-hidden>
          ▾
        </span>
      </button>
      {open ? (
        <div
          className={cn(menuClass, align === "right" && "right-0 left-auto")}
          role="listbox"
        >
          <button
            type="button"
            role="option"
            aria-selected={!value}
            className="flex w-full items-center px-3 py-2 text-left text-[12px] text-muted-foreground hover:bg-muted/50"
            onClick={() => void pick(undefined)}
          >
            Clear stage
          </button>
          {list.map((s) => (
            <button
              key={s.key}
              type="button"
              role="option"
              aria-selected={value === s.key}
              className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/50"
              onClick={() => void pick(s.key)}
            >
              <LeadStageBadge stageKey={s.key} stages={list} className="text-[10px]" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
