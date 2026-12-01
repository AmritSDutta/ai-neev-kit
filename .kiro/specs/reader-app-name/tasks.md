# Tasks

- [x] 1. Re-read `reader/manifest.json`, `reader/sidebar.html`, `reader/options.html`, `reader/options.js`, and `shared/ui/access-banner.js`; all seven current strings matched `bugfix.md`'s table exactly. Checked `reader/app.css`'s `.reader-bar`/`.reader-bar h1` rules against `agent/app.css`'s equivalents: the header already uses `flex-wrap: wrap` with no fixed width or `nowrap` on `h1`, and `#status` already drops to its own row (`flex-basis: 100%; order: 1`). No CSS change needed for the longer name.
- [x] 2. Updated the three existing test files to assert `Site Reader Assistant` / `Site Reader Assistant settings` at the exact locations named; confirmed all 4 affected tests failed against unfixed code first.
- [x] 3. Made the seven string changes in the Code Changes table. All 4 previously-failing tests now pass (58/58 across the three files).
- [x] 4. Searched again for `ai-neev-kit reader`, `>Reader<`, `"Reader"`, `'Reader'`, `The Reader` across `reader/` and `tests/*.test.mjs`. Found only 2 remaining hits, both in `tests/access-banner.test.mjs`, both arbitrary fixture *input* text passed to the lower-level `pageBannerInPage` drawing function (not assertions on `accessBannerText`'s real output) — out of scope per the design's exact test-location list, left unchanged.
- [x] 5. Full suite: 727/729 (the 2 failures are the pre-existing sandbox-only ones needing `esbuild`/`dist/`, unrelated). `git diff agent/` is empty, confirming the agent's six surfaces are untouched. Only 8 files changed, 11/11 lines.
- [ ] 6. Open the PR.
