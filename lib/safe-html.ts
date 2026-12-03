/**
 * Rules for showing HTML we did not write (inbound email) inside the dashboard.
 * Anything not listed here is dropped; its text is kept.
 */
export const SAFE_EMAIL_TAGS = new Set([
  "a",
  "b",
  "blockquote",
  "br",
  "code",
  "div",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
]);

/** Elements whose contents must never be shown, not even as text. */
export const DROPPED_EMAIL_TAGS = new Set([
  "script",
  "style",
  "head",
  "title",
  "iframe",
  "object",
  "embed",
  "noscript",
  "template",
  "svg",
  "math",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "link",
  "meta",
  "base",
]);

/**
 * Returns the link target if it is safe to follow, otherwise null.
 * Only web and email links are allowed, which rules out `javascript:` and
 * `data:` addresses however they are disguised.
 */
export function safeLinkHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // Browsers ignore tabs, newlines and leading control characters in a scheme.
  const cleaned = raw.replace(/[\u0000- \u007f]+/g, "");
  if (!cleaned) return null;
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(cleaned);
  if (!match) return null; // relative links make no sense inside an email
  const scheme = match[1].toLowerCase();
  if (scheme === "http" || scheme === "https" || scheme === "mailto") {
    return raw.trim();
  }
  return null;
}
