// Static repository checks. Usage: node scripts/check.mjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { APPS, missingRefs } from "./build.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set([".git", "node_modules", "dist-packages"]);

function walk(dir, visit) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full, visit);
    } else visit(full, name);
  }
}

/** Returns an array of problem strings. Empty means everything passed. */
export function check(root = ROOT) {
  const problems = [];
  const notes = [];

  for (const app of Object.keys(APPS)) {
    const appDir = join(root, app);
    const manifestPath = join(appDir, "manifest.json");
    if (!existsSync(manifestPath)) {
      notes.push(`${app}: no manifest.json yet, skipped (see docs/DECISIONS.md)`);
      continue;
    }
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    } catch (e) {
      problems.push(`${app}/manifest.json is not valid JSON: ${e.message}`);
      continue;
    }
    if (manifest.manifest_version !== 3) problems.push(`${app}/manifest.json: manifest_version must be 3`);
    for (const key of ["name", "version"]) {
      if (!manifest[key]) problems.push(`${app}/manifest.json: missing "${key}"`);
    }
    for (const ref of missingRefs(appDir)) problems.push(`${app}: referenced file does not exist: ${ref}`);
  }

  if (!existsSync(join(root, ".kiro"))) problems.push(".kiro/ does not exist");
  if (!existsSync(join(root, "LICENSE"))) problems.push("LICENSE does not exist");

  walk(root, (full, name) => {
    const rel = relative(root, full).replaceAll("\\", "/");
    if (/^\.env(\..*)?$/.test(name)) problems.push(`env file must not be committed: ${rel}`);
    if (rel.startsWith("shared/") && /\.(js|mjs)$/.test(name)) {
      const lines = readFileSync(full, "utf8").split(/\r?\n/);
      lines.forEach((line, i) => {
        if (/\bchrome\.[A-Za-z_]/.test(line)) problems.push(`${rel}:${i + 1}: chrome.* is not allowed in shared/`);
      });
    }
  });

  return { problems, notes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { problems, notes } = check();
  for (const n of notes) console.log(`note: ${n}`);
  if (problems.length) {
    for (const p of problems) console.error(`FAIL: ${p}`);
    process.exit(1);
  }
  console.log("check passed");
}
