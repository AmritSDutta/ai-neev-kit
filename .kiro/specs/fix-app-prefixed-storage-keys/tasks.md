# Tasks

- [ ] 1. (Later, by the user) Confirm the cause of the lost settings with the two-tab step in `bugfix.md`, and record the result in `design.md`.
- [x] 2. `shared/data/storage-names.js`: `STORAGE_APPS`, `storedName`, `settingName`. Tests.
- [x] 3. Settings store: required `app`, prefixed reads, writes and change events. `reader/store.js` and `agent/store.js` pass their app. Tests, including two apps in one fake area.
- [x] 4. The other stored names: notes, Topics draft, paused tabs, tool check result. Search for any other `chrome.storage` name and add it. Tests, including the source walk.
- [ ] 5. (Waits for task 1) If task 1 confirms the cause: the options page saves only changed settings and refreshes untouched fields when settings change elsewhere. Tests.
- [x] 6. Docs: stored names with the prefix, "keys must be entered again once", the honest note that each extension's storage was already private, `DECISIONS.md`, both manuals, steering.
- [x] 7. Verify in headless Chromium with both apps' options pages (2.9), run `npm test` (only the 5 known sandbox failures allowed), commit, push, open the PR.
