"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  CalendarClock,
  Clock,
  GitBranch,
  Globe,
  Inbox,
  Kanban,
  Mail,
  MessageSquare,
  MinusCircle,
  Pencil,
  Phone,
  Plus,
  SlidersHorizontal,
  Split,
  Tag,
  Trash2,
  TrendingUp,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  defaultConfigForKind,
  getStepKindDescriptor,
  LINEAR_WORKFLOW_STEP_KINDS,
  type StepFieldDescriptor,
} from "@/lib/workflowStepDescriptors";
import {
  appendToBranch,
  cloneTreeWithNewIds,
  findNodeByStepId,
  idOf,
  insertAfter,
  newWorkflowStepId,
  persistedStepsToTree,
  removeNode,
  replaceNodeKind,
  treeToPersistedSteps,
  updateStepDraft,
  type BuilderTreeNode,
} from "@/lib/workflowTree";
import { getHomecareTemplateBySlug } from "@/lib/homecareWorkflowTemplates";
import {
  buildWorkflowTrigger,
  mergeSequenceTriggerFlags,
  parseWorkflowTrigger,
  TRIGGER_FILTER_LABELS,
  WORKFLOW_TRIGGER_OPTIONS,
  type TriggerFilterKey,
} from "@/lib/workflowTriggerCatalog";
import type { MergeFieldOption } from "@/lib/templateInterpolation";
import { mergeFieldCatalog, listTopLevelKeysFromJsonObject } from "@/lib/merge-fields";
import {
  InterpolatableTextArea,
  InterpolatableTextField,
} from "@/components/dashboard/InterpolatableTextField";
import {
  SEQUENCE_STEP_KINDS,
  validateSequenceTrunk,
} from "@/lib/sequenceWorkflow";

const fieldClass =
  "flex min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

const STEP_ICONS: Record<string, typeof MessageSquare> = {
  send_sms: MessageSquare,
  send_email: Mail,
  add_tag: Tag,
  remove_tag: MinusCircle,
  set_lead_stage: TrendingUp,
  set_custom_field: SlidersHorizontal,
  create_follow_up: CalendarClock,
  move_deal_stage: Kanban,
  start_voice_call: Phone,
  start_browser_run: Globe,
  http_webhook: Webhook,
  wait: Clock,
  assign_conversation: Inbox,
  if_condition: Split,
};

function mkStepNode(kind: string): BuilderTreeNode {
  return {
    type: "step",
    step: {
      id: newWorkflowStepId(),
      kind,
      config: defaultConfigForKind(kind),
    },
  };
}

function mkIfNode(): BuilderTreeNode {
  return {
    type: "if",
    step: {
      id: newWorkflowStepId(),
      kind: "if_condition",
      config: defaultConfigForKind("if_condition"),
    },
    trueBranch: [],
    falseBranch: [],
  };
}

