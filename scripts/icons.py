#!/usr/bin/env python3
"""Generate every Chrome icon size for both apps from the artwork in assets/icons/source/.

Python 3 standard library only (zlib, struct). No image packages are needed.

    python3 scripts/icons.py            # writes reader/icons/ and agent/icons/
    python3 scripts/icons.py --inspect  # prints what it found in each source

For each source it finds the rounded tile (the artwork is a tile on a light background with a soft shadow), squares
it, makes everything outside the rounded tile transparent, and box-filters it down to 16, 24, 32, and 48 px at full
size, and to a 96 px tile centered on a transparent 128 px canvas (Chrome's guidance for the 128 px icon).
"""

import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = {"reader": ROOT / "assets/icons/source/reader.png", "agent": ROOT / "assets/icons/source/agent.png"}
FULL_SIZES = (16, 24, 32, 48)
LARGE = 128
LARGE_TILE = 96
CORNER_RATIO = 0.22  # corner radius / tile side, matching the supplied artwork


# ---------------------------------------------------------------- PNG decode / encode

def read_png(path):
    data = Path(path).read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise SystemExit(f"{path}: not a PNG")
    pos, idat, ihdr = 8, [], None
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos:pos + 4])
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            ihdr = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat.append(body)
        elif kind == b"IEND":
            break
    width, height, depth, color, _, _, interlace = ihdr
    if depth != 8 or color not in (2, 6) or interlace:
        raise SystemExit(f"{path}: only 8-bit RGB or RGBA, non-interlaced PNG is supported")
    channels = 4 if color == 6 else 3
    if min(width, height) < LARGE:
        raise SystemExit(f"{path}: {width}x{height} is smaller than {LARGE} px")
    raw = zlib.decompress(b"".join(idat))
    stride = width * channels
    out = bytearray(width * height * 4)
    prev = bytearray(stride)
    i = 0
    for y in range(height):
        ftype = raw[i]
        i += 1
        row = bytearray(raw[i:i + stride])
        i += stride
        for x in range(stride):
            a = row[x - channels] if x >= channels else 0
            b = prev[x]
            c = prev[x - channels] if x >= channels else 0
            if ftype == 1:
                row[x] = (row[x] + a) & 255
            elif ftype == 2:
                row[x] = (row[x] + b) & 255
            elif ftype == 3:
                row[x] = (row[x] + ((a + b) >> 1)) & 255
            elif ftype == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                row[x] = (row[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        for x in range(width):
            s = x * channels
            d = (y * width + x) * 4
            out[d:d + 3] = row[s:s + 3]
            out[d + 3] = row[s + 3] if channels == 4 else 255
        prev = row
    return width, height, out


def write_png(path, size, rgba):
    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    rows = b"".join(b"\x00" + bytes(rgba[y * size * 4:(y + 1) * size * 4]) for y in range(size))
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_bytes(png)


# ---------------------------------------------------------------- tile detection

def find_tile(width, height, px):
    """Bounding box (x0, y0, x1, y1) of the rounded tile, plus the background color and whether it is transparent.

    The artwork is a near-square tile on a light, slightly graded background, with a soft shadow that spreads below
    it. Neither a fixed background color nor brightness separates the tile everywhere (the agent's white tile is only
    a few levels brighter than the background at mid height). What is reliable is the edge itself: the strongest color
    change near each side, on the lines through the middle of the image. The left, right, and top edges are found that
    way. The bottom is hidden in the shadow, so it is set to make the tile square.
    """
    def at(x, y):
        d = (y * width + x) * 4
        return px[d], px[d + 1], px[d + 2], px[d + 3]

    corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)]
    bg = tuple(sum(c[k] for c in corners) // 4 for k in range(4))
    transparent_bg = bg[3] < 32
    if transparent_bg:
        solid = [(x, y) for y in range(0, height, 2) for x in range(0, width, 2) if at(x, y)[3] > 200]
        xs, ys = [p[0] for p in solid], [p[1] for p in solid]
        return (min(xs), min(ys), max(xs), max(ys)), bg, True

    STEP = 4

    def edge(points):
        """Position of the strongest color change in the outer 15% of a scan line (from the outside in)."""
        limit = max(len(points) * 15 // 100, STEP + 1)
        best, where = -1, 0
        for i in range(limit - STEP):
            a, b = at(*points[i]), at(*points[i + STEP])
            jump = abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2])
            if jump > best:
                best, where = jump, i + STEP // 2
        return where

    cx, cy = width // 2, height // 2
    x0 = edge([(x, cy) for x in range(width)])
    x1 = width - 1 - edge([(x, cy) for x in range(width - 1, -1, -1)])
    y0 = edge([(cx, y) for y in range(height)])
    y1 = min(y0 + (x1 - x0), height - 1)
    return (x0, y0, x1, y1), bg, False


