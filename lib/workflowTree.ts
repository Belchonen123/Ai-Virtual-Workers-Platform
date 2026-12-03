/**
 * Tree-shaped workflow builder ↔ persisted flat `workflows.steps` (with if branches).
 */

import {
  normalizeStepConfigForEditor,
  normalizeStepConfigForSave,
} from "@/lib/workflowStepDescriptors";

export type StepDraft = {
  id: string;
  kind: string;
  config: Record<string, unknown>;
};

export type BuilderTreeNode =
  | { type: "step"; step: StepDraft }
  | {
      type: "if";
      step: StepDraft;
      trueBranch: BuilderTreeNode[];
      falseBranch: BuilderTreeNode[];
    };

export type PersistedBranch = {
  key?: string;
  condition?: unknown;
  nextId: string;
};

export type PersistedWorkflowStep = {
  id: string;
  kind: string;
  config: Record<string, unknown>;
  next?: string;
  branches?: PersistedBranch[];
};

export function newWorkflowStepId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `step_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function newStepId(): string {
  return newWorkflowStepId();
}

export function idOf(node: BuilderTreeNode): string {
  return node.step.id;
}

function toDraft(row: PersistedWorkflowStep): StepDraft {
  const kind = String(row.kind ?? "wait");
  const base =
    row.config && typeof row.config === "object" && !Array.isArray(row.config)
      ? { ...(row.config as Record<string, unknown>) }
      : {};
  const cfg = normalizeStepConfigForEditor(kind, base);
  return {
    id: typeof row.id === "string" && row.id ? row.id : newStepId(),
    kind,
    config: cfg,
  };
}

function parsePersisted(raw: unknown[]): PersistedWorkflowStep[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: PersistedWorkflowStep[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const o = item as Record<string, unknown>;
    const id = o.id;
    const kind = o.kind;
    if (typeof id !== "string" || typeof kind !== "string") {
      continue;
    }
    const cfg = o.config;
    const branchesRaw = o.branches;
    out.push({
      id,
      kind,
      config:
        cfg && typeof cfg === "object" && !Array.isArray(cfg)
          ? (cfg as Record<string, unknown>)
          : {},
      next: typeof o.next === "string" ? o.next : undefined,
      branches: Array.isArray(branchesRaw)
        ? (branchesRaw as PersistedBranch[])
        : undefined,
    });
  }
  return out;
}

function incomingRefs(list: PersistedWorkflowStep[]): Set<string> {
  const incoming = new Set<string>();
  for (const s of list) {
    if (s.next) {
      incoming.add(s.next);
    }
    for (const b of s.branches ?? []) {
      if (b.nextId) {
        incoming.add(b.nextId);
      }
    }
  }
  return incoming;
}

/** First workflow entry: step id with no incoming edge; fallback to first row. */
export function findWorkflowEntryId(list: PersistedWorkflowStep[]): string | undefined {
  if (!list.length) {
    return undefined;
  }
  const inc = incomingRefs(list);
  const heads = list.filter((s) => !inc.has(s.id));
  return heads[0]?.id ?? list[0]?.id;
}

/**
 * Build tree from flat persisted steps (single entry, tree semantics — branches disjoint).
 */
export function persistedStepsToTree(raw: unknown[]): BuilderTreeNode[] {
  const list = parsePersisted(raw);
  const entry = findWorkflowEntryId(list);
  if (!entry) {
    return [];
  }
  const byId = new Map(list.map((s) => [s.id, s]));
  const visited = new Set<string>();
  return consumeChainFrom(entry, byId, visited).nodes;
}

function branchId(
  branches: PersistedBranch[] | undefined,
  want: "true" | "false",
): string | undefined {
  if (!branches?.length) {
    return undefined;
  }
  const byKey = branches.find((b) => (b as { key?: string }).key === want);
  if (byKey?.nextId) {
    return byKey.nextId;
  }
  if (want === "true") {
    const legacy = branches.find((b) => b.condition === true);
    return legacy?.nextId;
  }
  const legacyF = branches.find((b) => b.condition === false);
  return legacyF?.nextId;
}

function consumeChainFrom(
  startId: string | undefined,
  byId: Map<string, PersistedWorkflowStep>,
  visited: Set<string>,
): { nodes: BuilderTreeNode[] } {
  const nodes: BuilderTreeNode[] = [];
  let cur = startId;
  while (cur) {
    if (visited.has(cur)) {
      break;
    }
    visited.add(cur);
    const s = byId.get(cur);
    if (!s) {
      break;
    }
    if (s.kind === "if_condition") {
      const tId = branchId(s.branches, "true");
      const fId = branchId(s.branches, "false");
      const trueBranch = tId
        ? consumeChainFrom(tId, byId, visited).nodes
        : [];
      const falseBranch = fId
        ? consumeChainFrom(fId, byId, visited).nodes
        : [];
      nodes.push({
        type: "if",
        step: toDraft(s),
        trueBranch,
        falseBranch,
      });
      break;
    }
    nodes.push({ type: "step", step: toDraft(s) });
    cur = s.next;
  }
  return { nodes };
}

function firstChildId(nodes: BuilderTreeNode[]): string | undefined {
  if (!nodes.length) {
    return undefined;
  }
  return idOf(nodes[0]);
}

/** Append persisted rows in DFS trunk order; wires `next` within each list + if `branches`. */
export function treeToPersistedSteps(trunk: BuilderTreeNode[]): Record<string, unknown>[] {
  const map = new Map<string, Record<string, unknown>>();
  function walkChain(chain: BuilderTreeNode[]) {
    for (let i = 0; i < chain.length; i++) {
      const node = chain[i];
      const siblingNext =
        i + 1 < chain.length ? idOf(chain[i + 1]) : undefined;
      if (node.type === "step") {
        const config = normalizeStepConfigForSave(node.step.kind, node.step.config);
        map.set(node.step.id, {
          id: node.step.id,
          kind: node.step.kind,
          config,
          ...(siblingNext ? { next: siblingNext } : {}),
        });
      } else {
        const t0 = firstChildId(node.trueBranch);
        const f0 = firstChildId(node.falseBranch);
        const branches: PersistedBranch[] = [];
        if (t0) {
          branches.push({ key: "true", nextId: t0 });
        }
        if (f0) {
          branches.push({ key: "false", nextId: f0 });
        }
        const config = normalizeStepConfigForSave(node.step.kind, node.step.config);
        map.set(node.step.id, {
          id: node.step.id,
          kind: "if_condition",
          config,
          ...(branches.length ? { branches } : {}),
        });
        walkChain(node.trueBranch);
        walkChain(node.falseBranch);
      }
    }
  }
  walkChain(trunk);
  const ordered: Record<string, unknown>[] = [];
  function visitChain(chain: BuilderTreeNode[]) {
    for (const node of chain) {
      const row = map.get(idOf(node));
      if (row) {
        ordered.push(row);
      }
      if (node.type === "if") {
        visitChain(node.trueBranch);
        visitChain(node.falseBranch);
      }
    }
  }
  visitChain(trunk);
  return ordered;
}

export function findNodeByStepId(
  nodes: BuilderTreeNode[],
  stepId: string,
): BuilderTreeNode | null {
  for (const n of nodes) {
    if (idOf(n) === stepId) {
      return n;
    }
    if (n.type === "if") {
      const t = findNodeByStepId(n.trueBranch, stepId);
      if (t) {
        return t;
      }
      const f = findNodeByStepId(n.falseBranch, stepId);
      if (f) {
        return f;
      }
    }
  }
  return null;
}

export function insertAfter(
  trunk: BuilderTreeNode[],
  afterId: string | null,
  newNode: BuilderTreeNode,
): BuilderTreeNode[] {
  if (afterId === null) {
    return [...trunk, newNode];
  }
  const idx = trunk.findIndex((n) => idOf(n) === afterId);
  if (idx >= 0) {
    const cp = [...trunk];
    cp.splice(idx + 1, 0, newNode);
    return cp;
  }
  let changed = false;
  const mapped = trunk.map((n) => {
    if (n.type === "if") {
      const t = insertAfter(n.trueBranch, afterId, newNode);
      if (t !== n.trueBranch) {
        changed = true;
        return { ...n, trueBranch: t };
      }
      const f = insertAfter(n.falseBranch, afterId, newNode);
      if (f !== n.falseBranch) {
        changed = true;
        return { ...n, falseBranch: f };
      }
    }
    return n;
  });
  return changed ? mapped : trunk;
}

export function appendToBranch(
  trunk: BuilderTreeNode[],
  ifStepId: string,
  which: "true" | "false",
  newNode: BuilderTreeNode,
): BuilderTreeNode[] {
  let changed = false;
  const out = trunk.map((n) => {
    if (n.type === "if" && n.step.id === ifStepId) {
      changed = true;
      if (which === "true") {
        return { ...n, trueBranch: [...n.trueBranch, newNode] };
      }
      return { ...n, falseBranch: [...n.falseBranch, newNode] };
    }
    if (n.type === "if") {
      const t = appendToBranch(n.trueBranch, ifStepId, which, newNode);
      const f = appendToBranch(n.falseBranch, ifStepId, which, newNode);
      if (t !== n.trueBranch || f !== n.falseBranch) {
        changed = true;
        return { ...n, trueBranch: t, falseBranch: f };
      }
    }
    return n;
  });
  return changed ? out : trunk;
}

export function removeNode(trunk: BuilderTreeNode[], stepId: string): BuilderTreeNode[] {
  const filtered = trunk.filter((n) => idOf(n) !== stepId);
  if (filtered.length !== trunk.length) {
    return filtered;
  }
  return trunk.map((n) => {
    if (n.type === "if") {
      return {
        ...n,
        trueBranch: removeNode(n.trueBranch, stepId),
        falseBranch: removeNode(n.falseBranch, stepId),
      };
    }
    return n;
  });
}

export function updateStepDraft(
  trunk: BuilderTreeNode[],
  stepId: string,
  fn: (d: StepDraft) => StepDraft,
): BuilderTreeNode[] {
  return trunk.map((n) => {
    if (n.type === "step" && n.step.id === stepId) {
      return { type: "step", step: fn(n.step) };
    }
    if (n.type === "if") {
      if (n.step.id === stepId) {
        return { ...n, step: fn(n.step) };
      }
      return {
        ...n,
        trueBranch: updateStepDraft(n.trueBranch, stepId, fn),
        falseBranch: updateStepDraft(n.falseBranch, stepId, fn),
      };
    }
    return n;
  });
}

export function replaceNodeKind(
  trunk: BuilderTreeNode[],
  stepId: string,
  newKind: string,
  configFactory: (kind: string) => Record<string, unknown>,
): BuilderTreeNode[] {
  return trunk.map((n) => {
    if (n.type === "step" && n.step.id === stepId) {
      if (newKind === "if_condition") {
        return {
          type: "if",
          step: {
            id: n.step.id,
            kind: "if_condition",
            config: configFactory("if_condition"),
          },
          trueBranch: [],
          falseBranch: [],
        };
      }
      return {
        type: "step",
        step: {
          ...n.step,
          kind: newKind,
          config: configFactory(newKind),
        },
      };
    }
    if (n.type === "if") {
      if (n.step.id === stepId) {
        return n;
      }
      return {
        ...n,
        trueBranch: replaceNodeKind(n.trueBranch, stepId, newKind, configFactory),
        falseBranch: replaceNodeKind(n.falseBranch, stepId, newKind, configFactory),
      };
    }
    return n;
  });
}

function deepCloneRecord(config: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
}

function cloneBuilderNode(node: BuilderTreeNode): BuilderTreeNode {
  if (node.type === "step") {
    return {
      type: "step",
      step: {
        id: newWorkflowStepId(),
        kind: node.step.kind,
        config: deepCloneRecord(node.step.config),
      },
    };
  }
  return {
    type: "if",
    step: {
      id: newWorkflowStepId(),
      kind: node.step.kind,
      config: deepCloneRecord(node.step.config),
    },
    trueBranch: cloneTreeWithNewIds(node.trueBranch),
    falseBranch: cloneTreeWithNewIds(node.falseBranch),
  };
}

/** Deep-clone a builder tree with fresh step ids (for templates and duplication). */
export function cloneTreeWithNewIds(nodes: BuilderTreeNode[]): BuilderTreeNode[] {
  return nodes.map((n) => cloneBuilderNode(n));
}
