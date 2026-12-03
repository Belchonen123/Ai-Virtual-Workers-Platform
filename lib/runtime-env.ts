/**
 * Reads an environment variable when the request runs, not when the app is built.
 *
 * On ChatGPT Sites (Cloudflare Workers) values are attached to the running
 * Worker. Writing `process.env.NAME` directly lets the build tool replace
 * `NEXT_PUBLIC_*` names with whatever was set on the build machine, which may be
 * nothing. Looking the name up through a variable avoids that replacement.
 * Server-side only.
 */
export function runtimeEnv(name: string): string | undefined {
  const env = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process?.env;
  const value = env?.[name]?.trim();
  return value ? value : undefined;
}
