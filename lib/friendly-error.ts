/**
 * Turns an error thrown by a backend function into the sentence a person
 * should read. Convex wraps messages like:
 *   "[CONVEX A(mod:fn)] [Request ID: abc] Server Error Uncaught Error: <message> at handler (../convex/x.ts:1:2) Called by client"
 * and only the <message> part is useful on screen.
 */
export function friendlyError(err: unknown, fallback: string): string {
  let raw = "";
  if (err instanceof Error) raw = err.message;
  else if (typeof err === "string") raw = err;
  else if (err && typeof err === "object" && "message" in err) {
    const message = (err as { message: unknown }).message;
    if (typeof message === "string") raw = message;
  }

  let text = raw
    .replace(/\[CONVEX [^\]]*\]\s*/g, "")
    .replace(/\[Request ID: [^\]]*\]\s*/g, "")
    .replace(/^Server Error\s*/i, "")
    .replace(/^Uncaught \w*Error:\s*/i, "")
    .replace(/\s+Called by client\s*$/i, "");
  // Drop the stack trace: everything from the first "at <fn> (<file>:<line>)".
  text = text.replace(/\s+at (async )?[\w.<>$ ]+\(?[^()\s]*:\d+:\d+\)?[\s\S]*$/, "");
  text = text.trim();

  return text || fallback;
}
