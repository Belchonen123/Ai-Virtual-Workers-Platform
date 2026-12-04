import type { WorkerTemplate } from "./worker-templates";

/** The editor previews the same browser configuration that creation persists. */
export function studioBrowserConfig(
  template: WorkerTemplate | undefined,
  description: string,
  editedBrief: string | null,
) {
  const defaults = template?.browserUseConfig;
  const initialBrief = defaults?.naturalLanguageTask;
  return {
    enabled: true,
    ...defaults,
    naturalLanguageTask:
      editedBrief ??
      (typeof initialBrief === "string" && initialBrief.trim()
        ? initialBrief
        : description),
  };
}
