/**
 * Post-call follow-up: pure helpers (no network, no Convex) so they can be unit tested.
 *
 * After a voice call, if the agent promised to email something ("I'll send you a
 * catalog and quote"), `convex/postCallFollowUp.ts` uses these to decide who may
 * receive it, parse the model's JSON, and render the message.
 */

export type FollowUpMode = "demo" | "live" | "off";

/**
 * `POST_CALL_FOLLOW_UP_MODE`:
 * - demo (default): only recipients on the allowlist are contacted; everyone
 *   else's message is drafted and held for review. Messages carry a demo notice.
 * - live: send to whoever the call captured.
 * - off: do nothing.
 */
export function resolveFollowUpMode(raw: string | undefined): FollowUpMode {
  const t = raw?.trim().toLowerCase();
  if (t === "live" || t === "off") return t;
  return "demo";
}

export function isValidEmail(value: string | undefined | null): boolean {
  if (!value) return false;
  const t = value.trim();
  return t.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/i.test(t);
}

/** US-centric E.164 normalization; returns null when it does not look like a phone number. */
export function normalizePhone(value: string | undefined | null): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (value.trim().startsWith("+") && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

/** Comma, semicolon or whitespace separated emails and phone numbers. */
export function parseAllowlist(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;\s]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => (entry.includes("@") ? entry.toLowerCase() : (normalizePhone(entry) ?? entry)));
}

export type DeliveryDecision = { send: boolean; reason: string };

/** Whether this recipient (email address or phone number) may actually be contacted. */
export function deliveryDecision(args: {
  mode: FollowUpMode;
  allowlist: string[];
  recipient: string;
}): DeliveryDecision {
  const { mode, allowlist } = args;
  if (mode === "off") return { send: false, reason: "Follow-ups are switched off." };
  const recipient = args.recipient.includes("@")
    ? args.recipient.trim().toLowerCase()
    : (normalizePhone(args.recipient) ?? args.recipient.trim());
  if (mode === "live") return { send: true, reason: "Live mode." };
  if (allowlist.includes(recipient)) {
    return { send: true, reason: "Demo mode: recipient is on the demo allowlist." };
  }
  return {
    send: false,
    reason: "Demo mode: recipient is not on the demo allowlist, so the message was drafted and held.",
  };
}

/**
 * Pulls the JSON object out of a model reply. Models sometimes put a sentence of
 * working-out before the object or wrap it in a code fence; neither should break us.
 */
export function extractJsonObject(text: string): string {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "");
  }
  if (t.startsWith("{")) return t;
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  return start >= 0 && end > start ? t.slice(start, end + 1) : t;
}

function str(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export type FollowUpPlan = {
  /** True only when the agent told the caller something would be emailed. */
  promised: boolean;
  /** What was promised, in a few words ("a catalog and quote for vacuum cleaners"). */
  what: string;
  recipientEmail: string;
  recipientName: string;
  /** The business the agent was calling for ("Surftronics"). */
  senderCompany: string;
  /** The agent's name on the call ("Alex"). */
  senderName: string;
  /** Products or topic to build the list from; empty when no list was promised. */
  researchQuery: string;
  /** Agreed meeting time as local wall time "YYYY-MM-DDTHH:mm", or "" when none was agreed. */
  appointmentLocal: string;
  appointmentPurpose: string;
  /** True when someone is expected to call or get back to the person. */
  callbackRequested: boolean;
  /** When to call back as "YYYY-MM-DDTHH:mm", or "" when no specific time was given. */
  callbackLocal: string;
  callbackNote: string;
};

const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
function localTime(value: unknown): string {
  const t = str(value, 20);
  return LOCAL_TIME.test(t) ? t.slice(0, 16) : "";
}

export function parseFollowUpPlan(text: string): FollowUpPlan {
  const parsed = JSON.parse(extractJsonObject(text)) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Follow-up plan is not a JSON object");
  }
  const o = parsed as Record<string, unknown>;
  return {
    promised: o.promised === true,
    what: str(o.what, 200),
    recipientEmail: str(o.recipientEmail, 254).toLowerCase(),
    recipientName: str(o.recipientName, 80),
    senderCompany: str(o.senderCompany, 80),
    senderName: str(o.senderName, 60),
    researchQuery: str(o.researchQuery, 200),
    appointmentLocal: localTime(o.appointmentLocal),
    appointmentPurpose: str(o.appointmentPurpose, 160),
    callbackRequested: o.callbackRequested === true,
    callbackLocal: localTime(o.callbackLocal),
    callbackNote: str(o.callbackNote, 200),
  };
}

export type CatalogItem = { name: string; price: string; url: string };

