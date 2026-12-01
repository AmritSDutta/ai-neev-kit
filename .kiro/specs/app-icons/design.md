# Design

## Sources

`assets/icons/source/reader.png` and `assets/icons/source/agent.png`, exactly as supplied. PNG only (8-bit RGB or RGBA). The supplied files are 868 × 841 (reader) and 903 × 861 (agent) RGBA on an opaque light background.

## Generator: `scripts/icons.py` (Python 3 standard library only)

No image library is available in the build sandbox (`pip install pillow` fails), so the script uses `zlib` and `struct`.

1. **Decode** the PNG: IHDR, IDAT chunks, inflate, undo the five row filters (None, Sub, Up, Average, Paeth). Supports 8-bit RGB and RGBA; others are refused.
2. **Find the tile.** The background is graded and the shadow spreads below the tile, and the agent's white tile is only a few levels brighter than the background at mid height, so a color threshold does not work. Instead the left, right, and top edges are the strongest color change in the outer 15% of the lines through the image's center. The bottom is hidden in the shadow, so it is set to make the tile square (both artworks are square tiles). A source with a transparent background uses its alpha instead.
3. **Square** the box around its center, using its larger side.
4. **Mask the corners.** Rounded-rectangle alpha mask with a corner radius of about 22% of the tile side (measured from the source tile's corner), anti-aliased over one pixel. Everything outside is alpha 0.
5. **Resize** with a box filter (area average, premultiplied alpha) to each size: 16, 24, 32, 48 at full tile, and 96 for the 128 canvas.
6. **Place** the 96 px tile at (16, 16) on a transparent 128 × 128 canvas.
7. **Encode** RGBA PNGs, filter type 0, deflate level 9.

Writes `reader/icons/icon-{16,24,32,48,128}.png` and `agent/icons/…`. Run with `npm run icons` (`python3 scripts/icons.py`; `--inspect` prints the tile it found). The large source is first box-filtered to 384 px so the pure-Python resize takes a few seconds. The outputs are committed, so builds do not need Python.

## Manifests

```json
"icons": { "16": "icons/icon-16.png", "32": "icons/icon-32.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" },
"action": { "default_title": "…", "default_icon": { "16": "icons/icon-16.png", "24": "icons/icon-24.png", "32": "icons/icon-32.png" } }
```

## Build and package

`scripts/build.mjs` `manifestRefs` gains `icons` and `action.default_icon` values, so the existing "every referenced file exists" check covers them. `scripts/package.mjs` already zips the app folder; check it includes `icons/`.

## Tests (`tests/icons.test.mjs`)

A tiny PNG reader in the test (IHDR plus the alpha of the corner pixels, via `zlib`) checks size, color type 6 (RGBA), transparent corners, and an opaque center for each file, and that each manifest points at all of them.

## Readability at 16 px

The Agent's gear eye and the Reader's book outline will be soft at 16 px. That is expected. If either is unreadable in Chrome's toolbar, a simplified 16 px variant can be added later.
