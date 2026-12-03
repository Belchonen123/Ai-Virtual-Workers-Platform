/**
 * CRM backend E2E: real Convex mutations/queries (no UI).
 * Verifies contacts + CRM feed + customers tables are wired to the database, not stubs.
 *
 * Prereq: `npx convex dev` or a linked deployment with current code.
 *
 * Usage: node scripts/e2e-crm-convex.mjs
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const convexCli = join(root, "node_modules", "convex", "bin", "main.js");

function convexRun(functionRef, args) {
  const r = spawnSync(
    process.execPath,
    [convexCli, "run", functionRef, JSON.stringify(args)],
    {
      encoding: "utf8",
      cwd: root,
      maxBuffer: 20 * 1024 * 1024,
    },
  );
  if (r.error) {
    throw r.error;
  }
  if (r.status !== 0) {
    throw new Error(
      (r.stderr || r.stdout || `convex run ${functionRef} failed`).trim(),
    );
  }
  const out = r.stdout.trim();
  if (!out) {
    return null;
  }
  return JSON.parse(out);
}

function main() {
  const suffix = Date.now();
  const displayName = `E2E CRM ${suffix}`;
  const email = `e2e-crm-${suffix}@example.com`;

  const created = convexRun("contacts:create", {
    displayName,
    email,
    firstSeenSource: "e2e_crm_script",
  });
  if (created.conflict) {
    throw new Error(
      `Unexpected conflict creating contact: ${JSON.stringify(created)}`,
    );
  }
  const contactId = created.contactId;
  if (typeof contactId !== "string" || !contactId.length) {
    throw new Error("create did not return contactId");
  }

  const rows = convexRun("contacts:listForTable", { includeDemo: false });
  if (!Array.isArray(rows)) {
    throw new Error("listForTable did not return an array");
  }
  const found = rows.find((r) => r._id === contactId);
  if (!found) {
    throw new Error(
      `New contact ${contactId} not visible in listForTable (${rows.length} rows)`,
    );
  }
  if (found.displayName !== displayName || found.email !== email) {
    throw new Error(
      `Row mismatch: got ${JSON.stringify({ displayName: found.displayName, email: found.email })}`,
    );
  }

  const detail = convexRun("contacts:detail", { contactId });
  if (!detail?.contact) {
    throw new Error("detail returned no contact");
  }
  if (detail.contact.displayName !== displayName) {
    throw new Error("detail displayName mismatch");
  }

  const captured = convexRun("dashboard:recentCapturedData", {});
  if (!Array.isArray(captured)) {
    throw new Error("recentCapturedData must return an array");
  }

  const customers = convexRun("customers:listForTable", {
    includeDemo: false,
  });
  if (!Array.isArray(customers)) {
    throw new Error("customers.listForTable must return an array");
  }

  convexRun("contacts:archive", { contactId });

  const afterArchive = convexRun("contacts:listForTable", {
    includeDemo: false,
  });
  if (afterArchive.some((r) => r._id === contactId)) {
    throw new Error("Archived contact should not appear in default listForTable");
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        message: "CRM Convex E2E passed (create, list, detail, feeds, archive).",
        contactId,
        customersCount: customers.length,
        capturedSampleSize: captured.length,
      },
      null,
      2,
    ),
  );
}

main();
