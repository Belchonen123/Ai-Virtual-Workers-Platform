"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import type { MergeFieldOption } from "@/lib/templateInterpolation";

type MenuState = { from: number };

function filteredOptions(options: MergeFieldOption[], query: string) {
  const s = query.trim().toLowerCase();
  if (!s) {
    return options.slice(0, 40);
  }
  return options
    .filter(
      (o) =>
        o.path.toLowerCase().includes(s) || o.label.toLowerCase().includes(s),
    )
    .slice(0, 40);
}

type Common = {
  options: MergeFieldOption[];
  value: string;
  onChange: (next: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  required?: boolean;
  onFocus?: React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>;
};

/**
 * Text control with `{` — opens merge-field picker; pick inserts `{{path}}`.
 */
export function InterpolatableTextField({
  options,
  value,
  onChange,
  className,
  placeholder,
  disabled,
  id,
  "aria-label": ariaLabel,
  required,
  onFocus,
}: Common) {
  const inputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );

  const updateCoords = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setCoords({ top: r.bottom + 4 + window.scrollY, left: r.left + window.scrollX });
  }, []);

  const querySlice = useMemo(() => {
    if (!menu) return "";
    const el = inputRef.current;
    const caret = el?.selectionStart ?? value.length;
    return value.slice(menu.from, Math.min(caret, value.length));
  }, [menu, value]);

  const filterText = querySlice.startsWith("{")
    ? querySlice.slice(1)
    : querySlice;
  const list = useMemo(
    () => filteredOptions(options, filterText),
    [options, filterText],
  );

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (inputRef.current?.contains(t)) return;
      const panel = document.getElementById(panelId);
      if (panel?.contains(t)) return;
      setMenu(null);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menu, panelId]);

  useEffect(() => {
    if (!menu) return;
    if (value[menu.from] !== "{") {
      setMenu(null);
    }
  }, [menu, value]);

  const pick = (path: string) => {
    const el = inputRef.current;
    if (!menu || !el) return;
    const caret = el.selectionStart ?? value.length;
    const before = value.slice(0, menu.from);
    const after = value.slice(caret);
    const insert = `{{${path}}}`;
    const next = before + insert + after;
    onChange(next);
    setMenu(null);
    const pos = before.length + insert.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && menu) {
      e.preventDefault();
      setMenu(null);
      return;
    }
    if (e.key === "{" && !menu && !disabled) {
      const el = e.currentTarget;
      const pos = el.selectionStart ?? 0;
      queueMicrotask(() => {
        updateCoords();
        setMenu({ from: pos });
      });
    }
  };

  return (
    <div className="relative w-full">
      <input
        ref={inputRef}
        id={id}
        type="text"
        className={className}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onClick={updateCoords}
        onFocus={onFocus as React.FocusEventHandler<HTMLInputElement>}
        onKeyUp={() => {
          if (menu) updateCoords();
        }}
      />
      {menu && coords ? (
        <div
          id={panelId}
          className="fixed z-[100] max-h-56 w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-border/60 bg-card py-1 text-xs shadow-lg"
          style={{ top: coords.top, left: coords.left }}
        >
          <p className="border-b border-border/40 px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Merge fields
          </p>
          {list.length === 0 ? (
            <p className="px-2 py-2 text-muted-foreground">No matches</p>
          ) : (
            <ul>
              {list.map((o) => (
                <li key={o.path}>
                  <button
                    type="button"
                    className="w-full px-2 py-1.5 text-left hover:bg-muted/80"
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={() => pick(o.path)}
                  >
                    <span className="font-mono text-[11px] text-foreground">
                      {`{{${o.path}}}`}
                    </span>
                    <span className="ml-2 text-muted-foreground">{o.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

export const InterpolatableTextArea = forwardRef<
  HTMLTextAreaElement,
  Common & { rows?: number }
>(function InterpolatableTextAreaInner(
  {
    options,
    value,
    onChange,
    className,
    placeholder,
    disabled,
    id,
    rows,
    "aria-label": ariaLabel,
    required,
    onFocus,
  },
  ref,
) {
  const innerRef = useRef<HTMLTextAreaElement>(null);
  const panelId = useId();
  const setRefs = useCallback(
    (el: HTMLTextAreaElement | null) => {
      innerRef.current = el;
      if (typeof ref === "function") {
        ref(el);
      } else if (ref) {
        (ref as React.MutableRefObject<HTMLTextAreaElement | null>).current =
          el;
      }
    },
    [ref],
  );
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );

  const updateCoords = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setCoords({ top: r.bottom + 4 + window.scrollY, left: r.left + window.scrollX });
  }, []);

  const querySlice = useMemo(() => {
    if (!menu) return "";
    const el = innerRef.current;
    const caret = el?.selectionStart ?? value.length;
    return value.slice(menu.from, Math.min(caret, value.length));
  }, [menu, value]);

  const filterText = querySlice.startsWith("{")
    ? querySlice.slice(1)
    : querySlice;
  const list = useMemo(
    () => filteredOptions(options, filterText),
    [options, filterText],
  );

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (innerRef.current?.contains(t)) return;
      const panel = document.getElementById(panelId);
      if (panel?.contains(t)) return;
      setMenu(null);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menu, panelId]);

  useEffect(() => {
    if (!menu) return;
    if (value[menu.from] !== "{") {
      setMenu(null);
    }
  }, [menu, value]);

  const pick = (path: string) => {
    const el = innerRef.current;
    if (!menu || !el) return;
    const caret = el.selectionStart ?? value.length;
    const before = value.slice(0, menu.from);
    const after = value.slice(caret);
    const insert = `{{${path}}}`;
    const next = before + insert + after;
    onChange(next);
    setMenu(null);
    const pos = before.length + insert.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape" && menu) {
      e.preventDefault();
      setMenu(null);
      return;
    }
    if (e.key === "{" && !menu && !disabled) {
      const el = e.currentTarget;
      const pos = el.selectionStart ?? 0;
      queueMicrotask(() => {
        updateCoords();
        setMenu({ from: pos });
      });
    }
  };

  return (
    <div className="relative w-full">
      <textarea
        ref={setRefs}
        id={id}
        className={className}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onClick={updateCoords}
        onFocus={onFocus as React.FocusEventHandler<HTMLTextAreaElement>}
        onKeyUp={() => {
          if (menu) updateCoords();
        }}
      />
      {menu && coords ? (
        <div
          id={panelId}
          className="fixed z-[100] max-h-56 w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-border/60 bg-card py-1 text-xs shadow-lg"
          style={{ top: coords.top, left: coords.left }}
        >
          <p className="border-b border-border/40 px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Merge fields
          </p>
          {list.length === 0 ? (
            <p className="px-2 py-2 text-muted-foreground">No matches</p>
          ) : (
            <ul>
              {list.map((o) => (
                <li key={o.path}>
                  <button
                    type="button"
                    className="w-full px-2 py-1.5 text-left hover:bg-muted/80"
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={() => pick(o.path)}
                  >
                    <span className="font-mono text-[11px] text-foreground">
                      {`{{${o.path}}}`}
                    </span>
                    <span className="ml-2 text-muted-foreground">{o.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
});
