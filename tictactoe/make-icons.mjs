// Writes icons/icon-<size>.png: a tic-tac-toe grid with an X and an O. Run once: node tictactoe/make-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "icons");
const BG = [30, 34, 48, 255];
const GRID = [190, 198, 220, 255];
const XCOL = [120, 200, 255, 255];
const OCOL = [255, 190, 110, 255];

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (const byte of buf) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function draw(size) {
  const px = Array.from({ length: size * size }, () => BG);
  const t = Math.max(1, Math.round(size / 24)); // line half width
  const dist = (x, y, x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const u = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - (x1 + u * dx), y - (y1 + u * dy));
  };
  const third = size / 3;
  const m = size * 0.1;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      const set = (c) => { px[y * size + x] = c; };
      for (const g of [third, 2 * third]) {
        if (Math.abs(cx - g) <= t && cy > m && cy < size - m) set(GRID);
        if (Math.abs(cy - g) <= t && cx > m && cx < size - m) set(GRID);
      }
      // X in the top-left cell, O in the centre cell
      const p = third * 0.22;
      if (dist(cx, cy, p, p, third - p, third - p) <= t * 1.2 || dist(cx, cy, third - p, p, p, third - p) <= t * 1.2) set(XCOL);
      const r = third / 2 - p;
      if (Math.abs(Math.hypot(cx - size / 2, cy - size / 2) - r) <= t * 1.2) set(OCOL);
    }
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x += 1) Buffer.from(px[y * size + x]).copy(raw, y * (size * 4 + 1) + 1 + x * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync(OUT, { recursive: true });
for (const size of [16, 24, 32, 48, 128]) writeFileSync(join(OUT, `icon-${size}.png`), draw(size));
console.log("icons written");
