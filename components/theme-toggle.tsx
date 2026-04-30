"use client";

import { Moon, Monitor, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

const modes = [
  { id: "light" as const, icon: Sun, label: "Light theme" },
  { id: "dark" as const, icon: Moon, label: "Dark theme" },
  { id: "system" as const, icon: Monitor, label: "Match system" },
];

export function ThemeToggle({
  className,
  layout = "horizontal",
}: {
  className?: string;
  layout?: "horizontal" | "vertical";
}) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div
        className={cn(
          "rounded-lg border border-border/50 bg-muted/40",
          layout === "vertical"
            ? "flex h-[104px] w-9 flex-col gap-1 p-1"
            : "h-9 w-[104px]",
          className,
        )}
        aria-hidden
      />
    );
  }

  return (
    <div
      role="group"
      aria-label="Color theme"
      className={cn(
        "flex rounded-lg border border-border/60 bg-muted/35 p-0.5 shadow-[inset_0_1px_0_0_oklch(1_0_0/6%)] dark:bg-muted/25 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/5%)]",
        layout === "vertical" ? "w-full flex-col gap-0.5" : "flex-row",
        className,
      )}
    >
      {modes.map(({ id, icon: Icon, label }) => {
        const active = theme === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setTheme(id)}
            className={cn(
              "flex items-center justify-center rounded-md transition-[color,background-color,box-shadow] duration-150",
              layout === "vertical"
                ? "w-full flex-none py-2.5"
                : "size-8 flex-none",
              active
                ? "bg-background text-foreground shadow-sm ring-1 ring-border/60 dark:ring-border/40"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
            )}
            aria-pressed={active}
            aria-label={label}
          >
            <Icon className="size-4" strokeWidth={1.75} />
          </button>
        );
      })}
    </div>
  );
}
