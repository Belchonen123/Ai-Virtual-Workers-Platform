/**
 * E2E: push + run workflowDraftAction with homecare example (requires ANTHROPIC_API_KEY on deployment).
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const argsPath = join(__dirname, "e2e-workflow-draft-args.json");
const payload = JSON.parse(readFileSync(argsPath, "utf8"));
const arg = JSON.stringify(payload);
const convexCli = join(root, "node_modules", "convex", "bin", "main.js");
const r = spawnSync(
  process.execPath,
  [
    convexCli,
    "run",
    "workflowDraftAction:draftWorkflowFromDescription",
    "--push",
    arg,
  ],
  { stdio: "inherit", cwd: root },
);
process.exit(r.status ?? 1);
