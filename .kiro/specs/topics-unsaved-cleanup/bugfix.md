# Bugfix Requirements Document

## Introduction

The user found Topics data that was never saved still showing later, possibly from another tab or site, with no way to remove it. The side panel keeps the latest analysis as the draft (`reader_ontologyDraft` in `chrome.storage.session`); the Topics page opens it first. `createDraftStore` has `clear()`, but nothing called it.

User decision: fix 1 (a Discard button) and 2 (Delete all also clears the unsaved analysis) now. Clearing the draft when its tab is paused, leaves its site, or is closed (3) is left out.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN an analysis was not saved THEN it stays in session storage until the browser fully quits (Chrome can keep running in the background, so closing its windows is often not enough), and the Topics page shows it first, whichever tab or site it came from.

1.2 WHEN the user wants to remove that unsaved analysis THEN there is no way to: Delete and Delete all remove only saved graphs.

1.3 WHEN there are no saved graphs THEN Delete all is disabled, even if an unsaved analysis is still kept.

### Expected Behavior (Correct)

2.1 WHEN the open graph is the unsaved analysis (the draft, not saved) THEN a **Discard** button SHALL show next to **Save**, with the tooltip "Remove this unsaved analysis. Saved graphs are not touched." It SHALL be hidden otherwise.

2.2 WHEN the user clicks Discard THEN the draft SHALL be removed at once, without a question, the page SHALL show the newest saved graph or the empty page, and SHALL say "The unsaved analysis was discarded." Saved graphs SHALL NOT change.

2.3 WHEN the user confirms **Delete all** ("Delete all saved topic graphs and the unsaved analysis? This cannot be undone.") THEN every saved graph and the draft SHALL be removed, the page SHALL show nothing, and SHALL say "All saved graphs and the unsaved analysis were deleted."

2.4 Delete all SHALL be usable while there are saved graphs or a draft.

2.5 WHEN another Topics page removes the draft while this page shows it THEN this page SHALL move on the same way and say "The unsaved analysis was cleared."

### Unchanged Behavior (Regression Prevention)

3.1 Saving, Delete of one graph, opening a saved graph, and a new analysis replacing the draft work as before.

3.2 The draft still lives only in session memory, and the saved record format (version 1) does not change.

3.3 The side panel is not changed. No new permission or dependency.
