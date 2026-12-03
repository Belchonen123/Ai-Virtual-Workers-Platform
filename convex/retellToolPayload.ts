/**
 * Normalize Retell call webhook payloads into tool results for CRM capture.
 * Supports tool_results / toolResults arrays, transcript_with_tool_calls (SDK shape),
 * and scrubbed_transcript_with_tool_calls.
 */

export type RetellToolResultWire = {
  name: string;
  arguments: unknown;
  result: unknown;
};

function parseJsonIfString(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const t = raw.trim();
  if (!t.startsWith("{") && !t.startsWith("[")) return raw;
  try {
    return JSON.parse(t) as unknown;
  } catch {
    return raw;
  }
}

function parseRawToolResultsArray(arr: unknown): RetellToolResultWire[] {
  if (!Array.isArray(arr)) return [];
  const out: RetellToolResultWire[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name =
      typeof o.name === "string"
        ? o.name.trim()
        : typeof o.tool_name === "string"
          ? o.tool_name.trim()
          : "";
    if (!name) continue;
    const resultRaw =
      o.result !== undefined
        ? o.result
        : o.content !== undefined
          ? o.content
          : o.output;
    if (resultRaw === null || resultRaw === undefined) continue;
    if (typeof resultRaw === "string" && !resultRaw.trim()) continue;

    const argsRaw = o.arguments ?? o.args ?? o.input ?? null;
    out.push({
      name,
      arguments:
        typeof argsRaw === "string" ? parseJsonIfString(argsRaw) : argsRaw,
      result: parseJsonIfString(resultRaw),
    });
  }
  return out;
}

function parseTranscriptWithToolCalls(arr: unknown): RetellToolResultWire[] {
  if (!Array.isArray(arr)) return [];
  const invocations = new Map<string, { name: string; arguments: string }>();
  const results: RetellToolResultWire[] = [];

  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const role = o.role;
    if (role === "tool_call_invocation") {
      const id = typeof o.tool_call_id === "string" ? o.tool_call_id : "";
      const name = typeof o.name === "string" ? o.name : "";
      const argStr = typeof o.arguments === "string" ? o.arguments : "";
      if (id) {
        invocations.set(id, { name, arguments: argStr });
      }
    } else if (role === "tool_call_result") {
      const id = typeof o.tool_call_id === "string" ? o.tool_call_id : "";
      const content = o.content;
      const inv = id ? invocations.get(id) : undefined;
      const name = (inv?.name ?? "").trim();
      if (!name) continue;
      if (content === null || content === undefined) continue;
      if (typeof content === "string" && !content.trim()) continue;

      let argsParsed: unknown = inv?.arguments ?? null;
      if (typeof argsParsed === "string") {
        argsParsed = parseJsonIfString(argsParsed);
      }

      results.push({
        name,
        arguments: argsParsed,
        result: parseJsonIfString(content),
      });
    }
  }

  return results;
}

/** Pull structured tool results from a Retell `call` object on webhooks. */
export function extractToolResultsFromRetellCall(
  call: Record<string, unknown>,
): RetellToolResultWire[] {
  const merged: RetellToolResultWire[] = [];

  merged.push(...parseRawToolResultsArray(call.tool_results));
  merged.push(...parseRawToolResultsArray(call.toolResults));

  const transcriptChains = [
    call.transcript_with_tool_calls,
    call.transcriptWithToolCalls,
    call.scrubbed_transcript_with_tool_calls,
    call.scrubbedTranscriptWithToolCalls,
  ];
  for (const chain of transcriptChains) {
    merged.push(...parseTranscriptWithToolCalls(chain));
  }

  return merged;
}
