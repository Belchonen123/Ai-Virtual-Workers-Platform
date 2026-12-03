"use node";

import Retell from "retell-sdk";
import { action } from "./_generated/server";

/** Shows only the last four digits, so the check can be shown in the dashboard. */
function mask(number: string): string {
  const digits = number.replace(/\D/g, "");
  return digits.length >= 4 ? `…${digits.slice(-4)}` : "…";
}

export type VoiceSetupCheck = {
  /** One plain sentence saying whether calls can be placed, and if not, why. */
  summary: string;
  ready: boolean;
  hasApiKey: boolean;
  apiKeyWorks: boolean;
  callerNumber: string | null;
  callerNumberInAccount: boolean;
  accountNumbers: string[];
};

/**
 * Checks everything an outbound call needs before one is attempted: a Retell
 * key that works, a caller number, and that the caller number really belongs
 * to the Retell account. Returns no secrets and no full phone numbers.
 */
export const checkVoiceSetup = action({
  args: {},
  handler: async (): Promise<VoiceSetupCheck> => {
    const apiKey = process.env.RETELL_API_KEY?.trim();
    const from = process.env.RETELL_OUTBOUND_FROM_NUMBER?.trim() || null;
    const base = {
      hasApiKey: Boolean(apiKey),
      apiKeyWorks: false,
      callerNumber: from ? mask(from) : null,
      callerNumberInAccount: false,
      accountNumbers: [] as string[],
    };

    if (!apiKey) {
      return {
        ...base,
        ready: false,
        summary: "No Retell API key is set on the backend (RETELL_API_KEY).",
      };
    }

    let numbers: string[];
    try {
      const retell = new Retell({ apiKey });
      const page = await retell.phoneNumber.search({ limit: 1000 });
      numbers = page.items.map((n) => n.phone_number);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        ...base,
        ready: false,
        summary: `Retell rejected the API key or could not be reached (${message}).`,
      };
    }

    const digits = (value: string) => value.replace(/\D/g, "");
    const inAccount = Boolean(
      from && numbers.some((n) => digits(n) === digits(from)),
    );
    const result = {
      ...base,
      apiKeyWorks: true,
      callerNumberInAccount: inAccount,
      accountNumbers: numbers.map(mask),
    };

    if (!from) {
      return {
        ...result,
        ready: false,
        summary:
          "No caller number is set on the backend (RETELL_OUTBOUND_FROM_NUMBER).",
      };
    }
    if (numbers.length === 0) {
      return {
        ...result,
        ready: false,
        summary:
          "The Retell account has no phone numbers. Buy or import one in Retell, then set it as the caller number.",
      };
    }
    if (!inAccount) {
      return {
        ...result,
        ready: false,
        summary: `The caller number ending ${mask(from)} is not in the Retell account. The account has: ${numbers.map(mask).join(", ")}.`,
      };
    }
    return { ...result, ready: true, summary: "Voice calling is set up." };
  },
});
