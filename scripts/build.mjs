// Bundles each app's entry points into <app>/dist and verifies manifest references.
// Usage: node scripts/build.mjs
import { build as esbuild } from "esbuild";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const APPS = {
  agent: ["background", "content", "injected", "sidebar", "options"],
  reader: ["background", "sidebar", "options", "ontology"],
  tictactoe: ["background", "sidebar"],
};

// Pages an app opens itself, which its manifest does not list. Their script and stylesheet references are checked too.
export const EXTRA_PAGES = { reader: ["ontology.html"] };

// Concatenated in this order into dist/theme.css. Missing files are skipped.
const CSS_PARTS = ["shared/ui/theme.css", "shared/ui/chat.css", "shared/ui/settings.css", "shared/ui/approval.css"];

/** Paths a manifest points at, relative to the app folder. */
export function manifestRefs(manifest) {
  const refs = new Set();
  const add = (p) => typeof p === "string" && p && refs.add(p);
  add(manifest.background?.service_worker);
  add(manifest.side_panel?.default_path);
  add(manifest.options_ui?.page);
  add(manifest.action?.default_popup);
  for (const p of Object.values(manifest.icons ?? {})) add(p);
  for (const p of Object.values(manifest.action?.default_icon ?? {})) add(p);
  for (const cs of manifest.content_scripts ?? []) {
    for (const p of cs.js ?? []) add(p);
    for (const p of cs.css ?? []) add(p);
  }
  return [...refs];
}

/** dist/ files that an app's HTML pages load via src= or href=. */
export function htmlRefs(appDir, manifest) {
  const refs = new Set();
  const pages = [manifest.side_panel?.default_path, manifest.options_ui?.page, ...(EXTRA_PAGES[basename(appDir)] ?? [])].filter(Boolean);
  for (const page of pages) {
    const file = join(appDir, page);
    if (!existsSync(file)) continue;
    const html = readFileSync(file, "utf8");
    for (const m of html.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)) {
      if (!/^[a-z][a-z0-9+.-]*:/i.test(m[1]) && !m[1].startsWith("//")) refs.add(m[1].replace(/^\.?\//, ""));
    }
  }
  return [...refs];
}

/** Returns the list of referenced files that do not exist. */
export function missingRefs(appDir) {
  const manifestPath = join(appDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const all = [...manifestRefs(manifest), ...htmlRefs(appDir, manifest)];
  return all.filter((ref) => !existsSync(join(appDir, ref)));
}

export function buildCss(root = ROOT) {
  return CSS_PARTS.map((p) => join(root, p))
    .filter(existsSync)
    .map((p) => readFileSync(p, "utf8"))
    .join("\n");
}

export async function buildApp(root, app, entries, log = console.log) {
  const appDir = join(root, app);
  const dist = join(appDir, "dist");
  mkdirSync(dist, { recursive: true });

  const entryPoints = [];
  for (const name of entries) {
    const file = join(appDir, `${name}.js`);
    if (existsSync(file)) entryPoints.push({ in: file, out: name });
    else log(`  ${app}: ${name}.js not found, skipped`);
  }
  if (entryPoints.length) {
    await esbuild({
      entryPoints,
      outdir: dist,
      bundle: true,
      format: "iife",
      target: "chrome116",
      sourcemap: false,
      minify: false,
      logLevel: "warning",
    });
  }

  const css = buildCss(root);
  if (css) writeFileSync(join(dist, "theme.css"), css);
  else log(`  ${app}: no shared theme CSS yet, theme.css not written`);
  return entryPoints.length;
}

export async function build({ root = ROOT, log = console.log } = {}) {
  let failed = false;
  for (const [app, entries] of Object.entries(APPS)) {
    const appDir = join(root, app);
    if (!existsSync(join(appDir, "manifest.json"))) {
      log(`${app}: no manifest.json yet, skipped (see docs/DECISIONS.md)`);
      continue;
    }
    log(`${app}: building`);
    const count = await buildApp(root, app, entries, log);
    log(`  ${app}: bundled ${count} entries`);
    const missing = missingRefs(appDir);
    if (missing.length) {
      failed = true;
      log(`  ${app}: manifest or HTML references missing files: ${missing.join(", ")}`);
    }
  }
  return !failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  build().then(
    (ok) => process.exit(ok ? 0 : 1),
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
}
