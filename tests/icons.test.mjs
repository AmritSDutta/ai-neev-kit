// The app icons: every size Chrome expects, valid RGBA PNGs with transparent corners, referenced by each manifest.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const path = (p) => new URL(`../${p}`, import.meta.url);
const SIZES = [16, 24, 32, 48, 128];

/** Width, height, color type, and an alpha lookup for an 8-bit RGBA PNG written with filter type 0. */
function readPng(file) {
  const d = readFileSync(path(file));
  assert.deepEqual([...d.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${file} is a PNG`);
  const width = d.readUInt32BE(16), height = d.readUInt32BE(20), depth = d[24], color = d[25];
  let pos = 8;
  const idat = [];
  while (pos < d.length) {
    const len = d.readUInt32BE(pos);
    const kind = d.toString("latin1", pos + 4, pos + 8);
    if (kind === "IDAT") idat.push(d.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4 + 1;
  return { width, height, depth, color, filter: (y) => raw[y * stride], alpha: (x, y) => raw[y * stride + 1 + x * 4 + 3] };
}

for (const app of ["reader", "agent"]) {
  test(`${app}: icons at 16, 24, 32, 48, and 128 px, RGBA, transparent outside the rounded tile`, () => {
    for (const size of SIZES) {
      const file = `${app}/icons/icon-${size}.png`;
      assert.ok(existsSync(path(file)), `${file} exists`);
      const png = readPng(file);
      assert.equal(png.width, size, file);
      assert.equal(png.height, size, file);
      assert.equal(png.depth, 8, file);
      assert.equal(png.color, 6, `${file} has an alpha channel`);
      for (let y = 0; y < size; y++) assert.equal(png.filter(y), 0, `${file} row ${y} filter`);
      for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) assert.equal(png.alpha(x, y), 0, `${file} corner ${x},${y}`);
      assert.equal(png.alpha(size >> 1, size >> 1), 255, `${file} center is opaque`);
    }
  });

  test(`${app}: the 128 px icon is a 96 px tile with 16 px of transparent padding`, () => {
    const png = readPng(`${app}/icons/icon-128.png`);
    for (let i = 0; i < 128; i++) {
      for (const [x, y] of [[i, 0], [i, 15], [0, i], [15, i], [i, 112], [112, i], [i, 127], [127, i]]) {
        assert.equal(png.alpha(x, y), 0, `padding at ${x},${y}`);
      }
    }
    assert.equal(png.alpha(64, 16), 255, "the tile starts at 16 px");
    assert.equal(png.alpha(16, 64), 255);
    assert.equal(png.alpha(64, 111), 255, "and ends at 111 px");
    assert.equal(png.alpha(111, 64), 255);
  });

  test(`${app}: the manifest lists the icons for Chrome and the toolbar button`, () => {
    const m = JSON.parse(readFileSync(path(`${app}/manifest.json`), "utf8"));
    assert.deepEqual(m.icons, { 16: "icons/icon-16.png", 32: "icons/icon-32.png", 48: "icons/icon-48.png", 128: "icons/icon-128.png" });
    assert.deepEqual(m.action.default_icon, { 16: "icons/icon-16.png", 24: "icons/icon-24.png", 32: "icons/icon-32.png" });
    assert.equal(m.action.default_title, app === "agent" ? "WebMCP Explorer" : "Site Reader Assistant");
    for (const p of [...Object.values(m.icons), ...Object.values(m.action.default_icon)]) assert.ok(existsSync(path(`${app}/${p}`)), p);
  });
}

test("the source artwork and the generator are in the repository", () => {
  for (const app of ["reader", "agent"]) {
    const src = readPng(`assets/icons/source/${app}.png`);
    assert.ok(src.width >= 128 && src.height >= 128, `${app} source is large enough`);
  }
  const script = readFileSync(path("scripts/icons.py"), "utf8");
  assert.ok(!/^\s*(import|from)\s+(PIL|numpy|cv2)/m.test(script), "standard library only");
  assert.match(script, /FULL_SIZES = \(16, 24, 32, 48\)/);
  assert.match(script, /LARGE_TILE = 96/);
});
