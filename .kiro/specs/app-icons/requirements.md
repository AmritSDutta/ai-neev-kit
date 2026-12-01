# Requirements: App icons

## Introduction

Both extensions use Chrome's default puzzle-piece icon today: neither manifest has `icons` or `action.default_icon`. The maintainer supplied one artwork per app:

- **Reader:** an orange rounded tile with an open dark book and a white "R".
- **Agent:** a white rounded tile with a dark robot head whose right eye is a gear.

Each app gets the full icon set Chrome expects, generated from its artwork.

## Requirements

1. Each app SHALL ship PNG icons at **16, 32, 48, and 128 px** in `<app>/icons/icon-<size>.png`. Chrome uses 16 for the favicon of extension pages and the context menu, 32 on high-DPI toolbars and Windows, 48 on the extensions page, and 128 at install and in the Web Store.
2. Each manifest SHALL list them under `icons` (`16`, `32`, `48`, `128`) and under `action.default_icon` (`16`, `24`, `32`). The toolbar icon SHALL also ship at **24 px**.
3. The artwork SHALL be cropped to the rounded tile. The pixels outside the tile, which are the light background and drop shadow in the source images, SHALL be transparent.
4. The 128 px icon SHALL follow Chrome's guidance: the tile is 96 × 96 px, centered, with 16 px of transparent padding on each side. Smaller sizes SHALL use the tile at full size, because padding there makes the icon too small to read.
5. Downscaling SHALL average source pixels (box filter), so edges stay smooth and thin strokes do not vanish.
6. The original artwork SHALL be kept in the repository under `assets/icons/source/` (`reader.png`, `agent.png`), so the set can be regenerated.
7. A script, `scripts/icons.mjs` or `scripts/icons.py`, SHALL regenerate every size from the sources with no third-party packages. It SHALL refuse a source that is not a PNG or is smaller than 128 px.
8. `npm run build` and `npm run package` SHALL include `icons/` in each app's output. The existing manifest-reference checks SHALL cover the new paths, so a missing icon fails the build.
9. Tests SHALL check that every size exists, is a valid PNG of exactly that size with an alpha channel, has transparent corners, and is referenced by the manifest.
10. Nothing else in the manifests SHALL change. No new permissions.
