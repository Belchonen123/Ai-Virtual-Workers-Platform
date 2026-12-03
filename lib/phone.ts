/**
 * Phone helpers — no external deps, safe for Convex and browser.
 * US-centric defaults for numbers without a leading +.
 */

/** Strip whitespace, dashes, parens, dots. Coerce US-without-+ to +1. */
export function toE164(input: string | null | undefined): string | null {
  if (input == null) {
    return null;
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  const condensed = trimmed.replace(/[\s().-]/g, "");

  if (condensed.startsWith("+")) {
    const digits = condensed.slice(1).replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) {
      return null;
    }
    return `+${digits}`;
  }

  const digits = condensed.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits[0] === "1") {
    return `+${digits}`;
  }
  return null;
}

/** Display: keep +, group national digits in blocks of four. */
export function formatPhoneForDisplay(e164: string): string {
  const t = e164.trim();
  if (!t.startsWith("+")) {
    return t;
  }
  const digits = t.slice(1).replace(/\D/g, "");
  if (!digits) {
    return t;
  }
  const parts: string[] = [];
  for (let i = 0; i < digits.length; i += 4) {
    parts.push(digits.slice(i, i + 4));
  }
  return `+${parts.join(" ")}`;
}

if (process.env.NODE_ENV === "test") {
  const assertEqual = (a: unknown, b: unknown, msg: string) => {
    if (a !== b) {
      throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
    }
  };
  assertEqual(toE164("(555) 123-4567"), "+15551234567", "US formatted");
  assertEqual(toE164("+1 555 123 4567"), "+15551234567", "US +1 spaced");
  assertEqual(toE164("+15551234567"), "+15551234567", "already E.164");
  assertEqual(toE164("5551234567"), "+15551234567", "10-digit US");
  assertEqual(toE164("15551234567"), "+15551234567", "11-digit leading 1");
  assertEqual(toE164("+44 7911 123456"), "+447911123456", "UK");
  assertEqual(toE164(""), null, "empty");
  assertEqual(toE164("   "), null, "whitespace");
  assertEqual(toE164("+12"), null, "too short after +");
  assertEqual(toE164("12345"), null, "non-US short");
  assertEqual(formatPhoneForDisplay("+15551234567"), "+1555 1234 567", "display chunks");
}
