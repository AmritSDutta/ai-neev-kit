// Builds this app: bundles background and sidebar into tictactoe/dist and checks the manifest and HTML references.
// scripts/build.mjs does not list this app, so `npm run build` skips it. Usage: node tictactoe/build.mjs
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp, missingRefs } from "../scripts/build.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const count = await buildApp(ROOT, "tictactoe", ["background", "sidebar"]);
console.log(`tictactoe: bundled ${count} entries`);
const missing = missingRefs(join(ROOT, "tictactoe"));
if (missing.length) {
  console.error(`tictactoe: manifest or HTML references missing files: ${missing.join(", ")}`);
  process.exit(1);
}
