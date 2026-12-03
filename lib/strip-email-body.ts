/**
 * Lightweight cleanup for inbound email: trailing signatures and quoted threads.
 * Avoids pulling email-reply-parser; good enough for inbox previews and CRM text.
 */
const SIGNATURE_MARKERS = [
  /^--\s*$/m,
  /^Sent from my .+$/im,
  /^Get Outlook for .+$/im,
  /^Thanks,?\s*$/im,
  /^Best,?\s*$/im,
  /^Regards,?\s*$/im,
];

const QUOTED_LINE = /^>+\s?/;
const ON_WROTE = /^On .+ wrote:$/im;
const FROM_HEADER_BLOCK = /^-{2,}\s*Original Message\s*-{2,}/im;

function stripHtmlToRoughText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function trimQuotedAndForwarded(text: string): string {
  const lines = text.split("\n");
  const kept: string[] = [];
  for (const line of lines) {
    const t = line.trimEnd();
    if (QUOTED_LINE.test(t)) break;
    if (FROM_HEADER_BLOCK.test(t)) break;
    kept.push(line);
  }
  let joined = kept.join("\n").trimEnd();
  const onWrote = joined.match(ON_WROTE);
  if (onWrote && onWrote.index !== undefined) {
    joined = joined.slice(0, onWrote.index).trimEnd();
  }
  return joined;
}

function trimAfterSignature(text: string): string {
  let shortest = text.length;
  for (const re of SIGNATURE_MARKERS) {
    const m = text.match(re);
    if (m && m.index !== undefined && m.index > 0) {
      shortest = Math.min(shortest, m.index);
    }
  }
  const slice = shortest < text.length ? text.slice(0, shortest) : text;
  return slice.trimEnd();
}

export function stripInboundEmailBodies(text?: string, html?: string): {
  textBody?: string;
  htmlBody?: string;
} {
  const rawText = text?.trim()
    ? text
    : html?.trim()
      ? stripHtmlToRoughText(html)
      : undefined;
  if (!rawText) {
    return { textBody: undefined, htmlBody: html?.trim() ? html : undefined };
  }
  let cleaned = trimQuotedAndForwarded(rawText);
  cleaned = trimAfterSignature(cleaned);
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n").trim();

  let cleanedHtml: string | undefined;
  if (html?.trim()) {
    const asText = stripHtmlToRoughText(html);
    const textFromHtml = trimAfterSignature(trimQuotedAndForwarded(asText));
    cleanedHtml = textFromHtml ? `<p>${textFromHtml.replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br/>")}</p>` : undefined;
  }

  return {
    textBody: cleaned || undefined,
    htmlBody: cleanedHtml ?? (html?.trim() ? html : undefined),
  };
}
