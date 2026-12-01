# Design

## Options tab detection (`shared/ui/options-tab.js`)

`createOptionsTabs({ chrome, page = "options.html" })` returns `{ open(hash), isOptionsTab(tabId), forget(tabId) }`.

- `open(hash)`: finds the app's open options tab with `chrome.runtime.getContexts({ contextTypes: ["TAB"] })` (Chrome 116, the minimum version of both apps; no extra permission). It focuses that tab with `chrome.tabs.update`, or creates one with `chrome.tabs.create`. A hash such as `#notes` is a same-document navigation, so unsaved form values stay. The tab ID is remembered.
- `isOptionsTab(tabId)`: waits for an `open()` in progress (its `onActivated` can arrive before `tabs.create` resolves), then checks the remembered IDs, then `getContexts`.
- `tabs.onRemoved` calls `forget`.

Both side panels use it for the Settings button and in `chrome.tabs.onActivated`. Because the check is async, each activation takes a sequence number and only the latest one may call `setTab`.

Limit: an options tab opened outside the panel (for example from `chrome://extensions`) is detected only once its page has loaded. If it is activated before that, the old behavior applies.

## Notes

- `reader/notes.js` gains `count()`, `listAll()` (newest first), `remove(createdAt)` (first match), and `clear()`.
- `reader/notes-view.js` `renderNotes` takes an optional `onDelete(note)` and then adds a Delete button per note. It also exports `notesButtonLabel(count)`.
- The reader side panel replaces the notes section with one button. Its label is refreshed on start, after a save, and on `chrome.storage.onChanged` for `readerNotes`.
- `reader/options.js` renders a `#notes` section after the settings: heading, `Clear all notes` (with `confirm()`), and the full list with Delete buttons. It re-renders on storage changes.

Alternatives considered: keeping one conversation per tab would also fix this, but it changes the documented "switching tabs clears" rule. Opening settings inside the panel would change the settings UX. Both are larger than the bug.
