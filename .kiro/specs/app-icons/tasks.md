# Implementation Plan

- [ ] 1. Add the supplied artwork as `assets/icons/source/reader.png` and `assets/icons/source/agent.png`. **Blocked: the files are not in the repository or the workspace yet.**
- [ ] 2. `scripts/icons.py`: decode, find tile, mask corners, box-filter resize, pad 128, encode. _Requirements: 3, 4, 5, 7_
- [ ] 3. Generate `reader/icons/` and `agent/icons/` at 16, 24, 32, 48, 128. Look at each output. _Requirements: 1, 2_
- [ ] 4. Manifests: `icons` and `action.default_icon`. _Requirements: 2, 10_
- [ ] 5. `build.mjs` manifest refs include icons; check `package.mjs` zips them. _Requirements: 8_
- [ ] 6. `tests/icons.test.mjs`. _Requirements: 9_
- [ ] 7. Docs: installation (no more puzzle piece), DECISIONS.md. Run `npm test`.
