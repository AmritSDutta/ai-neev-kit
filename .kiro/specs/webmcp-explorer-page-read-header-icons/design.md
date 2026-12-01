# Design

## Shared extraction

`reader/extract.js` moves to `shared/page/extract.js` unchanged. `reader/extract.js` re-exports it, so the reader and its tests are untouched. The E2E app-contract test adds `shared/page` to the folders that must not use `chrome.*`.

## `builtin_read_page` (`agent/page-read.js`, pure)

- `PAGE_READ_TOOL`: name, description (what it returns, that it is untrusted page content, 12,000 characters per call, `offset`), `inputSchema` `{ offset?: integer >= 0 }`, read-only annotations.
- `isPageReadTool(name)`, and `pageReadResult(snapshot, offset)` → `{ title, url, description, headings, selection, word_count, total_chars, offset, text, next_offset }` with `text` the 12,000-character slice and `next_offset` null at the end.
- `agent/tools.js`: `buildToolsWithReport({ pageTools, settings, canReadPage })` puts `PAGE_READ_TOOL` first among the built-ins when `canReadPage`, so the built-in cap never drops it. `routeTool` returns `"read"` for it, and `executeRouted` sends it to `runRead(args)`. `toolBadges` gives `built-in`, `read-only`. The system prompt gains one line about it.

## Agent side panel

- `runRead(args)`: refuses on a paused tab or a changed tab, then `chrome.scripting.executeScript({ target: { tabId: turnTab, frameIds: [0] }, func: extractPage, args: [{ includeSelection: true }] })` and returns `pageReadResult`.
- `canReadPage` is true when the last scan found frames and the tab is not paused. The session records it with `setTopHost`'s scan.

## Names

`agent/manifest.json` `name` and `action.default_title`, `agent/sidebar.html` `<title>` and `<h1>`, `agent/options.html` `<title>` and `options.js` `title`: `WebMCP Explorer` and `WebMCP Explorer settings`. `shared/ui/access-banner.js` and the agent's Pause and notice use `WebMCP Explorer`.

## Header icons

- Agent: `<button id="refresh" class="icon-button" aria-label="Refresh tools" title="Refresh tools">↻</button>` becomes the first item of `.header-cluster`. The `.actions` row is removed from the markup and CSS.
- Reader: `<button id="open-notes" class="icon-button notes-button" aria-label="Saved notes (0)" title="Saved notes (0)">📝 0</button>` becomes the first item of `.header-cluster`. `reader/notes-view.js` exports `notesButtonText(count)` (`📝 N`) and keeps `notesButtonLabel(count)` (`Saved notes (N)`) for the tooltip and accessible name. The `.notes-bar` is removed.
