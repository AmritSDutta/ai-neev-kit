# Implementation Plan

Example tests with fakes for storage, `chrome`, and the DOM, run with `node --test`. No new dependencies or permissions.

- [x] 1. Compact header cluster
  - [x] 1.1 `theme.css`: `.header-cluster`, `.icon-button`, `select.compact`, `.visually-hidden`, pressed state.
  - [x] 1.2 Reader and agent `sidebar.html`: Pause, 🎨 Theme, ⚙ Settings, in that order. Agent Settings leaves the actions row.
  - [x] 1.3 Tests: order, labels, tooltips, `aria-*`, no images, no inline styles.
  - _Requirements: 1.1–1.7_

- [x] 2. Pause state and button
  - [x] 2.1 `shared/ui/pause-store.js` on `storage.session`; `shared/ui/pause-button.js`.
  - [x] 2.2 Tests: per tab, per app, survives a new store instance, `forget`, change events, button states.
  - _Requirements: 2.1–2.4, 2.6_

- [x] 3. Reader
  - [x] 3.1 No reads while paused (all paths), paused prompt, no routing, no page host in the egress guard, Page context `Paused`.
  - [x] 3.2 Pause cancels the turn and approvals, hides the banner; Resume reads again.
  - [x] 3.3 Tests, including a bug-style check that no `executeScript` runs on a paused tab.
  - _Requirements: 2.5, 3.1–3.6, 6_

- [x] 4. Agent
  - [x] 4.1 No scan, no page tools, guarded and manual execution refused, paused tools notice.
  - [x] 4.2 Badge `⏸` in `background.js`.
  - [x] 4.3 Pause cancels the turn and approvals, hides the banner; Resume rescans.
  - [x] 4.4 Tests.
  - _Requirements: 2.5, 4.1–4.5, 6_

- [x] 5. Paused notice with Clear chat, in both panels. Tests. _Requirements: 5_

- [x] 6. Docs and checkpoint
  - [x] 6.1 Both side-panel pages, both user manuals (header icons, Pause, limits), `docs/DECISIONS.md`.
  - [x] 6.2 `npm test`. Build and `npm run check` need esbuild.
