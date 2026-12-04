// Zips each built app into dist-packages/<app>-v<version>.zip with manifest.json at the root.
// Uses a small built-in zip writer so the repo needs no runtime dependency.
// Usage: node scripts/package.mjs (run `npm run build` first, or use `npm run package`)
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateRawSync } from "node:zlib";
import { APPS } from "./build.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** entries: [{ name: "dir/file.txt", data: Buffer }]. Returns a zip Buffer. Output is deterministic. */
export function createZip(entries) {
  const DOS_TIME = 0;
  const DOS_DATE = (1 << 5) | 1; // 1980-01-01
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const compressed = deflateRawSync(data);
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

export function collectFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...collectFiles(full, base));
    else out.push({ name: full.slice(base.length + 1).replaceAll("\\", "/"), data: readFileSync(full) });
  }
  return out;
}

/** Files every zip carries at its root, so the licence, the terms and the third-party notices travel with each download. */
export const LEGAL_FILES = Object.freeze(["LICENSE", "PRIVACY_AND_TERMS.md", "THIRD_PARTY_NOTICES.md"]);

/** The legal files from the repository root, as zip entries. Throws when one is missing: a zip must not ship without them. */
export function legalFiles(root = ROOT) {
  return LEGAL_FILES.map((name) => {
    const full = join(root, name);
    if (!existsSync(full)) throw new Error(`${name} is missing from the repository root, and every zip must carry it.`);
    return { name, data: readFileSync(full) };
  });
}

export function packageApps({ root = ROOT, log = console.log } = {}) {
  const outDir = join(root, "dist-packages");
  const written = [];
  for (const app of Object.keys(APPS)) {
    const appDir = join(root, app);
    const manifestPath = join(appDir, "manifest.json");
    if (!existsSync(manifestPath)) {
      log(`${app}: no manifest.json yet, skipped (see docs/DECISIONS.md)`);
      continue;
    }
    const { version } = JSON.parse(readFileSync(manifestPath, "utf8"));
    const legal = legalFiles(root);
    const files = collectFiles(appDir);
    for (const { name } of legal) {
      if (files.some((f) => f.name === name)) throw new Error(`${app} already has a file named ${name}, which the zip adds at its root.`);
    }
    files.push(...legal);
    mkdirSync(outDir, { recursive: true });
    const target = join(outDir, `${app}-v${version}.zip`);
    writeFileSync(target, createZip(files));
    log(`${app}: wrote ${target} (${files.length} files)`);
    written.push(target);
  }
  return written;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  packageApps();
}