function compact(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function validateStepConfig(kind: string, config: Record<string, unknown>): string | null {
  if (kind === "send_email") {
    if (!compact(config.to)) return "Send email needs a To address.";
    if (!compact(config.subject)) return "Send email needs a subject.";
    if (!compact(config.body)) return "Send email needs a body.";
  }
  if (kind === "send_sms") {
    if (!compact(config.to)) return "Send SMS needs a To number.";
    if (!compact(config.body)) return "Send SMS needs a body.";
  }
  if (kind === "wait") {
    const duration =
      typeof config.durationMs === "number"
        ? config.durationMs
        : compact(config.durationMs)
          ? Number(compact(config.durationMs))
          : undefined;
    const businessHoursAfter =
      typeof config.businessHoursAfter === "number"
        ? config.businessHoursAfter
        : compact(config.businessHoursAfter)
          ? Number(compact(config.businessHoursAfter))
          : undefined;
    if (
      !compact(config.until) &&
      !(duration != null && Number.isFinite(duration) && duration > 0) &&
      !(
        businessHoursAfter != null &&
        Number.isFinite(businessHoursAfter) &&
        businessHoursAfter > 0
      )
    ) {
      return "Wait needs a positive duration, business-hours duration, or ISO until time.";
    }
  }
  if (kind === "if_condition") {
    if (!compact(config.field)) return "If / else needs a field path.";
    if (!compact(config.op)) return "If / else needs an operator.";
    if (compact(config.op) !== "exists" && !compact(config.value)) {
      return "If / else needs a value unless the operator is exists.";
    }
  }
  if (kind === "add_tag" || kind === "remove_tag") {
    if (!compact(config.tag)) return `${getStepKindDescriptor(kind)?.title ?? kind} needs a tag.`;
  }
  if (kind === "set_lead_stage" || kind === "move_deal_stage") {
    if (!compact(config.stage)) return `${getStepKindDescriptor(kind)?.title ?? kind} needs a stage.`;
  }
  if (kind === "set_custom_field") {
    if (!compact(config.key)) return "Set custom field needs a field key.";
    if (!compact(config.value)) return "Set custom field needs a value.";
  }
  if (kind === "create_follow_up") {
    if (!compact(config.title)) return "Create follow-up needs a title.";
  }
  if (kind === "start_voice_call" || kind === "start_browser_run") {
    if (!compact(config.workerId)) return `${getStepKindDescriptor(kind)?.title ?? kind} needs a worker ID.`;
  }
  if (kind === "start_browser_run" && !compact(config.naturalLanguageTask)) {
    return "Start browser run needs a task description.";
  }
  if (kind === "http_webhook") {
    const url = compact(config.url);
    if (!/^https?:\/\//i.test(url)) return "HTTP webhook needs a valid URL.";
  }
  return null;
}

function validateTreeForSave(nodes: BuilderTreeNode[]): string | null {
  if (nodes.length === 0) {
    return "Add at least one step before saving.";
  }
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const err = validateStepConfig(node.step.kind, node.step.config);
    if (err) return err;
    if (node.type === "if") {
      if (i < nodes.length - 1) {
        return "An if / else block must be the last step in its chain. Put follow-up steps inside a branch.";
      }
      if (!node.trueBranch.length && !node.falseBranch.length) {
        return "If / else needs at least one branch step.";
      }
      const tErr = node.trueBranch.length ? validateTreeForSave(node.trueBranch) : null;
      if (tErr) return tErr;
      const fErr = node.falseBranch.length ? validateTreeForSave(node.falseBranch) : null;
      if (fErr) return fErr;
    }
  }
  return null;
}

function StepConfigFields({
  kind,
  config,
  onChange,
  mergeFieldOptions,
}: {
  kind: string;
  config: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  mergeFieldOptions: MergeFieldOption[];
}) {
  const desc = getStepKindDescriptor(kind);
  if (!desc) {
    return (
      <p className="text-sm text-muted-foreground">
        No descriptor for <code className="rounded bg-muted px-1">{kind}</code>.
      </p>
    );
  }

  function setKey(k: string, v: unknown) {
    onChange({ ...config, [k]: v });
  }

  function renderField(f: StepFieldDescriptor) {
    const val = config[f.key];
    if (f.type === "textarea") {
      return (
        <InterpolatableTextArea
          options={mergeFieldOptions}
          id={f.key}
          className={cn(fieldClass, "min-h-[88px] resize-y")}
          placeholder={f.placeholder}
          value={typeof val === "string" ? val : val == null ? "" : String(val)}
          onChange={(next) => setKey(f.key, next)}
        />
      );
    }
    if (f.type === "number") {
      const n = typeof val === "number" ? val : typeof val === "string" ? Number(val) : "";
      return (
        <input
          id={f.key}
          type="number"
          className={fieldClass}
          placeholder={f.placeholder}
          value={Number.isFinite(n as number) ? (n as number) : ""}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") {
              setKey(f.key, undefined);
              return;
            }
            const num = Number(raw);
            setKey(f.key, Number.isFinite(num) ? num : undefined);
          }}
        />
      );
    }
    if (f.type === "json") {
      return (
        <textarea
          id={f.key}
          className={cn(fieldClass, "min-h-[72px] font-mono text-xs")}
          placeholder={f.placeholder}
          value={
            typeof val === "string"
              ? val
              : val == null
                ? ""
                : JSON.stringify(val, null, 2)
          }
          onChange={(e) => setKey(f.key, e.target.value)}
        />
      );
    }
    if (f.type === "select" && f.options?.length) {
      return (
        <select
          id={f.key}
          className={fieldClass}
          value={typeof val === "string" ? val : String(f.options[0]?.value ?? "")}
          onChange={(e) => setKey(f.key, e.target.value)}
        >
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
    return (
      <InterpolatableTextField
        options={mergeFieldOptions}
        id={f.key}
        className={fieldClass}
        placeholder={f.placeholder}
        value={typeof val === "string" ? val : val == null ? "" : String(val)}
        onChange={(next) => setKey(f.key, next)}
      />
    );
  }

  const opVal = String(config.op ?? "");
  const hideValue = opVal === "exists";

  return (
    <div className="space-y-4">
      {desc.description ? (
        <p className="text-xs leading-relaxed text-muted-foreground">{desc.description}</p>
      ) : null}
      {desc.fields
        .filter((f) => !(kind === "if_condition" && f.key === "value" && hideValue))
        .map((f) => (
          <div key={f.key} className="space-y-1.5">
            <label
              htmlFor={f.key}
              className="text-xs font-medium text-foreground"
            >
              {f.label}
            </label>
            {renderField(f)}
            {f.help ? (
              <p className="text-[11px] text-muted-foreground">{f.help}</p>
            ) : null}
          </div>
        ))}
    </div>
  );
}

