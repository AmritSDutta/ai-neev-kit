# Bugfix Requirements Document

## Introduction

Two problems with how the Reader and the Agent store their settings.

1. **Storage keys carry no app name.** Every setting is stored under a bare name (`geminiApiKey`, `openaiApiKey`, `customApiKey`, `llmProvider`, …), and so are the other stored values (`readerNotes`, `ontologyDraft`, `readerPausedTabs`, `agentPausedTabs`, `agentToolCheck`). The user wants every key to start with the app's name: `reader_` for the Reader and `explorer_` for the Agent (WebMCP Explorer). Each app then owns its keys by name, the two apps can hold different keys for the same provider, and they stay apart from any other code that shares a storage area.
2. **OpenAI and OpenAI-compatible settings get lost.** The user reports, for both apps, that after some time the OpenAI key is empty, and the OpenAI-compatible key and base URL are empty. Gemini and the web search settings stay. The user also expects one stored key per provider, which is already the case (`geminiApiKey`, `openaiApiKey`, `customApiKey`). So the cause is not a shared key.

**What is already true, stated so the fix is not oversold.** `chrome.storage.local` and `chrome.storage.session` are already private to each extension: another extension cannot read them, and the Reader and the Agent are two extensions with two separate storage areas. The agent also limits its storage to trusted contexts (`agent/storage-access.js`), so its content scripts cannot read it. The prefix is a naming rule. It keeps the keys apart by name and makes the owner of each key visible. It does not add protection that the browser does not already give.

**Suspected cause of the lost settings (UNVERIFIED).** It could not be reproduced in a headless browser with the real options page: saving and reloading kept the OpenAI and OpenAI-compatible values, and switching the provider back showed them. Code reading points to one path:

- The options page (`shared/ui/settings.js`) saves the whole form, including the fields of providers that are not shown (`store.saveSettings(toStored(form))`).
- The page reads the settings once, when it opens. It does not refresh its fields when the settings change elsewhere: its `onChanged` handler only applies the theme.
- So an options page that was opened earlier (a second tab, or a tab left open) still holds the old, empty OpenAI and OpenAI-compatible fields. When the user saves anything from it, for example a Gemini or web search change, those empty fields are written over the stored ones. Gemini and web search survive because they are the fields the user edits on that page.

`saveSettings` already refuses to replace an unreadable key with an empty value, but it does not refuse to replace a readable one.

**Confirmation step (required before the fix for 1.3 and 1.4; the user will run it later).** The renaming in 2.2 to 2.5 does not depend on it and is done first. In the affected app, open its options page twice. In tab 2, enter an OpenAI key (switching the provider to OpenAI to see the field), pass its test, switch back to Gemini, and save. In tab 1, change only "Results per search" and save. Then run, in either tab's DevTools console:

```js
chrome.storage.local.get(["openaiApiKey", "customApiKey", "customBaseUrl"]).then((o) => console.table(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, /ApiKey$/.test(k) ? (v ? `stored (${v.length} chars)` : "empty") : v]))))
```

If `openaiApiKey` reads `empty`, the cause is confirmed. If it is still stored, this document must be revised before any fix for problem 2.

**Assumptions (to confirm in review).**

- The prefix is the app's storage name and an underscore: `reader_` and `explorer_` (user decision), for example `reader_openaiApiKey`, `explorer_customBaseUrl`. The rest of the name is kept as it is.
- No migration (user decision): nothing has been released, so values stored under the old names are ignored and keys are entered again once.
- The IndexedDB names already carry the app (`ai_neev_kit_reader`, `ai_neev_kit_agent`, `ai_neev_kit_reader_topics`) and stay as they are.
- The names inside the code stay the same (`settings.geminiApiKey`). Only the stored name changes, in one place.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN an app stores a setting THEN the system stores it under the bare setting name (`geminiApiKey`, `llmProvider`, …), with nothing that says which app it belongs to.

