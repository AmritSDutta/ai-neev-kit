# Design

## What changes and why

Today `agent/tool-check/controller.js` holds the whole review result only in memory, for as long as the side-panel card is on screen. `agent/tool-check/view.js`'s `reviewBody()` always renders every suggestion or reason (up to the 5-item cap already enforced in `agent/tool-check/parse.js`).

This feature adds a second place the result lives — `chrome.storage.local` — and a second place it is rendered in full — the settings page — while the side panel keeps a short version with a link.

## New files

### `agent/tool-check/store.js`
Pure module, no `chrome.*`, modeled on `reader/notes.js`. Takes a storage area with promise `get`/`set` like `chrome.storage.local`.

```js
export const TOOL_CHECK_KEY = "agentToolCheck";
export const TOOL_CHECK_HASH = "#tool-check";

export function createToolCheckStore({ storage }) {
  return {
    async load() { ... },                 // the stored record, or null
    async save({ review, checked, origins, hostsRead, webToolCount }) { ... }, // overwrites; stamps `checkedAt`
    async clear() { ... },
  };
}
```

- `save` is only ever called with a `review` that already passed `parseReview` (requirement 1.1), so no new truncation logic is needed: the caps in `agent/tool-check/parse.js` (`MAX_SUGGESTIONS`, `MAX_REASONS`, `MAX_SUGGESTION_CHARS`, `MAX_QUOTE_CHARS`) already bound what is stored, same as what is held in memory today.
- A failed or unreadable attempt (`out.review === null`, or `runToolCheck` throwing) is never passed to `save`, so the previous record is untouched (requirement 1.2).
- `load`/`save`/`clear` mirror `reader/notes.js`'s shape exactly, so the same test patterns (`tests/pause.test.mjs`-style fake storage) apply.

### `agent/tool-check/settings-section.js`
DOM-only, modeled on `reader/notes-section.js`.

```js
export function mountToolCheckSection({ container, store, confirm }) {
  // container.id === "tool-check" so options.html#tool-check scrolls to it
  return { refresh() { ... } };
}
```

- Empty state: one line, "No tool check has been run yet." (requirement 3.2).
- Full state: reuses `reviewBody()` from `view.js` (see below) with no cap, plus a line for the page origin(s), tool count, and a formatted `checkedAt` timestamp, plus a **Clear** button that calls `store.clear()` after `confirm(...)`, then `refresh()`.
- Exactly like `mountNotesSection`, it is handed `confirm` so it is testable without `window.confirm`.

## Changed files

