"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";

type Channel = "email" | "sms";

export type MessageTemplateDoc = Doc<"messageTemplates">;

export function UseTemplatePicker({
  channel,
  disabled,
  onApply,
  className,
}: {
  channel: Channel;
  disabled?: boolean;
  onApply: (template: MessageTemplateDoc) => void;
  className?: string;
}) {
  const templates = useQuery(api.templates.listForDefaultWorkspace, {
    channel,
  });
  const [val, setVal] = useState("");

  const options = useMemo(() => templates ?? [], [templates]);

  if (templates === undefined) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)}>
        Loading templates…
      </p>
    );
  }

  if (options.length === 0) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)}>
        No {channel} templates yet.{" "}
        <a href="/dashboard/templates" className="text-primary underline">
          Create one
        </a>
        .
      </p>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Use template</span>
        <select
          className={cn(
            "max-w-[220px] rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs text-foreground",
            "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
          )}
          disabled={disabled}
          value={val}
          onChange={(e) => {
            const id = e.target.value;
            setVal(id);
            const row = options.find((t) => t._id === id);
            if (row) {
              onApply(row);
            }
          }}
        >
          <option value="">Choose…</option>
          {options.map((t) => (
            <option key={t._id} value={t._id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
