# Tasks

- [ ] 1. Re-read `reader/manifest.json`, `reader/sidebar.html`, `reader/options.html`, `reader/options.js`, and `shared/ui/access-banner.js` to confirm the current strings in `bugfix.md`'s table against the live code, and read `reader/app.css`'s header rule (and the agent's equivalent in `agent/app.css`) for the width/wrap note in `design.md`.
- [ ] 2. Write/confirm the failing tests first (the three files in `design.md`'s test list) asserting `Site Reader Assistant` / `Site Reader Assistant settings`; confirm they fail against unfixed code with the old strings.
- [ ] 3. Make the seven string changes in the Code Changes table. Re-run the tests from task 2.
- [ ] 4. Search once more (`ai-neev-kit reader`, `>Reader<`, `"Reader"`, `'Reader'`, `The Reader`) across `reader/` and `tests/*.test.mjs` to confirm no sixth occurrence was missed.
- [ ] 5. Run the full suite (`npm test`), confirm no unrelated assertion changed, and that `agent/`'s six equivalent surfaces are untouched.
- [ ] 6. Open the PR. Note in the description that documentation prose (`docs/reader/*`, `USER_MANUAL_READER.md`, `README.md`) still says "the reader"/"Reader" in running text and was left out on purpose, as a possible separate follow-up.
