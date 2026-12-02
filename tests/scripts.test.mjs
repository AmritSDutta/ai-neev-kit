import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { build, manifestRefs, missingRefs, htmlRefs, EXTRA_PAGES } from "../scripts/build.mjs";
import { check } from "../scripts/check.mjs";
import { createZip, crc32 } from "../scripts/package.mjs";

function tempRepo() {
  const root = mkdtempSync(join(tmpdir(), "neev-"));
  mkdirSync(join(root, ".kiro"));
  writeFileSync(join(root, "LICENSE"), "MIT");
  return root;
}

const MANIFEST = {
  manifest_version: 3,
  name: "t",
  version: "1.0.0",
  background: { service_worker: "dist/background.js" },
  side_panel: { default_path: "sidebar.html" },
  content_scripts: [{ matches: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*", "http://[::1]/*"], js: ["dist/content.js"] }],
  icons: { 16: "icons/icon-16.png", 128: "icons/icon-128.png" },
  action: { default_icon: { 16: "icons/icon-16.png", 24: "icons/icon-24.png" } },
};

/** Creates the icon files MANIFEST points at, so only the files a test leaves out are reported missing. */
function writeIcons(appDir) {
  mkdirSync(join(appDir, "icons"), { recursive: true });
  for (const size of [16, 24, 128]) writeFileSync(join(appDir, "icons", `icon-${size}.png`), "");
}

test("manifestRefs lists every referenced path", () => {
  assert.deepEqual(manifestRefs(MANIFEST).sort(), ["dist/background.js", "dist/content.js", "icons/icon-128.png", "icons/icon-16.png", "icons/icon-24.png", "sidebar.html"]);
});

test("missingRefs reports dist files that do not exist, including HTML script tags", () => {
  const root = tempRepo();
  mkdirSync(join(root, "agent", "dist"), { recursive: true });
  writeFileSync(join(root, "agent", "manifest.json"), JSON.stringify(MANIFEST));
  writeIcons(join(root, "agent"));
  writeFileSync(join(root, "agent", "sidebar.html"), '<script src="dist/sidebar.js"></script>');
  writeFileSync(join(root, "agent", "dist", "background.js"), "");
  const missing = missingRefs(join(root, "agent")).sort();
  assert.deepEqual(missing, ["dist/content.js", "dist/sidebar.js"]);
  rmSync(root, { recursive: true });
});

test("a page the app opens itself, though its manifest does not list it, has its references checked too", () => {
  assert.deepEqual(EXTRA_PAGES, { reader: ["ontology.html"] });
  const root = tempRepo();
  mkdirSync(join(root, "reader", "dist"), { recursive: true });
  mkdirSync(join(root, "agent", "dist"), { recursive: true });
  const page = '<link rel="stylesheet" href="ontology.css" /><script src="dist/ontology.js"></script>';
  writeFileSync(join(root, "reader", "ontology.html"), page);
  writeFileSync(join(root, "agent", "ontology.html"), page); // only the reader has an extra page
  writeFileSync(join(root, "reader", "manifest.json"), JSON.stringify(MANIFEST));
  writeFileSync(join(root, "agent", "manifest.json"), JSON.stringify(MANIFEST));
  assert.deepEqual(htmlRefs(join(root, "reader"), MANIFEST).sort(), ["dist/ontology.js", "ontology.css"]);
  assert.deepEqual(htmlRefs(join(root, "agent"), MANIFEST), []);
  writeIcons(join(root, "reader"));
  writeFileSync(join(root, "reader", "sidebar.html"), "<html></html>");
  writeFileSync(join(root, "reader", "dist", "background.js"), "");
  writeFileSync(join(root, "reader", "dist", "content.js"), "");
  assert.deepEqual(missingRefs(join(root, "reader")).sort(), ["dist/ontology.js", "ontology.css"]);
  writeFileSync(join(root, "reader", "ontology.css"), "");
  writeFileSync(join(root, "reader", "dist", "ontology.js"), "");
  assert.deepEqual(missingRefs(join(root, "reader")), []);
  rmSync(root, { recursive: true });
});

test("build fails when a manifest references a file that is not built", async () => {
  const root = tempRepo();
  mkdirSync(join(root, "reader"));
  writeFileSync(join(root, "reader", "manifest.json"), JSON.stringify(MANIFEST));
  const ok = await build({ root, log: () => {} });
  assert.equal(ok, false);
  rmSync(root, { recursive: true });
});

test("build succeeds and bundles entries when every reference exists", async () => {
  const root = tempRepo();
  mkdirSync(join(root, "reader"));
  const manifest = { ...MANIFEST, content_scripts: [] };
  writeFileSync(join(root, "reader", "manifest.json"), JSON.stringify(manifest));
  writeIcons(join(root, "reader"));
  writeFileSync(join(root, "reader", "background.js"), "export const x = 1; console.log(x);");
  writeFileSync(join(root, "reader", "sidebar.html"), "<html></html>");
  const ok = await build({ root, log: () => {} });
  assert.equal(ok, true);
  rmSync(root, { recursive: true });
});

test("build skips apps that have no manifest yet", async () => {
  const root = tempRepo();
  assert.equal(await build({ root, log: () => {} }), true);
  rmSync(root, { recursive: true });
});

test("check flags .env files, chrome.* in shared/, and a non-MV3 manifest", () => {
  const root = tempRepo();
  writeFileSync(join(root, ".env"), "KEY=1");
  mkdirSync(join(root, "shared", "webmcp"), { recursive: true });
  writeFileSync(join(root, "shared", "webmcp", "x.js"), "const a = chrome.runtime;\n");
  mkdirSync(join(root, "agent"));
  writeFileSync(join(root, "agent", "manifest.json"), JSON.stringify({ ...MANIFEST, manifest_version: 2 }));
  const { problems } = check(root);
  const text = problems.join("\n");
  assert.match(text, /env file must not be committed: \.env/);
  assert.match(text, /shared\/webmcp\/x\.js:1: chrome\.\* is not allowed/);
  assert.match(text, /manifest_version must be 3/);
  rmSync(root, { recursive: true });
});

test("check passes on a clean skeleton and flags a missing LICENSE and .kiro", () => {
  const root = tempRepo();
  assert.deepEqual(check(root).problems, []);
  rmSync(join(root, "LICENSE"));
  rmSync(join(root, ".kiro"), { recursive: true });
  const text = check(root).problems.join("\n");
  assert.match(text, /LICENSE does not exist/);
  assert.match(text, /\.kiro\/ does not exist/);
  rmSync(root, { recursive: true });
});

test("crc32 matches the known check value", () => {
  assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
});

test("createZip writes a readable archive with manifest.json at the root", () => {
  const files = [
    { name: "manifest.json", data: Buffer.from('{"a":1}') },
    { name: "dist/background.js", data: Buffer.from("console.log(1);".repeat(50)) },
  ];
  const zip = createZip(files);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const eocd = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocd), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocd + 10), 2);
  // Walk the central directory and inflate each entry to prove the data round-trips.
  let p = zip.readUInt32LE(eocd + 16);
  const names = [];
  for (let i = 0; i < 2; i++) {
    assert.equal(zip.readUInt32LE(p), 0x02014b50);
    const csize = zip.readUInt32LE(p + 20);
    const nlen = zip.readUInt16LE(p + 28);
    const lho = zip.readUInt32LE(p + 42);
    names.push(zip.subarray(p + 46, p + 46 + nlen).toString());
    const lnlen = zip.readUInt16LE(lho + 26);
    const start = lho + 30 + lnlen;
    const data = inflateRawSync(zip.subarray(start, start + csize));
    assert.deepEqual(data, files[i].data);
    p += 46 + nlen;
  }
  assert.deepEqual(names, ["manifest.json", "dist/background.js"]);
});
