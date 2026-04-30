"use client";

import { useState } from "react";
import type { Id } from "@/convex/_generated/dataModel";

import { CreateWorkerDialog } from "@/components/dashboard/CreateWorkerDialog";
import { TestRunVoiceDialog } from "@/components/dashboard/TestRunVoiceDialog";
import { WorkersGrid } from "@/components/dashboard/WorkersGrid";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function WorkersPageShell() {
  const [createOpen, setCreateOpen] = useState(false);
  const [voiceRun, setVoiceRun] = useState<{
    id: Id<"workers">;
    name: string;
  } | null>(null);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground md:text-xl">
            Workers
          </h1>
          <p className="max-w-xl text-sm leading-snug text-muted-foreground">
            Monitor AI workers, today&apos;s task volume, and completion
            quality.
          </p>
        </div>
        <button
          type="button"
          className={cn(buttonVariants(), "shrink-0 self-stretch sm:self-auto")}
          onClick={() => setCreateOpen(true)}
        >
          Create New Worker
        </button>
      </div>
      <WorkersGrid
        onCreateFirstWorker={() => setCreateOpen(true)}
        onVoiceQuickRun={(id, name) => setVoiceRun({ id, name })}
      />
      <CreateWorkerDialog open={createOpen} onOpenChange={setCreateOpen} />
      {voiceRun ? (
        <TestRunVoiceDialog
          open
          onOpenChange={(open) => {
            if (!open) setVoiceRun(null);
          }}
          workerId={voiceRun.id}
          workerName={voiceRun.name}
        />
      ) : null}
    </div>
  );
}
