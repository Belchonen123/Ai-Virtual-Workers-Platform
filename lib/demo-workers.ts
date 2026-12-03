/**
 * Every run of the public demo creates a throwaway worker named "Demo · …".
 * They are real records, but they are not workers anyone set up, so lists keep
 * them out of the way unless asked.
 */
export function isDemoWorker(worker: {
  name?: string | null;
  config?: unknown;
}): boolean {
  const config = worker.config;
  if (
    config &&
    typeof config === "object" &&
    (config as { demo?: unknown }).demo === true
  ) {
    return true;
  }
  return /^demo\s*·/i.test(worker.name?.trim() ?? "");
}

export function splitDemoWorkers<T extends { worker: { name?: string | null; config?: unknown } }>(
  rows: readonly T[],
): { own: T[]; demo: T[] } {
  const own: T[] = [];
  const demo: T[] = [];
  for (const row of rows) {
    (isDemoWorker(row.worker) ? demo : own).push(row);
  }
  return { own, demo };
}
