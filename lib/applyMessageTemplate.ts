import {
  interpolateTemplate,
} from "./templateInterpolation";

export function applyMessageTemplate(
  template: {
    channel: string;
    subject?: string;
    body: string;
    bodyHtml?: string;
  },
  root: Record<string, unknown>,
): {
  subject: string;
  html: string;
  text: string;
} | { text: string } {
  if (template.channel === "email") {
    const subject = interpolateTemplate(template.subject ?? "", root);
    const bodyIx = interpolateTemplate(template.body, root);
    const htmlRaw = template.bodyHtml?.trim();
    const html = htmlRaw
      ? interpolateTemplate(htmlRaw, root)
      : `<p>${bodyIx.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>")}</p>`;
    return { subject, html, text: bodyIx };
  }
  return { text: interpolateTemplate(template.body, root) };
}
