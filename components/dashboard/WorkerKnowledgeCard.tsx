"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";

const field =
  "w-full rounded-md border border-border/70 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

function kb(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Rename the worker or rewrite what it does. */
function WorkerEditForm({ worker, onDone }: { worker: Doc<"workers">; onDone: () => void }) {
  const update = useMutation(api.workers.update);
  const [name, setName] = useState(worker.name);
  const [description, setDescription] = useState(worker.description);
  const [saving, setSaving] = useState(false);
  const isVoice = worker.type.toLowerCase() === "voice";

  async function save() {
    if (!name.trim() || !description.trim()) {
      toast.error("A worker needs a name and a description.");
      return;
    }
    setSaving(true);
    try {
      await update({ id: worker._id, name, description });
      toast.success("Worker updated", {
        description: isVoice && description.trim() !== worker.description ? "The phone agent will be rebuilt on the next call." : undefined,
      });
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Name</span>
        <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">What this worker does</span>
        <textarea
          className={`${field} min-h-32 leading-relaxed`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={8000}
        />
      </label>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * What the worker works from: notes you type and files you upload. A phone agent
 * answers from this; a browser worker gets it with its task.
 */
export function WorkerKnowledgeCard({ worker }: { worker: Doc<"workers"> }) {
  const data = useQuery(api.workerKnowledge.list, { workerId: worker._id });
  const saveNotes = useMutation(api.workerKnowledge.saveNotes);
  const generateUploadUrl = useMutation(api.workerKnowledge.generateUploadUrl);
  const addFile = useMutation(api.workerKnowledge.addFile);
  const removeFile = useMutation(api.workerKnowledge.removeFile);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const isVoice = worker.type.toLowerCase() === "voice";

  const notes = draft ?? data?.notes ?? "";
  const dirty = draft !== null && draft !== (data?.notes ?? "");

  async function onSaveNotes() {
    setSavingNotes(true);
    try {
      await saveNotes({ workerId: worker._id, notes });
      setDraft(null);
      toast.success("Notes saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save notes.");
    } finally {
      setSavingNotes(false);
    }
  }

  async function onFiles(list: FileList | null) {
    if (!list?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(list)) {
        if (file.size > 8 * 1024 * 1024) {
          toast.error(`${file.name} is over 8 MB.`);
          continue;
        }
        const url = await generateUploadUrl({});
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!res.ok) throw new Error(`Upload failed for ${file.name}.`);
        const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
        await addFile({
          workerId: worker._id,
          storageId,
          name: file.name,
          size: file.size,
          contentType: file.type || "application/octet-stream",
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <section className="space-y-4 rounded-lg border border-border/60 bg-card p-4" aria-labelledby="knowledge-h">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="knowledge-h" className="text-sm font-semibold text-foreground">
            What this worker knows
          </h2>
          <p className="mt-0.5 max-w-xl text-sm text-muted-foreground">
            {isVoice
              ? "Prices, hours, policies, scripts. The phone agent answers from this and says it will check when the answer is not here."
              : "Login steps, form values, reference tables. This is sent along with every browser task."}
          </p>
        </div>
        {!editing ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
            Edit worker
          </Button>
        ) : null}
      </div>

      {editing ? <WorkerEditForm worker={worker} onDone={() => setEditing(false)} /> : null}

      <div className="space-y-2">
        <label htmlFor="worker-notes" className="text-xs font-medium text-muted-foreground">
          Notes
        </label>
        <textarea
          id="worker-notes"
          className={`${field} min-h-28 leading-relaxed`}
          placeholder={"Example:\nOpen Monday to Friday, 9 to 5.\nBulk orders of 5 or more get 10% off.\nWe do not ship outside the US."}
          value={notes}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={40000}
        />
        {dirty ? (
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={savingNotes} onClick={() => void onSaveNotes()}>
              {savingNotes ? "Saving…" : "Save notes"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Discard
            </Button>
          </div>
        ) : null}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">Files</p>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.csv,.tsv,.json,.html,.xml,.yaml,.yml,application/pdf,text/*"
            className="sr-only"
            id="worker-files"
            onChange={(e) => void onFiles(e.target.files)}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="gap-2"
            disabled={uploading}
            onClick={() => fileInput.current?.click()}
          >
            {uploading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
            {uploading ? "Uploading…" : "Upload files"}
          </Button>
        </div>
        {data === undefined ? (
          <div className="h-10 animate-pulse rounded-md bg-muted/40" />
        ) : data.files.length === 0 ? (
          <p className="rounded-md border border-dashed border-border/70 px-3 py-4 text-center text-sm text-muted-foreground">
            No files yet. Upload a PDF, or a text, Markdown, CSV or JSON file, up to 8 MB each.
          </p>
        ) : (
          <ul className="divide-y divide-border/50 rounded-md border border-border/60">
            {data.files.map((f) => (
              <li key={f._id} className="flex items-center gap-3 px-3 py-2">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-foreground">{f.name}</p>
                  <p className={f.status === "failed" ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                    {f.status === "processing"
                      ? "Reading…"
                      : f.status === "failed"
                        ? (f.error ?? "Could not be read.")
                        : `${kb(f.size)} · ${f.chars.toLocaleString()} characters read`}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  className="rounded p-1 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  onClick={() => void removeFile({ fileId: f._id }).then(() => toast.success("File removed"))}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
