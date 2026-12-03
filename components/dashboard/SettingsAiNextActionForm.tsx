"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const areaClass = cn(
  "w-full min-h-[120px] rounded-md border border-border/60 bg-background px-3 py-2 text-sm text-foreground",
  "outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
);

export function SettingsAiNextActionForm() {
  const workspaces = useQuery(api.workspaces.list, {});
  const workspaceId = workspaces?.[0]?._id;
  const workspace = useQuery(
    api.workspaces.getById,
    workspaceId ? { workspaceId } : "skip",
  );
  const setGuidance = useMutation(api.workspaces.setAiNextActionGuidance);

  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!workspace) return;
    setText(workspace.aiNextActionGuidance ?? "");
  }, [workspace?._id, workspace?.aiNextActionGuidance]);

  async function save() {
    if (!workspaceId) return;
    setSaving(true);
    setMsg(null);
    try {
      await setGuidance({
        workspaceId,
        aiNextActionGuidance: text.trim() === "" ? undefined : text,
      });
      setMsg("Saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  if (!workspaceId) {
    return <p className="text-sm text-muted-foreground">Loading workspace…</p>;
  }

  return (
    <div id="ai-next-action" className="space-y-4 scroll-mt-24">
      <div>
        <h2 className="text-sm font-semibold text-foreground">
          AI — next best action
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          On each contact, Claude suggests a single next step (SMS, email, call-back, wait,
          escalate). Describe your business here so homecare, real-estate, or other verticals
          get tailored recommendations. Requires{" "}
          <code className="rounded bg-muted px-1 text-xs">ANTHROPIC_API_KEY</code> on Convex;
          suggestions cache for one hour per contact.
        </p>
      </div>
      <label className="block space-y-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Guidance for the model
        </span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={areaClass}
          placeholder='Example: "We are a home health agency. Prioritize scheduling assessments; never promise Medicare coverage without a nurse review; keep SMS under 300 characters."'
          rows={5}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save guidance"}
        </Button>
        {msg ? (
          <span className="text-sm text-muted-foreground" role="status">
            {msg}
          </span>
        ) : null}
      </div>
    </div>
  );
}
