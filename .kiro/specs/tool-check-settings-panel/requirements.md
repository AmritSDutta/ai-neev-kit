# Requirements: Full tool check results on the settings page

## Introduction

The **Check tools** review (added in `.kiro/specs/webmcp-tool-check/`) shows its result in `#tool-check`, a region squeezed between the tool list and the chat in `agent/sidebar.html`. That region is capped at `max-height: 45%` of an already narrow side panel, so a review with several suggestions or reasons is hard to read in place.

This feature keeps a short result in the side panel, but moves the full, detailed result to a new section at the bottom of the agent's settings page (`agent/options.html`), the same way saved notes work in the reader (`reader/notes-section.js`, `reader/options.html#notes`). The side panel's short card ends with a link that opens the settings page at that section.

Only the most recent review is kept. Running a new check replaces it everywhere: the short card, the settings section, and storage.

## Requirements

### 1. Storing the review
1.1 WHEN a review finishes with a usable result (an `ok` or `dangerous` verdict) THEN the system SHALL save it to `chrome.storage.local`, together with the page origin(s) checked, the tool count, which standard hosts were actually read, the web-tool count, and the time of the check.
1.2 WHEN a review fails (the model could not be reached, or its reply could not be read as a review) THEN the system SHALL NOT overwrite the previously stored review. The side panel's short card SHALL still show the failure for that attempt.
1.3 Only the single most recent usable review SHALL be kept. A new one SHALL replace it, not append to it.
1.4 The stored record SHALL contain only the fields in 1.1 plus the full `review` object already produced by `agent/tool-check/parse.js` (verdict, score, label, every suggestion, every reason, `moreSuggestions`, `moreReasons`, `modelSaysRead`). No new, unbounded field SHALL be introduced: the caps already in `agent/tool-check/parse.js` and `agent/tool-check/prompt.js` SHALL still apply to what gets stored.

### 2. The side panel's short card
2.1 The result card shown in `#tool-check` in the side panel SHALL keep the current verdict line (score and label, or "Dangerous") and the current standard line, but SHALL show at most 2 suggestions or at most 2 reasons, however many there are.
2.2 WHEN the review has more than 2 suggestions or more than 2 reasons THEN the short card SHALL end with a count ("and N more") and a link, "Open the full analysis", that opens the settings page at the new section.
2.3 WHEN the review has 2 or fewer suggestions or reasons in total THEN the short card SHALL still show the link to the settings page, worded to say the same result is also there (so the user has one consistent place to revisit it), but SHALL NOT claim there is more to see.
2.4 The short card SHALL keep its own **Close** button, which removes the card from the side panel only. It SHALL NOT delete the stored review or affect the settings page.
2.5 The short card's behavior on a new tool list, a paused tab, or a running/cancelled/failed check SHALL be unchanged from the existing `agent/tool-check/controller.js` behavior, except for the new link described above.

### 3. The settings page section
3.1 `agent/options.html` SHALL have a new section, after the existing saved-settings form, titled "Tool check", mounted the way `reader/notes-section.js` mounts "Saved notes": a dedicated DOM-only module, given the stored data and rendering it with `textContent` only.
3.2 WHEN no review has ever been stored THEN the section SHALL say so in one line and show nothing else.
3.3 WHEN a review is stored THEN the section SHALL show, in full: the page origin(s), the tool count, when the check ran, the verdict, the full score and label or the full "Dangerous" warning, every suggestion or every reason (not capped to 2), the full standard-read line, and the same "this is an AI review" note and the two source links that the side panel card shows today.
3.4 The section SHALL have a **Clear** action that deletes the stored review and updates the section to the empty state. It SHALL ask for confirmation first, the way the reader's "Clear all notes" button does.
3.5 The settings page SHALL NOT need network access, a model key, or a running side panel to show the stored review: it reads only `chrome.storage.local`.

### 4. Opening the full analysis
4.1 Clicking "Open the full analysis" (or the always-present link from requirement 2.3) in the side panel SHALL open or focus the agent's single options tab, the way the existing **⚙ Settings** button and the reader's **📝 N** notes button do (`shared/ui/options-tab.js`), and SHALL navigate it to the new section's anchor.
4.2 WHEN the options tab is already open on a different section THEN opening the link SHALL switch it to the Tool check section without creating a second tab.
4.3 Opening the full analysis SHALL NOT start a new review, change the side panel's own state, or require the side panel to stay open.

### 5. Staying in sync
5.1 WHEN the settings page's Tool check section is open and a new review is stored (from the side panel, in the same browser session) THEN the section SHALL update to show the new review without a manual reload, the way the reader's notes section updates on `chrome.storage.onChanged`.
5.2 WHEN the stored review is cleared from the settings page while the side panel's short card for that same review is still showing THEN the side panel card SHALL be left as is (it already reflects a completed review); only a future click of "Open the full analysis" or a fresh Check tools run is affected.

### 6. Unchanged behavior
6.1 The review itself — what is sent to the model, what tools it may call, the approval and budget rules, the standard-read determination — SHALL NOT change. This feature only changes how the result already produced by `agent/tool-check/run.js` and `agent/tool-check/parse.js` is stored and displayed.
6.2 No new permission, host permission, or dependency SHALL be added. `chrome.storage.local` is already available to the agent (declared permission `storage`; content scripts are already excluded from it by `agent/storage-access.js`, which this feature does not change).
6.3 The existing `agent/tool-check/` test suite (`tests/tool-check.test.mjs`, `tests/tool-check-ui.test.mjs`) SHALL continue to pass unchanged in what it tests, except where a test explicitly checks the number of suggestions or reasons shown in the side panel card, which this feature intentionally caps at 2.

### 7. Where the code goes
7.1 Storage of the review (save, load, clear) SHALL be one new pure module, `agent/tool-check/store.js`, with no `chrome.*` call inside it: it SHALL take a storage area the way `reader/notes.js` takes one, so it can be tested and reused exactly like `createNotes`.
7.2 The settings-page section SHALL be one new DOM-only module, `agent/tool-check/settings-section.js`, modeled on `reader/notes-section.js`.
7.3 Existing files SHALL change only for wiring: `agent/tool-check/view.js` (cap the short card, add the link), `agent/tool-check/controller.js` (save a finished review, pass the link action in), `agent/sidebar.js` (one call to save the result, and the `optionsTabs.open(hash)` action for the link), `agent/options.html` (the new `<section>`), `agent/options.js` (mount the new section, same shape as the reader's). `shared/`, `agent/guard.js`, `agent/tools.js`, `agent/run.js`, `agent/parse.js`, and `agent/prompt.js`'s request-building and prompt text SHALL NOT change.

### 8. Documentation
8.1 `docs/agent/tool-check.mdx`, `docs/agent/settings.mdx`, `USER_MANUAL_AGENT.md`, and `docs/DECISIONS.md` SHALL describe the short card, the full-analysis link, and the settings section.
8.2 `docs/limits.mdx` and its drift-test coverage SHALL list the new "suggestions/reasons shown in the short card" cap (2) alongside the existing 5-item caps, and SHALL make clear which cap applies where.
