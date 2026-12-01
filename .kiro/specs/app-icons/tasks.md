# Implementation Plan

- [x] 1. Add the supplied artwork as `assets/icons/source/reader.png` and `assets/icons/source/agent.png`.
- [x] 2. `scripts/icons.py`: decode, find tile, mask corners, box-filter resize, pad 128, encode. `npm run icons` runs it. _Requirements: 3, 4, 5, 7_
- [x] 3. Generate `reader/icons/` and `agent/icons/` at 16, 24, 32, 48, 128. Look at each output. _Requirements: 1, 2_
- [x] 4. Manifests: `icons` and `action.default_icon`. _Requirements: 2, 10_
- [x] 5. `build.mjs` manifest refs include icons; check `package.mjs` zips them. _Requirements: 8_
- [x] 6. `tests/icons.test.mjs`. _Requirements: 9_
- [x] 7. Docs: installation (no more puzzle piece), docs/DECISIONS.md. Run `npm test`.
