"use client";

import { useCallback, useState } from "react";

export const SHOW_DEMO_DATA_STORAGE_KEY = "actualizer:show-demo-data";

export function useShowDemoDataPreference() {
  const [includeDemo, setIncludeDemoState] = useState(() => {
    if (typeof window === "undefined") {
      return false;
    }
    try {
      return localStorage.getItem(SHOW_DEMO_DATA_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const setIncludeDemo = useCallback((value: boolean) => {
    setIncludeDemoState(value);
    try {
      localStorage.setItem(
        SHOW_DEMO_DATA_STORAGE_KEY,
        value ? "true" : "false",
      );
    } catch {
      /* ignore */
    }
  }, []);

  return { includeDemo, setIncludeDemo };
}
