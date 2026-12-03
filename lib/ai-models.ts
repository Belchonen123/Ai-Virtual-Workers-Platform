/**
 * The Claude models this app calls, in one place.
 *
 * Each call site picks a tier by what the call is for, and every tier can be
 * overridden with an environment variable (see `.env.example`), so a model can
 * be changed on the host without touching code.
 *
 * - quality:  writing the instructions a worker will follow (voice prompts,
 *             browser plans, workflow drafts). Low volume, and the output is
 *             the product.
 * - standard: answering questions over CRM data, structured extraction, the
 *             public chat widget.
 * - fast:     short, frequent suggestions.
 */
export const AI_MODELS = {
  quality: "claude-opus-5-5",
  standard: "claude-sonnet-5-5",
  fast: "claude-haiku-5-5",
} as const;

export type AiModelTier = keyof typeof AI_MODELS;

/** First non-empty override wins; otherwise the tier's default. */
export function pickModel(
  tier: AiModelTier,
  ...overrides: Array<string | undefined>
): string {
  for (const value of overrides) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return AI_MODELS[tier];
}

/**
 * These models think before answering, and that thinking counts against
 * `max_tokens`. Short, routine replies ask for low effort so the answer is not
 * squeezed out by the thinking that precedes it.
 */
export const LOW_EFFORT = { effort: "low" } as const;