1.2 WHEN an app stores its other values THEN the system uses names that mix styles (`readerNotes`, `ontologyDraft`, `readerPausedTabs`, `agentPausedTabs`, `agentToolCheck`), and `ontologyDraft` names no app at all.

1.3 WHEN an options page that was opened earlier is saved after the settings changed elsewhere (another options tab) THEN the system writes that page's old values for every setting, including the hidden OpenAI and OpenAI-compatible fields, over the newer stored values, so a key or base URL entered in the meantime is lost (suspected, pending confirmation).

1.4 WHEN the settings change in another tab THEN an open options page keeps showing the old values and gives no sign that they are out of date (suspected part of 1.3).

### Expected Behavior (Correct)

2.1 WHEN the suspected cause of 1.3 is being addressed THEN the system SHALL first have it confirmed with the step above, and the result recorded in the design, before the fix for 1.3 and 1.4 is applied.

2.2 WHEN an app stores any value in `chrome.storage.local` or `chrome.storage.session` THEN the stored name SHALL start with the app's storage name and an underscore (`reader_`, `explorer_`). This covers every setting (all of `SHARED_DEFAULTS` and each app's own defaults, including every key in `SENSITIVE_KEYS`), the notes, the Topics draft, the paused tabs, and the tool check result.

2.3 WHEN the settings store is created THEN it SHALL require the app id, and it SHALL be the only place that turns a setting name into a stored name and back. `loadSettings`, `saveSettings`, `onChanged`, and the settings page SHALL keep working with the plain setting names, so no caller outside the store changes.

2.4 WHEN a change event arrives THEN the store SHALL react only to its own app's names, and SHALL ignore any other name in the same area.

2.5 WHEN an app reads its settings after this change THEN values stored under the old, unprefixed names SHALL be ignored and SHALL NOT be copied (no migration, nothing was released). The docs SHALL say that keys must be entered again once.

2.6 WHEN the options page saves THEN it SHALL write only the settings whose value in the form differs from the value the page last loaded or saved, so a setting the user did not touch on that page is never written from that page (fix for 1.3, after confirmation).

2.7 WHEN the settings change elsewhere while an options page is open THEN the page SHALL update every field the user has not changed on that page to the new stored value, and keep the fields the user is editing as they are (fix for 1.4, after confirmation). The connection-test state for a section SHALL be kept only while that section's test inputs are unchanged.

2.8 WHEN the work ships THEN the docs SHALL list the stored names with their prefix (`docs/settings.mdx` defaults table, `docs/reader/permissions.mdx` and `docs/agent/permissions.mdx` where they name storage, `docs/security.mdx`, `docs/DECISIONS.md`, both user manuals and `.kiro/steering/project.md`), and SHALL say plainly that the prefix is a naming rule and that each extension's storage was already private. Tests SHALL be updated. No new dependency, no new permission, plain JS, `textContent` only.

2.9 WHEN the work is verified THEN the system SHALL be checked in headless Chromium with the real options page of both apps: the stored names carry the prefix, a save and reload keeps every provider's key and URL, and the two-tab case from the confirmation step no longer loses anything. The report SHALL say that the real extension in Chrome was not run.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a key is saved THEN the system SHALL CONTINUE TO encrypt it with the app's own vault, and an unreadable stored key SHALL CONTINUE TO be kept when the form shows it as empty.

3.2 WHEN the user switches the language model, web search, or decision provider THEN the system SHALL CONTINUE TO keep the other providers' keys, one stored key per provider.

3.3 WHEN a section changed on the options page THEN Save SHALL CONTINUE TO need that section's passing test before it is enabled.

3.4 WHEN the side panel saves the theme or a toggle THEN the system SHALL CONTINUE TO write only that one setting.

3.5 WHEN anything else reads or writes storage THEN its behavior SHALL CONTINUE TO be the same apart from the stored name: notes, the Topics draft and saved graphs, the paused tabs, the tool check result, and the agent's storage access level.
