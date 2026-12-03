import { api } from "@/convex/_generated/api";
import { convexServer } from "@/lib/convex-server";

/** Read per request: on Workers, settings are attached to the running Worker. */
function apiAuthRequired(): boolean {
  return process.env.REQUIRE_API_AUTH === "1";
}

export type ApiAuthResult =
  | { ok: true; scopes: string[] }
  | { ok: false; status: number; message: string };

function extractApiKey(req: Request): string | undefined {
  const fromHeader = req.headers.get("x-api-key")?.trim();
  if (fromHeader) {
    return fromHeader;
  }
  const auth = req.headers.get("authorization")?.trim();
  if (auth?.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim() || undefined;
  }
  return undefined;
}

/**
 * When `REQUIRE_API_AUTH` is not `1`, allows all callers (dev / open prototype).
 * When `REQUIRE_API_AUTH=1`, requires `x-api-key` or `Authorization: Bearer <key>` and a valid Convex apiKeys row.
 */
export async function requireApiAuth(req: Request): Promise<ApiAuthResult> {
  if (!apiAuthRequired()) {
    return { ok: true, scopes: ["read", "write", "export"] };
  }

  const key = extractApiKey(req);
  if (!key) {
    return { ok: false, status: 401, message: "Missing API key." };
  }

  try {
    const client = convexServer();
    const result = await client.mutation(api.apiKeys.verifyForRoute, {
      key,
    });
    if (!result.valid) {
      return {
        ok: false,
        status: 401,
        message: "Invalid or revoked API key.",
      };
    }
    return { ok: true, scopes: result.scopes };
  } catch {
    return {
      ok: false,
      status: 401,
      message: "API key verification failed.",
    };
  }
}
