# Implementation Plan

Example tests with fakes for `chrome` and storage, run with `node --test`. No new dependencies.

- [x] 1. Options tab helper
  - [x] 1.1 Add `shared/ui/options-tab.js` with `open`, `isOptionsTab`, `forget` as in the design.
  - [x] 1.2 Tests: open focuses an existing tab or creates one, a hash is passed through, an activation during `open` is recognized, an unrelated tab is not.
  - _Requirements: 2.1, 2.3_

- [x] 2. Keep the conversation when the options tab is activated
  - [x] 2.1 Agent and reader side panels: Settings uses `open()`, `onActivated` skips options tabs, the latest activation wins, `onRemoved` forgets.
  - [x] 2.2 Test the activation filter with a fake `chrome` (preservation: a page tab still clears).
  - _Requirements: 2.1, 2.2, 3.1, 3.2_

- [x] 3. Notes store and view
  - [x] 3.1 `count`, `listAll`, `remove`, `clear` in `reader/notes.js`. Delete buttons and `notesButtonLabel` in `reader/notes-view.js`.
  - [x] 3.2 Tests for each, including `textContent` only.
  - _Requirements: 2.4, 2.6, 3.3_

- [x] 4. Notes UI
  - [x] 4.1 Side panel: `Saved notes (N)` button that opens `options.html#notes`, kept current.
  - [x] 4.2 Settings page: `#notes` section at the bottom with the list, Delete, and `Clear all notes`.
  - _Requirements: 2.4, 2.5, 2.6_

- [x] 5. Docs and checkpoint
  - [x] 5.1 Update `docs/reader/notes.mdx`, `docs/reader/side-panel.mdx`, `docs/agent/side-panel.mdx`, `docs/DECISIONS.md`.
  - [x] 5.2 Run `npm test`. Build and `npm run check` need esbuild.