/** Accepts `{items:[...]}` or a bare array; drops rows without a name; caps at 8. */
export function parseCatalogItems(value: unknown): CatalogItem[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { items?: unknown }).items)
      ? (value as { items: unknown[] }).items
      : [];
  const out: CatalogItem[] = [];
  for (const row of list) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const name = str(r.name, 160);
    if (!name) continue;
    const url = str(r.url, 500);
    out.push({
      name,
      price: str(r.price, 40),
      url: /^https?:\/\//i.test(url) ? url : "",
    });
    if (out.length === 8) break;
  }
  return out;
}

export type FollowUpDraft = { subject: string; greeting: string; paragraphs: string[]; signoff: string };

export function parseFollowUpDraft(text: string): FollowUpDraft {
  const parsed = JSON.parse(extractJsonObject(text)) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Follow-up draft is not a JSON object");
  }
  const o = parsed as Record<string, unknown>;
  const paragraphs = Array.isArray(o.paragraphs)
    ? o.paragraphs.map((p) => str(p, 900)).filter(Boolean).slice(0, 6)
    : [];
  const subject = str(o.subject, 140);
  if (!subject || paragraphs.length === 0) {
    throw new Error("Follow-up draft is missing a subject or body");
  }
  return { subject, greeting: str(o.greeting, 80) || "Hello,", paragraphs, signoff: str(o.signoff, 160) };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const DEMO_NOTICE =
  "Demo message from Actualizer. An AI voice worker placed a call and this follow-up was written and sent automatically. It is a sample, not a real offer.";

export const LIST_NOTE =
  "Prices are public retail listings found today, shown for reference. Your business pricing is confirmed in the quote from our specialist.";

/** Renders the follow-up as simple, client-safe HTML plus a plain-text twin. */
export function renderFollowUpEmail(args: {
  draft: FollowUpDraft;
  items: CatalogItem[];
  demo: boolean;
}): { html: string; text: string } {
  const { draft, items, demo } = args;
  const htmlParts: string[] = [];
  const textParts: string[] = [];

  if (demo) {
    htmlParts.push(
      `<p style="font-size:12px;color:#7a4b00;background:#fff4d6;border:1px solid #f0d58a;border-radius:6px;padding:8px 10px;margin:0 0 16px">${escapeHtml(DEMO_NOTICE)}</p>`,
    );
    textParts.push(`[${DEMO_NOTICE}]`);
  }

  htmlParts.push(`<p>${escapeHtml(draft.greeting)}</p>`);
  textParts.push(draft.greeting);

  const [first, ...rest] = draft.paragraphs;
  htmlParts.push(`<p>${escapeHtml(first)}</p>`);
  textParts.push(first);

  if (items.length > 0) {
    const rows = items
      .map((item) => {
        const name = item.url
          ? `<a href="${escapeHtml(item.url)}">${escapeHtml(item.name)}</a>`
          : escapeHtml(item.name);
        return `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee">${name}</td><td style="padding:6px 10px;border-bottom:1px solid #eee;white-space:nowrap">${escapeHtml(item.price || "Ask us")}</td></tr>`;
      })
      .join("");
    htmlParts.push(
      `<table style="border-collapse:collapse;width:100%;max-width:560px;font-size:14px"><thead><tr><th align="left" style="padding:6px 10px;border-bottom:2px solid #ddd">Product</th><th align="left" style="padding:6px 10px;border-bottom:2px solid #ddd">Listed price</th></tr></thead><tbody>${rows}</tbody></table>`,
      `<p style="font-size:12px;color:#666">${escapeHtml(LIST_NOTE)}</p>`,
    );
    textParts.push(
      items.map((item) => `- ${item.name}${item.price ? ` (${item.price})` : ""}${item.url ? ` ${item.url}` : ""}`).join("\n"),
      LIST_NOTE,
    );
  }

  for (const paragraph of rest) {
    htmlParts.push(`<p>${escapeHtml(paragraph)}</p>`);
    textParts.push(paragraph);
  }
  if (draft.signoff) {
    htmlParts.push(`<p>${escapeHtml(draft.signoff).replace(/\n/g, "<br>")}</p>`);
    textParts.push(draft.signoff);
  }

  return {
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a">${htmlParts.join("\n")}</div>`,
    text: textParts.join("\n\n"),
  };
}

/** Short text sent alongside the email, when texting is configured. */
export function followUpSmsText(args: {
  recipientName: string;
  senderName: string;
  senderCompany: string;
  demo: boolean;
}): string {
  const hi = args.recipientName ? `Hi ${args.recipientName.split(/\s+/)[0]}, ` : "Hi, ";
  const who = [args.senderName, args.senderCompany].filter(Boolean).join(" from ") || "we";
  const body = `${hi}${who === "we" ? "we" : `this is ${who}. I`} just emailed the information we discussed on our call.`;
  return args.demo ? `${body} (Demo message)` : body;
}
