# Tasks

- [ ] 1. `agent/tool-check/store.js`: `createToolCheckStore({ storage })` with `load`/`save`/`clear`, modeled on `reader/notes.js`. `tests/tool-check-store.test.mjs` with a fake storage area.
- [ ] 2. `agent/tool-check/view.js`: add `maxItems` to `reviewBody`, and `onOpenFull` to `renderCheckCard` (link text and wiring per design). Extend `tests/tool-check-ui.test.mjs`.
- [ ] 3. `agent/tool-check/controller.js`: accept `store` and `onOpenFull`; save a successful review after computing it, swallow save failures; forward `onOpenFull`. Extend `tests/tool-check-ui.test.mjs` to cover save-on-success-only.
- [ ] 4. `agent/tool-check/settings-section.js`: `mountToolCheckSection({ container, store, confirm })`, modeled on `reader/notes-section.js`, reusing `reviewBody` with no cap. New `tests/tool-check-settings-section.test.mjs`.
- [ ] 5. Wire `agent/sidebar.js` (`store`, `onOpenFull` via `optionsTabs.open(TOOL_CHECK_HASH)`), `agent/options.html` (`#tool-check` section), `agent/options.js` (mount + `chrome.storage.onChanged` refresh, same four-line shape as `reader/options.js`). Extend `tests/agent.test.mjs`.
- [ ] 6. CSS additions in `agent/tool-check/tool-check.css` for `.tool-check-section` and the link button, using existing theme variables only.
- [ ] 7. Docs: `docs/agent/tool-check.mdx`, `docs/agent/settings.mdx`, `USER_MANUAL_AGENT.md`, `docs/DECISIONS.md`, `docs/limits.mdx` (new "2" cap) and its drift-test entry.
- [ ] 8. Run the full suite (`npm test`), confirm no existing `agent/tool-check/*` or `agent.test.mjs` assertion about "5 shown" in the side panel needs to change to "2" per requirement 6.3, and open the PR.