### `agent/tool-check/view.js`
`reviewBody(doc, state, body, { maxItems } = {})` gets one new optional parameter. When `maxItems` is a number, suggestions/reasons beyond it are not rendered and fold into the existing "and N more" line (today's `moreSuggestions`/`moreReasons` counters already exist for the model-reported overflow past 5; this is composed with them: `shown = list.slice(0, maxItems)`, `extra = list.length - shown.length + review.moreSuggestions`).

`renderCheckCard(doc, state, { onClose, onOpenFull } = {})` gets one new optional callback. When state.kind === "review" and `onOpenFull` is given, `reviewBody` is called with `{ maxItems: 2 }` (requirement 2.1) and a trailing link is appended:
- Link text is "Open the full analysis" when there is more than what was shown (requirement 2.2), or "See this result on the settings page" when nothing was cut (requirement 2.3) — decided by comparing the full count to 2.
- The link is a real `<button>` styled as a link (consistent with other panel actions like **Close**, which are buttons, not anchors, since it triggers `onOpenFull()` rather than navigating the side panel itself), so it can call back into `agent/sidebar.js` to open the options tab.

`mountToolCheckSection` (the new file) calls the *same* `reviewBody` with no `maxItems`, so there is exactly one place that knows how to render a review's suggestions/reasons/verdict — no duplicated markup logic between the side panel and the settings page.

### `agent/tool-check/controller.js`
- Takes one new constructor option, `onReviewSaved` (or directly a `store` — see Risks, below, for why I lean toward passing the store in) — called with `{ review, checked, origins, hostsRead, webToolCount }` right after a successful `kind: "review"` result is computed, before `show(...)`. Save failures (e.g., storage quota) are caught and swallowed with a `console.warn`, exactly like `agent/tool-check/run.js` already swallows a logging failure elsewhere in this codebase's style — they must never prevent the side panel from showing its own in-memory result.
- Takes one new option, `onOpenFull`, which it forwards into `renderCheckCard`'s `onOpenFull`.
- Everything else (the `isBusy`, `isReady`, abort-on-list-change, `MAX_ORIGINS_SHOWN` logic) is unchanged.

### `agent/sidebar.js`
```js
const toolCheckStore = createToolCheckStore({ storage: chrome.storage.local });
const toolCheck = mountToolCheck({
  ..., // unchanged existing options
  store: toolCheckStore,
  onOpenFull: () => optionsTabs.open(TOOL_CHECK_HASH).catch(() => chrome.runtime.openOptionsPage()),
});
```
This is the same one-line pattern `reader/sidebar.js` already uses for its notes button (`optionsTabs.open(NOTES_HASH)`).

### `agent/options.html`
One new section, after the settings `<div id="root">`, matching the reader's shape exactly:
```html
<section id="tool-check" class="tool-check-section" aria-label="Tool check"></section>
```

### `agent/options.js`
```js
const toolCheckSection = mountToolCheckSection({
  container: document.getElementById("tool-check"),
  store: createToolCheckStore({ storage: chrome.storage.local }),
  confirm: (message) => window.confirm(message),
});
toolCheckSection.refresh().then(() => {
  if (location.hash === TOOL_CHECK_HASH) document.getElementById("tool-check")?.scrollIntoView?.();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && TOOL_CHECK_KEY in changes) toolCheckSection.refresh();
});
```
Identical in shape to the four lines already in `reader/options.js` for notes (requirement 5.1).

## CSS
`agent/tool-check/tool-check.css` gets a handful of new rules, scoped under `.tool-check-section` (for the settings page) and `.tool-check-link` (the in-card button), reusing the existing `--border`, `--surface`, `--muted`, `--accent` theme variables — no new colors, consistent with the existing file's approach.

## What stays exactly as it is
- `agent/tool-check/prompt.js`, `agent/tool-check/run.js`, `agent/tool-check/parse.js` — nothing about the request, the model's tool access, the egress guard, or the standard-read determination changes (requirement 6.1).
- `shared/`, `agent/guard.js`, `agent/tools.js`, the manifest — unchanged (requirement 7.3). No new permission is declared; `storage` is already present, and `agent/storage-access.js` already restricts `chrome.storage.local` to trusted contexts, which an extension page (`agent/options.html`) and the side panel both are.

## Tests
- `tests/tool-check-store.test.mjs` (new): save/load/clear with a fake storage area; a `null` review is never written over an existing record; save after a failed/unreadable run is never called (covered at the controller level, see below); the record's shape round-trips.
- `tests/tool-check-ui.test.mjs` (extended): `renderCheckCard` with `onOpenFull` shows the correct link text for >2 vs ≤2 items and calls back on click; `reviewBody` with `maxItems` caps correctly and folds the overflow count; the controller calls the store's save only on a successful review, never on `error`/`unreadable`/cancelled; `onOpenFull` is wired from the controller into the card.
- `tests/tool-check-settings-section.test.mjs` (new), modeled on the reader's notes-section tests: empty state; full state shows the un-capped review via the same `reviewBody`; **Clear** asks for confirmation and then empties the section; `refresh()` reflects a change made elsewhere via the store.
- `tests/agent.test.mjs` (extended): `agent/options.html` has the `#tool-check` section; `agent/sidebar.js` wires `store` and `onOpenFull` into `mountToolCheck`.
- `tests/docs-drift.test.mjs`: add the new "2" cap alongside the existing 5-item caps, each tagged to where it applies (short card vs. full section), so the limits table and this cap cannot silently drift apart.

## Risks and open questions
- **Passing `store` into the controller vs. the controller staying storage-agnostic.** The existing `agent/tool-check/*` modules (`run.js`, `parse.js`, `prompt.js`) take no `chrome.*` and are handed everything via dependency injection, which is why they are easy to test. I keep that pattern: `mountToolCheck` takes a `store` object (an interface, like `createToolCheckStore` returns) rather than reaching for `chrome.storage.local` itself. This keeps `agent/tool-check/controller.js` testable with the same fake-DOM, no-chrome style as today.
- **Duplicated rendering avoided, not duplicated.** By giving `reviewBody` an optional `maxItems` and reusing it from both the short card and the settings section, a future change to how a reason or suggestion is formatted only happens in one place.
- **What "most recent" means across tabs/sessions.** `chrome.storage.local` persists across restarts (unlike the `chrome.storage.session` used for pause state elsewhere in this codebase), which matches "Running a new check replaces it everywhere" in the introduction and lets the settings page show a result even after the side panel is closed.
- **Nothing here touches the reviewer's safety properties** (egress guard, no page tools offered, untrusted-data framing of the tool list) — this spec is purely about where the already-computed, already-validated result is stored and displayed.
