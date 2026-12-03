/**
 * Retell calls expose `transcript` (string, often only after the call ends) and/or
 * `transcript_object` (utterances during/after the call). We normalize so Convex
 * always stores a single plain-text transcript for CRM + extraction.
 */

function labelForRole(role: string | undefined): string {
  switch (role) {
    case "user":
      return "User";
    case "agent":
      return "Agent";
    case "transfer_target":
      return "Transfer";
    default:
      return "Speaker";
  }
}

/** Build "User: … / Agent: …" text from Retell `transcript_object` items. */
export function normalizedRetellTranscriptFromPayload(call: {
  transcript?: unknown;
  transcript_object?: unknown;
}): string {
  const raw = call.transcript;
  if (typeof raw === "string" && raw.trim()) {
    return raw.trim();
  }
  const obj = call.transcript_object;
  if (!Array.isArray(obj) || obj.length === 0) {
    return "";
  }
  const lines: string[] = [];
  for (const item of obj) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const u = item as { role?: string; content?: unknown };
    const content =
      typeof u.content === "string" ? u.content.trim() : "";
    if (!content) {
      continue;
    }
    lines.push(`${labelForRole(u.role)}: ${content}`);
  }
  return lines.join("\n\n");
}

/** Keep the longer transcript so a late empty API payload does not wipe streaming text. */
export function mergeRetellTranscriptChunks(
  previous: string | undefined,
  incoming: string | undefined,
): string {
  const a = (previous ?? "").trim();
  const b = (incoming ?? "").trim();
  if (!b) {
    return a;
  }
  if (!a) {
    return b;
  }
  return b.length >= a.length ? b : a;
}
