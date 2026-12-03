/** Pure helpers for worker knowledge (notes and uploaded files). */

export const MAX_KNOWLEDGE_FILE_CHARS = 60_000;
/** How much reference material a phone agent's prompt can carry. */
export const VOICE_REFERENCE_CHARS = 14_000;
/** How much is appended to a browser task. */
export const BROWSER_REFERENCE_CHARS = 8_000;

const TEXT_EXTENSIONS = /\.(txt|md|markdown|csv|tsv|json|html?|xml|ya?ml|log)$/i;

export function isTextLikeFile(name: string, contentType: string): boolean {
  const type = contentType.toLowerCase();
  return (
    type.startsWith("text/") ||
    type === "application/json" ||
    type === "application/xml" ||
    TEXT_EXTENSIONS.test(name.trim())
  );
}

/** Normalizes line endings and collapses runs of blank lines and trailing spaces. */
export function tidyExtractedText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Appends reference material to a browser task, or returns the task unchanged. */
export function withReference(task: string, reference: string): string {
  const ref = reference.trim();
  if (!ref) return task;
  return `${task.trim()}\n\nReference material from the team. Use it when it is relevant to the task, and prefer it over guesses:\n${ref}`;
}
