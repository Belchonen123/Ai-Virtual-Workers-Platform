"use client";

import { ThemeToggle } from "@/components/theme-toggle";

export function AppearanceThemeSection() {
  return (
    <section className="space-y-3 rounded-xl border border-border/60 bg-card p-5 shadow-xs">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Appearance</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Light, dark, or match your system. Your choice is saved in this browser.
        </p>
      </div>
      <ThemeToggle />
    </section>
  );
}
