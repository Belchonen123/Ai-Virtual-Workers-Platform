/**
 * Push Convex-action env vars from a local dotenv file to the configured dev deployment.
 * Usage: node scripts/sync-env-to-convex.mjs [.env.local]
 * Requires: Convex CLI logged in; CONVEX_DEPLOYMENT / project in .env.local.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Names read by convex/functions (see convex/*.ts). Do not add NEXT_PUBLIC_* or CONVEX_DEPLOYMENT. */
const CONVEX_ENV_KEYS = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_MODEL",
  "ANTHROPIC_NEXT_ACTION_MODEL",
  "ANTHROPIC_ASK_AI_MODEL",
  "RETELL_API_KEY",
  "RETELL_OUTBOUND_FROM_NUMBER",
  "RETELL_WEBHOOK_URL",
  "RETELL_DEFAULT_VOICE_ID",
  "CALENDLY_API_TOKEN",
  "CALENDLY_WEBHOOK_SIGNING_KEY",
  "FOLLOW_UP_CALLS_ENABLED",
  "OUTREACH_SEND_ENABLED",
  "BROWSER_USE_RUNNER_URL",
  "BROWSER_USE_RUNNER_SECRET",
  "BROWSER_LIVE_INGEST_URL",
  "RESEND_API_KEY",
  "RESEND_DEFAULT_FROM",
  "INBOUND_INGEST_SECRET",
  "PUBLIC_APP_URL",
  "TELNYX_API_KEY",
  "TELNYX_FROM_NUMBER",
  "TELNYX_MESSAGING_PROFILE_ID",
  "TELNYX_INBOUND_SECRET",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_FROM_NUMBER",
];

function parseEnv(content) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of content.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i === -1) continue;
    const key = t.slice(0, i).trim();
    let val = t.slice(i + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val
        .slice(1, -1)
        .replace(/\\n/g, "\n")
        .replace(/\\"/g, '"')
        .replace(/\\'/g, "'");
    }
    out[key] = val;
  }
  return out;
}

function formatLine(key, value) {
  if (/[\s#]/.test(value) || value.includes('"') || value.includes("'"))
    return `${key}="${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return `${key}=${value}`;
}

const root = process.cwd();
const src = path.resolve(root, process.argv[2] ?? ".env.local");
const dest = path.join(root, ".env.convex.local");

if (!fs.existsSync(src)) {
  console.error(`Missing source file: ${src}`);
  process.exit(1);
}

const parsed = parseEnv(fs.readFileSync(src, "utf8"));
const lines = [];
for (const key of CONVEX_ENV_KEYS) {
  const v = parsed[key];
  if (v !== undefined && String(v).length > 0) lines.push(formatLine(key, v));
}

if (lines.length === 0) {
  console.error(
    `No Convex env keys with values in ${path.basename(src)}. Expected one of: ${CONVEX_ENV_KEYS.join(", ")}`,
  );
  process.exit(1);
}

fs.writeFileSync(dest, lines.join("\n") + "\n", "utf8");
console.log(`Wrote ${lines.length} variable(s) to .env.convex.local — pushing to Convex…`);

const convexCli = path.join(root, "node_modules", "convex", "bin", "main.js");
try {
  execFileSync(
    process.execPath,
    [convexCli, "env", "set", "--from-file", dest, "--force"],
    { stdio: "inherit", cwd: root, env: process.env },
  );
} catch (e) {
  const code = e && typeof e === "object" && "status" in e ? e.status : 1;
  process.exit(code ?? 1);
}