type BuilderMode = "new" | { workflowId: Id<"workflows"> };

export function WorkflowLinearBuilderPage({
  mode,
  templateSlug = null,
  variant = "workflow",
}: {
  mode: BuilderMode;
  /** When `mode` is `"new"`, load this template once (from gallery). */
  templateSlug?: string | null;
  /** P8.3 — drip builder: contact.tagged only, wait + send steps, optional cancel on reply. */
  variant?: "workflow" | "sequence";
}) {
  const router = useRouter();
  const workflowId = typeof mode === "object" ? mode.workflowId : null;
  const existing = useQuery(
    api.workflows.get,
    workflowId ? { workflowId } : "skip",
  );
  const contactFieldDefs = useQuery(api.customFieldDefs.list, { entity: "contact" });
  const workspaceCustomSnapshot = useQuery(api.customValues.getForDefaultWorkspace);

  const mergeFieldOptions = useMemo(
    () =>
      mergeFieldCatalog({
        contactCustomFieldKeys: (contactFieldDefs ?? []).map((d) => d.key),
        workspaceCustomValueKeys: listTopLevelKeysFromJsonObject(
          workspaceCustomSnapshot?.customValues,
        ),
      }),
    [contactFieldDefs, workspaceCustomSnapshot],
  );

  const createWf = useMutation(api.workflows.create);
  const updateWf = useMutation(api.workflows.update);
  const draftWorkflowFromDescription = useAction(
    api.workflowDraftAction.draftWorkflowFromDescription,
  );

  const [name, setName] = useState("Untitled workflow");
  const [description, setDescription] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [triggerKind, setTriggerKind] = useState(
    WORKFLOW_TRIGGER_OPTIONS[0]?.value ?? "contact.created",
  );
  const [triggerFilters, setTriggerFilters] = useState<
    Record<TriggerFilterKey, string>
  >({
    tagsContains: "",
    tagAdded: "",
    dispositionEquals: "",
    sourceEquals: "",
  });
  const [trunk, setTrunk] = useState<BuilderTreeNode[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancelOnReply, setCancelOnReply] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftDialogOpen, setDraftDialogOpen] = useState(false);
  const [draftDescription, setDraftDescription] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [hydratedId, setHydratedId] = useState<string | null>(null);
  const templateHydratedSlugRef = useRef<string | null>(null);
  const sequenceInitializedRef = useRef(false);

  useEffect(() => {
    setHydratedId(null);
  }, [workflowId]);

  useEffect(() => {
    sequenceInitializedRef.current = false;
  }, [workflowId]);

  useEffect(() => {
    if (variant !== "sequence" || workflowId) {
      return;
    }
    if (sequenceInitializedRef.current) {
      return;
    }
    sequenceInitializedRef.current = true;
    setTriggerKind("contact.tagged");
    setCancelOnReply(true);
    setName("Untitled sequence");
    const first = mkStepNode("send_email");
    setTrunk([first]);
    setSelectedId(idOf(first));
  }, [variant, workflowId]);

  useEffect(() => {
    if (variant === "sequence") {
      return;
    }
    if (workflowId) {
      return;
    }
    const raw = templateSlug?.trim();
    if (!raw) {
      return;
    }
    if (templateHydratedSlugRef.current === raw) {
      return;
    }
    const tpl = getHomecareTemplateBySlug(raw);
    if (!tpl) {
      return;
    }
    templateHydratedSlugRef.current = raw;
    setName(tpl.suggestedWorkflowName);
    setDescription(tpl.suggestedWorkflowDescription);
    setEnabled(false);
    setTriggerKind(tpl.triggerKind);
    setTriggerFilters({ ...tpl.triggerFilters });
    const tree = cloneTreeWithNewIds(tpl.trunk);
    setTrunk(tree);
    const first = tree[0];
    setSelectedId(first ? idOf(first) : null);
  }, [workflowId, templateSlug]);

  useEffect(() => {
    if (!workflowId || existing === undefined) {
      return;
    }
    if (existing === null) {
      return;
    }
    if (hydratedId === existing._id) {
      return;
    }
    const trig = parseWorkflowTrigger(
      existing.trigger as Record<string, unknown>,
    );
    setName(existing.name);
    setDescription(existing.description ?? "");
    setEnabled(existing.enabled);
    setTriggerKind(trig.kind);
    setTriggerFilters(trig.filters);
    setCancelOnReply(trig.cancelOnReply);
    const tree = persistedStepsToTree(existing.steps as unknown[]);
    setTrunk(tree);
    const first = tree[0];
    setSelectedId(first ? idOf(first) : null);
    setHydratedId(existing._id);
  }, [workflowId, existing, hydratedId]);

  const selectedNode = useMemo(
    () => (selectedId ? findNodeByStepId(trunk, selectedId) : null),
    [trunk, selectedId],
  );

  const selectedDraft = selectedNode?.step ?? null;

  const triggerMeta = useMemo(
    () => WORKFLOW_TRIGGER_OPTIONS.find((o) => o.value === triggerKind),
    [triggerKind],
  );

  const stepKindChoices = useMemo(
    () =>
      variant === "sequence"
        ? [...SEQUENCE_STEP_KINDS]
        : LINEAR_WORKFLOW_STEP_KINDS,
    [variant],
  );

  const defaultNewStepKind = useMemo(
    () =>
      variant === "sequence"
        ? "send_email"
        : LINEAR_WORKFLOW_STEP_KINDS.find((k) => k !== "if_condition") ??
          "wait",
    [variant],
  );

  const sequenceBackHref =
    variant === "sequence" ? "/dashboard/sequences" : "/dashboard/workflows";

  const updateSelectedConfig = useCallback(
    (next: Record<string, unknown>) => {
      if (!selectedId) {
        return;
      }
      setTrunk((prev) =>
        updateStepDraft(prev, selectedId, (s) => ({ ...s, config: next })),
      );
    },
    [selectedId],
  );

  async function applyDraftFromDescription() {
    const text = draftDescription.trim();
    if (!text) {
      toast.error("Describe the workflow first.");
      return;
    }
    setDraftBusy(true);
    try {
      const res = await draftWorkflowFromDescription({ description: text });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const trig = parseWorkflowTrigger(res.trigger as Record<string, unknown>);
      setName(res.name);
      setDescription(res.description ?? "");
      setEnabled(res.enabled);
      setTriggerKind(trig.kind);
      setTriggerFilters(trig.filters);
      const tree = persistedStepsToTree(res.steps as unknown[]);
      setTrunk(tree);
      const first = tree[0];
      setSelectedId(first ? idOf(first) : null);
      setDraftDialogOpen(false);
      toast.success("Draft loaded — review and edit before saving.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Draft failed");
    } finally {
      setDraftBusy(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      if (!name.trim()) {
        toast.error("Name is required.");
        setSaving(false);
        return;
      }
      const treeErr = validateTreeForSave(trunk);
      if (treeErr) {
        toast.error(treeErr);
        setSaving(false);
        return;
      }
      let trigger: Record<string, unknown> = buildWorkflowTrigger(
        triggerKind,
        triggerFilters,
      );
      if (variant === "sequence") {
        if (!triggerFilters.tagAdded?.trim()) {
          toast.error("Enrollment tag is required.");
          setSaving(false);
          return;
        }
        const err = validateSequenceTrunk(trunk);
        if (err) {
          toast.error(err);
          setSaving(false);
          return;
        }
        trigger = mergeSequenceTriggerFlags(
          buildWorkflowTrigger("contact.tagged", triggerFilters),
          { sequence: true, cancelOnReply },
        );
      } else if (workflowId && existing) {
        const raw = existing.trigger as Record<string, unknown>;
        if (raw.sequence === true) {
          trigger.sequence = true;
        }
        if (raw.cancel_on_reply === true) {
          trigger.cancel_on_reply = true;
        }
      }
      const steps = treeToPersistedSteps(trunk);
      if (workflowId && existing) {
        await updateWf({
          workflowId,
          name,
          description: description.trim() || undefined,
          enabled,
          trigger,
          steps,
        });
        toast.success("Workflow saved");
      } else {
        const id = await createWf({
          name,
          description: description.trim() || undefined,
          enabled,
          trigger,
          steps,
        });
        toast.success("Workflow created");
        router.replace(
          variant === "sequence"
            ? `/dashboard/sequences/${id}`
            : `/dashboard/workflows/${id}`,
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  const addAfterId = useCallback((afterId: string | null, node: BuilderTreeNode) => {
    setTrunk((prev) => insertAfter(prev, afterId, node));
    setSelectedId(idOf(node));
  }, []);

  const remove = useCallback((stepId: string) => {
    setTrunk((prev) => removeNode(prev, stepId));
    setSelectedId((cur) => (cur === stepId ? null : cur));
  }, []);

  const changeKind = useCallback((stepId: string, newKind: string) => {
    setTrunk((prev) =>
      replaceNodeKind(prev, stepId, newKind, defaultConfigForKind),
    );
  }, []);

  function renderStepCard(node: BuilderTreeNode, depth: number) {
    const draft = node.step;
    const Icon = STEP_ICONS[draft.kind] ?? GitBranch;
    const title = getStepKindDescriptor(draft.kind)?.title ?? draft.kind;
    const sel = draft.id === selectedId;
    const lockedIf = node.type === "if";

  return (
    <div
      className={cn(
          "flex flex-col items-stretch gap-3 rounded-xl border bg-card p-3 shadow-xs transition-colors sm:flex-row sm:items-center",
          sel ? "border-primary/50 ring-2 ring-primary/20" : "border-border/60",
        )}
        style={{ marginLeft: depth * 8 }}
      >
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          onClick={() => setSelectedId(draft.id)}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted/60">
            <Icon className="h-4 w-4 text-foreground" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block font-medium text-foreground">{title}</span>
            <span className="block font-mono text-[11px] text-muted-foreground">
              {draft.kind}
              {node.type === "if" ? " · branches" : ""}
            </span>
          </span>
        </button>
        <div className="flex w-full shrink-0 flex-wrap items-center gap-1 sm:w-auto">
          <select
            className={cn(fieldClass, "h-10 min-w-0 flex-1 py-1 text-xs sm:h-9 sm:w-[11rem] sm:flex-none")}
            aria-label="Step type"
            value={draft.kind}
            disabled={lockedIf}
            onChange={(e) => {
              const k = e.target.value;
              if (k === "if_condition" && node.type === "step") {
                setTrunk((prev) =>
                  replaceNodeKind(prev, draft.id, k, defaultConfigForKind),
                );
              } else if (!lockedIf) {
                changeKind(draft.id, k);
              }
            }}
          >
            {stepKindChoices.map((k) => (
              <option key={k} value={k}>
                {getStepKindDescriptor(k)?.title ?? k}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 sm:size-8"
            aria-label="Select step"
            onClick={() => setSelectedId(draft.id)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 text-destructive hover:text-destructive sm:size-8"
            aria-label="Delete step"
            onClick={() => remove(draft.id)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  function renderTreeNodes(nodes: BuilderTreeNode[], depth: number, listKey: string) {
    return nodes.map((node) => (
      <Fragment key={`${listKey}-${idOf(node)}`}>
        <li className="list-none space-y-2">
          {renderStepCard(node, depth)}
          {node.type === "if" ? (
            <div className="space-y-4 pt-1" style={{ marginLeft: depth * 8 }}>
              <div
                className="rounded-lg border-l-2 border-emerald-500/50 bg-emerald-500/[0.06] pl-3"
                style={{ marginLeft: 12 }}
              >
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                  If true
                </p>
                <ul className="space-y-2">
                  {node.trueBranch.length === 0 ? (
                    <li className="text-xs text-muted-foreground italic">No steps</li>
                  ) : (
                    renderTreeNodes(node.trueBranch, depth + 2, `${listKey}-t`)
                  )}
                </ul>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mb-2 mt-2 gap-1 text-xs"
                  onClick={() => {
                    const n = mkStepNode(defaultNewStepKind);
                    setTrunk((p) => appendToBranch(p, node.step.id, "true", n));
                    setSelectedId(idOf(n));
                  }}
                >
                  <Plus className="h-3 w-3" />
                  Add to true branch
                </Button>
              </div>
              <div
                className="rounded-lg border-l-2 border-amber-500/50 bg-amber-500/[0.06] pl-3"
                style={{ marginLeft: 12 }}
              >
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                  If false
                </p>
                <ul className="space-y-2">
                  {node.falseBranch.length === 0 ? (
                    <li className="text-xs text-muted-foreground italic">No steps</li>
                  ) : (
                    renderTreeNodes(node.falseBranch, depth + 2, `${listKey}-f`)
                  )}
                </ul>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mb-2 mt-2 gap-1 text-xs"
                  onClick={() => {
                    const n = mkStepNode(defaultNewStepKind);
                    setTrunk((p) => appendToBranch(p, node.step.id, "false", n));
                    setSelectedId(idOf(n));
                  }}
                >
                  <Plus className="h-3 w-3" />
                  Add to false branch
                </Button>
              </div>
            </div>
          ) : null}
          <div
            className="flex flex-wrap justify-center gap-2 py-0.5"
            style={{ marginLeft: depth * 8 }}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1 text-xs"
              onClick={() => {
                addAfterId(idOf(node), mkStepNode(defaultNewStepKind));
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Add step
            </Button>
            {variant !== "sequence" ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="gap-1 text-xs"
                onClick={() => addAfterId(idOf(node), mkIfNode())}
              >
                <Split className="h-3.5 w-3.5" />
                Add if / else
              </Button>
            ) : null}
          </div>
        </li>
      </Fragment>
    ));
  }

  if (workflowId && existing === null) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-dashed border-border/80 p-10 text-center">
        <p className="font-medium text-foreground">Workflow not found</p>
        <Link
          href={sequenceBackHref}
          className="mt-4 inline-block text-primary hover:underline"
        >
          Back
        </Link>
      </div>
    );
  }

  if (workflowId && existing === undefined) {
    return (
      <div className="h-96 animate-pulse rounded-xl bg-muted/30" aria-busy />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-5 sm:space-y-6">
      <header className="flex flex-col items-stretch gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {variant === "sequence"
              ? workflowId
                ? "Edit sequence"
                : "New sequence"
              : workflowId
                ? "Edit workflow"
                : "New workflow"}
          </p>
          <h1 className="mt-1 flex min-w-0 items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">
            <GitBranch className="h-6 w-6 shrink-0 text-muted-foreground sm:h-7 sm:w-7" aria-hidden />
            <span className="min-w-0 truncate">
              {variant === "sequence" ? "Sequence builder" : "Workflow builder"}
            </span>
          </h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            {variant === "sequence"
              ? "Tag a contact to enroll them. Steps are waits and outbound messages only. Uses the same runner as full workflows."
              : "Tree of steps with if / else branches. Each branch is a linear chain (no merge)."}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {variant !== "sequence" ? (
            <Link
              href="/dashboard/workflows/templates"
              className={buttonVariants({ variant: "outline", className: "w-full sm:w-auto" })}
            >
              Templates
            </Link>
          ) : null}
          <Link href={sequenceBackHref} className={buttonVariants({ variant: "outline", className: "w-full sm:w-auto" })}>
            Cancel
          </Link>
          <Button
            type="button"
            disabled={saving}
            className={cn("w-full sm:w-auto", variant !== "sequence" && "col-span-2")}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </header>

      <div className="grid max-w-full gap-4 sm:gap-5 max-lg:grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-xl border border-border/60 bg-card p-3 shadow-xs sm:p-4">
            <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
              <h2 className="text-sm font-semibold text-foreground">Workflow details</h2>
              {variant !== "sequence" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-9 w-full shrink-0 gap-1 sm:w-auto"
                  onClick={() => setDraftDialogOpen(true)}
                >
                  ✨ Draft from description
                </Button>
              ) : null}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium" htmlFor="wf-name">
                  Name
                </label>
                <input
                  id="wf-name"
                  className={fieldClass}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium" htmlFor="wf-desc">
                  Description (optional)
                </label>
                <input
                  id="wf-desc"
                  className={fieldClass}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <Switch
                  checked={enabled}
                  onCheckedChange={setEnabled}
                  id="wf-enabled"
                />
                <label htmlFor="wf-enabled" className="text-sm text-foreground">
                  Enabled (eligible for dispatch)
                </label>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border/60 bg-card p-3 shadow-xs sm:p-4">
            <h2 className="text-sm font-semibold text-foreground">Trigger</h2>
            {variant === "sequence" ? (
              <div className="mt-3 space-y-4">
                <p className="text-xs text-muted-foreground">
                  Runs when a contact is tagged with your enrollment tag (same event as workflow
                  automation).
                </p>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium" htmlFor="seq-tag-added">
                    Enrollment tag
                  </label>
                  <input
                    id="seq-tag-added"
                    className={fieldClass}
                    value={triggerFilters.tagAdded}
                    onChange={(e) =>
                      setTriggerFilters((p) => ({ ...p, tagAdded: e.target.value }))
                    }
                    placeholder="e.g. drip_onboarding"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {TRIGGER_FILTER_LABELS.tagAdded} — must match the tag you add in Contacts.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={cancelOnReply}
                    onCheckedChange={setCancelOnReply}
                    id="seq-cancel-reply"
                  />
                  <label htmlFor="seq-cancel-reply" className="text-sm text-foreground">
                    Stop this sequence when the contact replies (inbound email today)
                  </label>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-1 text-xs text-muted-foreground">
                  Only matching events in the default workspace start this workflow.
                </p>
                <div className="mt-3 space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium" htmlFor="trigger-kind">
                      Event
                    </label>
                    <select
                      id="trigger-kind"
                      className={fieldClass}
                      value={triggerKind}
                      onChange={(e) => setTriggerKind(e.target.value)}
                    >
                      {WORKFLOW_TRIGGER_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {triggerMeta?.description ? (
                    <p className="text-xs text-muted-foreground">{triggerMeta.description}</p>
                  ) : null}
                  {triggerMeta?.filterKeys.length ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {triggerMeta.filterKeys.map((fk) => (
                        <div key={fk} className="space-y-1.5">
                          <label className="text-xs font-medium" htmlFor={`fl-${fk}`}>
                            {TRIGGER_FILTER_LABELS[fk]}
                          </label>
                          <input
                            id={`fl-${fk}`}
                            className={fieldClass}
                            value={triggerFilters[fk]}
                            onChange={(e) =>
                              setTriggerFilters((p) => ({
                                ...p,
                                [fk]: e.target.value,
                              }))
                            }
                            placeholder="Optional"
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-3 lg:col-span-1">
          <h2 className="text-sm font-semibold text-foreground">Steps</h2>
          {trunk.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/70 p-8 text-center text-sm text-muted-foreground">
              {variant === "sequence"
                ? "Add send and wait steps to build your drip."
                : "No steps yet. Add a step or an if / else block."}
            </div>
          ) : null}
          <ul className="space-y-2">{renderTreeNodes(trunk, 0, "root")}</ul>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            <Button
              type="button"
              variant="secondary"
              className="w-full gap-1 sm:w-auto"
              onClick={() => {
                addAfterId(null, mkStepNode(defaultNewStepKind));
              }}
            >
              <Plus className="h-4 w-4" />
              Add step
            </Button>
            {variant !== "sequence" ? (
              <Button
                type="button"
                variant="outline"
                className="w-full gap-1 sm:w-auto"
                onClick={() => addAfterId(null, mkIfNode())}
              >
                <Split className="h-4 w-4" />
                Add if / else
              </Button>
            ) : null}
          </div>
        </div>

        <aside className="rounded-xl border border-border/60 bg-card p-3 shadow-xs sm:p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)] lg:overflow-auto">
          <h2 className="text-sm font-semibold text-foreground">Step config</h2>
          {!selectedDraft ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Select a step or an if block to edit configuration.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <p className="text-xs font-medium text-muted-foreground">
                {getStepKindDescriptor(selectedDraft.kind)?.title ?? selectedDraft.kind}
              </p>
              <StepConfigFields
                kind={selectedDraft.kind}
                config={selectedDraft.config}
                onChange={updateSelectedConfig}
                mergeFieldOptions={mergeFieldOptions}
              />
              {selectedNode?.type === "if" ? (
                <div className="space-y-4 border-t border-border/50 pt-4">
                  <p className="text-xs font-semibold text-foreground">
                    Branches — add steps here or in the tree
                  </p>
                  <div>
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      If true ({selectedNode.trueBranch.length} steps)
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-2 gap-1 text-xs"
                      onClick={() => {
                        const n = mkStepNode(defaultNewStepKind);
                        setTrunk((p) =>
                          appendToBranch(p, selectedNode.step.id, "true", n),
                        );
                        setSelectedId(idOf(n));
                      }}
                    >
                      <Plus className="h-3 w-3" />
                      Add to true
                    </Button>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      If false ({selectedNode.falseBranch.length} steps)
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-2 gap-1 text-xs"
                      onClick={() => {
                        const n = mkStepNode(defaultNewStepKind);
                        setTrunk((p) =>
                          appendToBranch(p, selectedNode.step.id, "false", n),
                        );
                        setSelectedId(idOf(n));
                      }}
                    >
                      <Plus className="h-3 w-3" />
                      Add to false
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </aside>
      </div>

      {draftDialogOpen && variant !== "sequence" ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wf-draft-title"
          onClick={() => {
            if (!draftBusy) {
              setDraftDialogOpen(false);
            }
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-card p-4 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="wf-draft-title" className="text-sm font-semibold text-foreground">
              Draft from description
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Describe the automation in plain English. Valid drafts load into the builder only — review and
              click Save when ready (co-pilot, not auto-pilot).
            </p>
            <textarea
              className={cn(fieldClass, "mt-3 min-h-[160px] resize-y")}
              value={draftDescription}
              onChange={(e) => setDraftDescription(e.target.value)}
              placeholder="When a homecare lead books a call…"
              disabled={draftBusy}
            />
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={draftBusy}
                onClick={() => setDraftDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={draftBusy}
                onClick={() => void applyDraftFromDescription()}
              >
                {draftBusy ? "Generating…" : "Generate draft"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export { formatWorkflowRelative } from "@/lib/workflowFormat";