# ---------------------------------------------------------------- resampling and masking

def crop_square(width, height, px, box):
    x0, y0, x1, y1 = box
    side = max(x1 - x0 + 1, y1 - y0 + 1)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    sx, sy = round(cx - (side - 1) / 2), round(cy - (side - 1) / 2)
    out = bytearray(side * side * 4)
    for y in range(side):
        for x in range(side):
            u, v = min(max(sx + x, 0), width - 1), min(max(sy + y, 0), height - 1)
            s = (v * width + u) * 4
            d = (y * side + x) * 4
            out[d:d + 4] = px[s:s + 4]
    return side, out


def round_mask(side, px, ratio):
    """Alpha outside the rounded tile becomes 0, with about one source pixel of anti-aliasing at the curve."""
    r = side * ratio
    for y in range(side):
        for x in range(side):
            # distance outside the rounded rectangle, in pixels (negative inside)
            dx = max(r - (x + 0.5), 0, (x + 0.5) - (side - r))
            dy = max(r - (y + 0.5), 0, (y + 0.5) - (side - r))
            if dx == 0 or dy == 0:
                continue
            dist = (dx * dx + dy * dy) ** 0.5 - r
            cover = min(max(0.5 - dist, 0.0), 1.0)
            if cover < 1.0:
                d = (y * side + x) * 4 + 3
                px[d] = int(px[d] * cover + 0.5)
    return px


def box_resize(side, px, size):
    """Area-average downscale with premultiplied alpha."""
    out = bytearray(size * size * 4)
    scale = side / size
    for oy in range(size):
        y0, y1 = oy * scale, (oy + 1) * scale
        for ox in range(size):
            x0, x1 = ox * scale, (ox + 1) * scale
            acc = [0.0, 0.0, 0.0, 0.0]
            total = 0.0
            for sy in range(int(y0), min(int(y1 + 0.999999), side)):
                wy = min(y1, sy + 1) - max(y0, sy)
                if wy <= 0:
                    continue
                for sx in range(int(x0), min(int(x1 + 0.999999), side)):
                    wx = min(x1, sx + 1) - max(x0, sx)
                    if wx <= 0:
                        continue
                    w = wx * wy
                    s = (sy * side + sx) * 4
                    a = px[s + 3] / 255
                    acc[0] += px[s] * a * w
                    acc[1] += px[s + 1] * a * w
                    acc[2] += px[s + 2] * a * w
                    acc[3] += a * w
                    total += w
            d = (oy * size + ox) * 4
            alpha = acc[3] / total if total else 0
            if alpha > 0:
                out[d] = min(255, int(acc[0] / acc[3] + 0.5))
                out[d + 1] = min(255, int(acc[1] / acc[3] + 0.5))
                out[d + 2] = min(255, int(acc[2] / acc[3] + 0.5))
            out[d + 3] = min(255, int(alpha * 255 + 0.5))
    return out


def pad(tile_px, tile, canvas):
    out = bytearray(canvas * canvas * 4)
    off = (canvas - tile) // 2
    for y in range(tile):
        s = y * tile * 4
        d = ((y + off) * canvas + off) * 4
        out[d:d + tile * 4] = tile_px[s:s + tile * 4]
    return out


# ---------------------------------------------------------------- main

def main(argv):
    inspect = "--inspect" in argv
    for app, src in SOURCES.items():
        if not src.exists():
            raise SystemExit(f"missing {src.relative_to(ROOT)}")
        width, height, px = read_png(src)
        box, bg, transparent_bg = find_tile(width, height, px)
        if inspect:
            print(f"{app}: {width}x{height}, background {bg} ({'transparent' if transparent_bg else 'opaque'}), tile {box}")
            continue
        side, sq = crop_square(width, height, px, box)
        sq = round_mask(side, sq, CORNER_RATIO)
        # Downscale in two steps (to 4x the largest target first) to keep the pure-Python resize fast.
        work = 4 * LARGE_TILE
        if side > work:
            sq = box_resize(side, sq, work)
            side = work
        for size in FULL_SIZES:
            write_png(ROOT / app / "icons" / f"icon-{size}.png", size, box_resize(side, sq, size))
        write_png(ROOT / app / "icons" / f"icon-{LARGE}.png", LARGE, pad(box_resize(side, sq, LARGE_TILE), LARGE_TILE, LARGE))
        print(f"{app}: tile {box} -> {app}/icons/icon-{{{', '.join(str(s) for s in FULL_SIZES)}, {LARGE}}}.png")


if __name__ == "__main__":
    main(sys.argv[1:])
