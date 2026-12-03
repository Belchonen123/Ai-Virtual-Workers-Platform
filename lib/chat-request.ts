export type ChatMessage = { role: "user" | "assistant"; content: string };

/** Most recent turns sent to the model. Older turns are dropped. */
export const MAX_CHAT_MESSAGES = 30;
/** Longest single message accepted from the public widget. */
export const MAX_CHAT_MESSAGE_CHARS = 4000;
/** Largest request body accepted, in characters. */
export const MAX_CHAT_BODY_CHARS = 200_000;

export type ChatRequestResult =
  | { ok: true; messages: ChatMessage[] }
  | { ok: false; status: number; error: string };

/**
 * Validates the public chat widget's request body. The endpoint is open to
 * anyone, so the limits here are what stops one request from running up a
 * large model bill.
 */
export function parseChatRequest(body: unknown): ChatRequestResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, error: "Expected a JSON object." };
  }
  const raw = (body as { messages?: unknown }).messages;
  if (!Array.isArray(raw)) {
    return { ok: false, status: 400, error: "messages required" };
  }

  const messages: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { role, content } = item as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") continue;
    if (typeof content !== "string") continue;
    const text = content.trim();
    if (!text) continue;
    if (text.length > MAX_CHAT_MESSAGE_CHARS) {
      return {
        ok: false,
        status: 413,
        error: `That message is too long. Please keep it under ${MAX_CHAT_MESSAGE_CHARS} characters.`,
      };
    }
    messages.push({ role, content: text });
  }

  if (messages.length === 0) {
    return { ok: false, status: 400, error: "messages required" };
  }
  if (messages[messages.length - 1].role !== "user") {
    return {
      ok: false,
      status: 400,
      error: "The last message must come from the visitor.",
    };
  }

  let recent = messages;
  if (recent.length > MAX_CHAT_MESSAGES) {
    recent = recent.slice(-MAX_CHAT_MESSAGES);
    // After trimming, the conversation must still open with the visitor.
    const firstUser = recent.findIndex((m) => m.role === "user");
    recent = recent.slice(firstUser);
  }
  return { ok: true, messages: recent };
}
