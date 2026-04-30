import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const outName = "EXTERNAL_CODE_REVIEW_BUNDLE.md";
const outPath = path.join(root, outName);

const EXCLUDE_DIR_NAMES = new Set([
  "node_modules",
  ".next",
  ".git",
  "_generated",
  "dist",
  "build",
]);

const SKIP_FILES = new Set(["package-lock.json"]);

const ALLOW_EXT = new Set([
  ".ts",
  ".tsx",
  ".css",
  ".json",
  ".md",
  ".svg",
]);

function* walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (EXCLUDE_DIR_NAMES.has(e.name)) continue;
      yield* walk(full);
    } else {
      yield full;
    }
  }
}

function rel(p) {
  return path.relative(root, p).split(path.sep).join("/");
}

const roots = ["app", "components", "lib", "convex", "services"].map((r) =>
  path.join(root, r),
);

const rootFiles = [
  "package.json",
  "tsconfig.json",
  "next.config.ts",
  "next-env.d.ts",
  "components.json",
  "README.md",
  "AGENTS.md",
  "CLAUDE.md",
  ".env.example",
].map((f) => path.join(root, f));

const collected = new Map();

for (const f of rootFiles) {
  if (fs.existsSync(f)) collected.set(rel(f), f);
}

for (const base of roots) {
  if (!fs.existsSync(base)) continue;
  for (const full of walk(base)) {
    const r = rel(full);
    if (SKIP_FILES.has(path.basename(full))) continue;
    const ext = path.extname(full);
    if (!ALLOW_EXT.has(ext)) continue;
    collected.set(r, full);
  }
}

const sortedKeys = [...collected.keys()].sort((a, b) => a.localeCompare(b));

const header = `# Virtual Worker Platform — consolidated source (external code review)

_Auto-generated: ${new Date().toISOString()}_

**Excluded:** \`node_modules\` · \`.next\` · \`package-lock.json\` · \`convex/_generated\` · \`.git\` · other binary/assets not matched by extension filter.

**Included extensions:** ${[...ALLOW_EXT].join(", ")}

**Files:** ${sortedKeys.length}

`;

let body = header;

for (const key of sortedKeys) {
  const full = collected.get(key);
  let text;
  try {
    text = fs.readFileSync(full, "utf8");
  } catch {
    continue;
  }
  body += "\n\n````````````````````````````````````````````````````````````````````````\n";
  body += `## FILE: ${key}\n`;
  body += "````````````````````````````````````````````````````````````````````````\n\n";
  body += "```\n";
  body += text.replace(/\r\n/g, "\n");
  if (!text.endsWith("\n")) body += "\n";
  body += "```\n";
}

fs.writeFileSync(outPath, body, "utf8");
console.log("Wrote", outPath, "—", sortedKeys.length, "files,", body.length, "chars");
