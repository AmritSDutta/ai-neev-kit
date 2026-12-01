# Bugfix Requirements Document

## Introduction

Three problems in the side panels:

1. Opening Settings, or changing a setting, wipes the current conversation in both the agent and the reader.
2. The reader has no way to delete saved notes.
3. The reader side panel shows the full saved-notes list, which takes space from the chat. Note details belong at the bottom of the settings page. The side panel should only show a clickable count.

Root cause of 1: the **Settings** button calls `chrome.runtime.openOptionsPage()`, which opens the options page in a tab (`open_in_tab: true`). The side panel follows the active tab, so `chrome.tabs.onActivated` calls `setTab(optionsTabId)`. `setTab` clears the history and the chat (`reader/sidebar.js` `setTab`, `agent/sidebar.js` `setTab` and `agent/tab-session.js` `activate`). Switching back to the page is another tab change, so the conversation is gone. Saving a setting does not clear anything by itself (`store.onChanged` only refreshes settings and tools). The clear comes from the tab switch.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the user opens Settings from a side panel, or activates the extension's options tab, THEN the system clears the conversation of the page tab.

1.2 WHEN the user returns from the options tab to the page tab THEN the conversation is not restored.

1.3 WHEN the user wants to remove saved notes in the reader THEN there is no control to delete one note or all notes.

1.4 WHEN the reader side panel is open THEN it shows the saved-notes list with previews, and the settings page shows none.

### Expected Behavior (Correct)

2.1 WHEN the activated tab is the app's own options page THEN the side panel SHALL keep the current tab, conversation, and any running turn unchanged.

2.2 WHEN the user returns from the options tab to the page tab THEN the conversation SHALL still be there.

2.3 WHEN the user clicks Settings THEN the system SHALL focus an existing options tab of that app if there is one, and otherwise open one.

2.4 WHEN the reader side panel is open THEN it SHALL show only a button `Saved notes (N)`, where N is the number of stored notes, kept current as notes are saved or deleted anywhere.

2.5 WHEN the user clicks `Saved notes (N)` THEN the system SHALL open the reader settings page at its saved-notes section (`options.html#notes`).

2.6 WHEN the reader settings page is open THEN it SHALL show all stored notes at the bottom, below the settings, newest first, each with a Delete button, plus a `Clear all notes` button that asks for confirmation.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the user switches to a different page tab THEN the system SHALL CONTINUE TO cancel the running turn and clear the conversation, as today.

3.2 WHEN a setting changes THEN the side panels SHALL CONTINUE TO pick up the new settings and theme without clearing the conversation.

3.3 WHEN a note is saved THEN the system SHALL CONTINUE TO store it under `readerNotes`, keep at most 100, and render every note value with `textContent` only.

## Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type TabActivation
  OUTPUT: boolean
  RETURN X.tabId is the app's own options page
END FUNCTION

// Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  ASSERT conversation'(after X) = conversation(before X)
END FOR

// Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F(X) = F'(X)   // a real tab change still clears
END FOR
```
