"use client";

import { Switch } from "@/components/ui/switch";

type ShowDemoDataToggleProps = {
  includeDemo: boolean;
  onIncludeDemoChange: (value: boolean) => void;
};

export function ShowDemoDataToggle({
  includeDemo,
  onIncludeDemoChange,
}: ShowDemoDataToggleProps) {
  return (
    <div className="flex shrink-0 items-center gap-2.5">
      <Switch
        id="actualizer-show-demo-data"
        checked={includeDemo}
        onCheckedChange={onIncludeDemoChange}
        aria-label="Show demo data in lists"
      />
      <label
        htmlFor="actualizer-show-demo-data"
        className="cursor-pointer select-none text-sm text-muted-foreground"
      >
        Show demo data
      </label>
    </div>
  );
}
