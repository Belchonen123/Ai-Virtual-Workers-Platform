/**
 * P8.4 — US SMS compliance: carrier/MMA keyword handling (see CTIA guidelines).
 */

export const SMS_STOP_KEYWORDS = new Set([
  "stop",
  "stopall",
  "unsubscribe",
  "cancel",
  "end",
  "quit",
]);

export const SMS_START_KEYWORDS = new Set(["start", "yes", "unstop"]);

export function normalizeSmsBodyForKeywords(body: string): string {
  return body.trim().toLowerCase();
}

export function isSmsStopKeyword(body: string): boolean {
  return SMS_STOP_KEYWORDS.has(normalizeSmsBodyForKeywords(body));
}

export function isSmsStartKeyword(body: string): boolean {
  return SMS_START_KEYWORDS.has(normalizeSmsBodyForKeywords(body));
}

export const DEFAULT_SMS_COMPLIANCE_FOOTER = "Reply STOP to opt out.";
