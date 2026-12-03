"use client";

import { useEffect, useRef } from "react";

export const DASHBOARD_FOCUS_SEARCH_EVENT = "dashboard-focus-search";

export function dispatchDashboardFocusSearch(): void {
  window.dispatchEvent(new CustomEvent(DASHBOARD_FOCUS_SEARCH_EVENT));
}

/** ⌘ on Apple platforms, Ctrl+ elsewhere (for cheat sheet labels). */
export function modKeyLabel(): string {
  if (typeof navigator === "undefined") return "⌘";
  return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent) ? "⌘" : "Ctrl+";
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return target.closest('[contenteditable="true"]') !== null;
}

/** Full-screen dashboard dialogs — disable leader-key shortcuts while open. */
function isInsideShortcutSuppressedOverlay(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.closest("[data-dashboard-modal]") !== null;
}

const LEADER_MS = 1500;

const G_PATHS: Record<string, string> = {
  c: "/dashboard/contacts",
  a: "/dashboard/customers",
  d: "/dashboard/deals",
  t: "/dashboard/tasks",
};

export type DashboardKeyboardShortcutHandlers = {
  onNavigate: (path: string) => void;
  onFocusSearch: () => void;
  onNewContact: () => void;
  onNewDeal: () => void;
  onOpenHelp?: () => void;
};

/**
 * Global dashboard shortcuts: Cmd/Ctrl+K and / → focus search; g/n leader keys;
 * ? → optional help callback. Ignores key events when focus is in an editable field.
 */
export function useDashboardKeyboardShortcuts(
  handlers: DashboardKeyboardShortcutHandlers,
): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    let leader: "g" | "n" | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const clearLeader = () => {
      leader = null;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const arm = (l: "g" | "n") => {
      clearLeader();
      leader = l;
      timer = setTimeout(clearLeader, LEADER_MS);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      const typing = isEditableTarget(e.target);
      const suppressed = isInsideShortcutSuppressedOverlay(e.target);
      const h = ref.current;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        clearLeader();
        h.onFocusSearch();
        return;
      }

      if (
        !typing &&
        !suppressed &&
        e.key === "?" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (h.onOpenHelp) {
          e.preventDefault();
          clearLeader();
          h.onOpenHelp();
        }
        return;
      }

      if (
        !typing &&
        !suppressed &&
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        e.preventDefault();
        clearLeader();
        h.onFocusSearch();
        return;
      }

      if (typing || suppressed) {
        clearLeader();
        return;
      }

      if (e.key === "Escape") {
        if (leader !== null) {
          e.preventDefault();
          clearLeader();
        }
        return;
      }

      if (leader === "g") {
        clearLeader();
        const k = e.key.toLowerCase();
        const path = G_PATHS[k];
        if (path) {
          e.preventDefault();
          h.onNavigate(path);
        }
        return;
      }

      if (leader === "n") {
        clearLeader();
        const k = e.key.toLowerCase();
        if (k === "c") {
          e.preventDefault();
          h.onNewContact();
        } else if (k === "d") {
          e.preventDefault();
          h.onNewDeal();
        }
        return;
      }

      const low = e.key.toLowerCase();
      if (low === "g" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        arm("g");
        return;
      }
      if (low === "n" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        arm("n");
        return;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearLeader();
    };
  }, []);
}
