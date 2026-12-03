import type { Doc } from "./_generated/dataModel";

/** Task string for Browser Use: compiled `agentTask` when present, else saved plain-English brief. */
export function browserAutomationTaskDescription(
  worker: Doc<"workers"> | null | undefined,
): string {
  if (!worker) return "";
  const cfg = worker.browserUseConfig;
  const compiled = cfg?.compiledSteps;
  if (compiled && typeof compiled === "object" && compiled !== null) {
    const at = (compiled as { agentTask?: unknown }).agentTask;
    if (typeof at === "string" && at.trim()) {
      return at.trim();
    }
  }
  const brief = cfg?.naturalLanguageTask;
  if (typeof brief === "string" && brief.trim()) {
    return brief.trim();
  }
  return "";
}

/**
 * For on-demand runs: use saved browser config, else a short smoke task from worker description.
 * Matches `lib/browser-automation-task.ts` for Convex actions (no `@/` import).
 */
export function browserQuickRunTaskDescription(
  worker: Doc<"workers"> | null | undefined,
): string {
  const saved = browserAutomationTaskDescription(worker);
  if (saved) return saved;
  const desc = worker?.description?.trim();
  if (desc) {
    return [
      "Smoke test: open a public page relevant to the worker's purpose, confirm it loads, return the page title and URL as JSON {\"title\",\"url\"}.",
      "",
      `Worker purpose: ${desc.slice(0, 1500)}`,
    ].join("\n");
  }
  return "";
}
