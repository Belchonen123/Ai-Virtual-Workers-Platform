"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Search } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  DASHBOARD_FOCUS_SEARCH_EVENT,
  modKeyLabel,
} from "@/lib/use-shortcut";

const DEBOUNCE_MS = 200;

const KIND_ORDER = ["contact", "customer", "callLog", "note", "deal"] as const;

const KIND_LABEL: Record<(typeof KIND_ORDER)[number], string> = {
  contact: "Contacts",
  customer: "Customers",
  callLog: "Calls",
  note: "Notes",
  deal: "Deals",
};

type SearchHit = {
  kind: (typeof KIND_ORDER)[number];
  id: string;
  label: string;
  sublabel: string;
  href: string;
};

function useDebouncedValue<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

function modKey(): string {
  return modKeyLabel();
}

export function GlobalSearch() {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<(HTMLAnchorElement | null)[]>([]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query, DEBOUNCE_MS);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const trimmed = debounced.trim();
  const results = useQuery(
    api.search.run,
    trimmed.length > 0 ? { q: debounced } : "skip",
  );

  const grouped = useMemo(() => {
    if (!results || results.length === 0) return [];
    const m = new Map<string, SearchHit[]>();
    for (const r of results as SearchHit[]) {
      if (!m.has(r.kind)) m.set(r.kind, []);
      m.get(r.kind)!.push(r);
    }
    return KIND_ORDER.map((k) => ({
      kind: k,
      label: KIND_LABEL[k],
      items: m.get(k) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [results]);

  const flat = useMemo(
    () => grouped.flatMap((g) => g.items),
    [grouped],
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [trimmed, results]);

  useEffect(() => {
    rowRefs.current = rowRefs.current.slice(0, flat.length);
  }, [flat.length]);

  useEffect(() => {
    const el = rowRefs.current[selectedIndex];
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, flat.length]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  const go = useCallback(
    (href: string) => {
      close();
      router.push(href);
    },
    [close, router],
  );

  useEffect(() => {
    const focusSearch = () => {
      setOpen(true);
      queueMicrotask(() => inputRef.current?.focus());
    };
    const onCustom = () => focusSearch();
    window.addEventListener(DASHBOARD_FOCUS_SEARCH_EVENT, onCustom);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(DASHBOARD_FOCUS_SEARCH_EVENT, onCustom);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const loading = open && trimmed.length > 0 && results === undefined;
  let flatIdx = -1;

  return (
    <>
      <div className="flex w-full max-w-xl flex-1">
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            queueMicrotask(() => inputRef.current?.focus());
          }}
          className={cn(
            "flex w-full items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-left text-sm",
            "text-muted-foreground shadow-xs transition-colors hover:bg-muted/35 hover:text-foreground",
            "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
          )}
        >
          <Search className="size-4 shrink-0 opacity-70" strokeWidth={1.75} />
          <span className="min-w-0 flex-1 truncate">Search workspace…</span>
          <kbd className="hidden shrink-0 rounded border border-border/70 bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
            {modKey()}K
          </kbd>
        </button>
      </div>

      {open ? (
        <div className="fixed inset-0 z-[100] flex flex-col items-center pt-[min(15vh,120px)] px-4">
          <button
            type="button"
            aria-label="Close search"
            className="absolute inset-0 bg-background/75 backdrop-blur-[2px]"
            onClick={close}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${listId}-search-title`}
            className="relative z-10 flex max-h-[min(75vh,640px)] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-xl"
          >
            <span id={`${listId}-search-title`} className="sr-only">
              Global search
            </span>
            <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
              <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSelectedIndex((i) =>
                      flat.length === 0 ? 0 : Math.min(i + 1, flat.length - 1),
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSelectedIndex((i) =>
                      flat.length === 0 ? 0 : Math.max(i - 1, 0),
                    );
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    const hit = flat[selectedIndex];
                    if (hit) go(hit.href);
                  }
                }}
                placeholder="Search contacts, accounts, calls, notes, deals…"
                className="min-w-0 flex-1 border-0 bg-transparent py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground"
                autoComplete="off"
                autoCorrect="off"
              />
              <kbd className="hidden shrink-0 text-[10px] text-muted-foreground sm:inline">
                Esc
              </kbd>
            </div>

            <div
              id={listId}
              role="listbox"
              aria-label="Search results"
              className="min-h-[140px] flex-1 overflow-y-auto p-2"
            >
              {!trimmed ? (
                <p className="px-2 py-8 text-center text-sm text-muted-foreground">
                  Type to search across your workspace.
                </p>
              ) : loading ? (
                <p className="px-2 py-8 text-center text-sm text-muted-foreground">
                  Searching…
                </p>
              ) : flat.length === 0 ? (
                <p className="px-2 py-8 text-center text-sm text-muted-foreground">
                  No results for &ldquo;{trimmed}&rdquo;.
                </p>
              ) : (
                grouped.map((group) => (
                  <div key={group.kind} className="mb-3 last:mb-0">
                    <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {group.label}
                    </p>
                    <ul className="space-y-0.5">
                      {group.items.map((hit) => {
                        flatIdx += 1;
                        const idx = flatIdx;
                        const active = idx === selectedIndex;
                        return (
                          <li key={`${hit.kind}-${hit.id}`} role="none">
                            <a
                              ref={(el) => {
                                rowRefs.current[idx] = el;
                              }}
                              role="option"
                              aria-selected={active}
                              href={hit.href}
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={(e) => {
                                e.preventDefault();
                                go(hit.href);
                              }}
                              className={cn(
                                "block cursor-pointer rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors",
                                active
                                  ? "border-border/50 bg-muted/50 text-foreground"
                                  : "hover:bg-muted/35",
                              )}
                            >
                              <span className="line-clamp-1 text-sm font-medium text-foreground">
                                {hit.label}
                              </span>
                              <span className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                                {hit.sublabel}
                              </span>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
