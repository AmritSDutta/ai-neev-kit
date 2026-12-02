# Design

## 1. App-prefixed stored names

**One helper.** `shared/data/storage-names.js` (new, pure):

```js
export const STORAGE_APPS = Object.freeze(["reader", "explorer"]); // the Agent stores as "explorer" (WebMCP Explorer)
export function storedName(app, name) // "explorer", "geminiApiKey" -> "explorer_geminiApiKey"; throws on an unknown app or an empty name
export function settingName(app, stored) // the reverse, or null when the stored name is not this app's
```

**Settings store.** `createSettingsStore({ app, encryption, defaults, storage, changeSource })`. `app` is required and checked against `STORAGE_APPS`.

- `loadSettingsWithStatus` asks the area for `knownKeys.map((k) => storedName(app, k))`, then maps the result back to plain names before `sanitize`.
- `saveSettings(partial)` builds `toWrite` with plain names as today, then writes `{ [storedName(app, k)]: value }`. The "keep an unreadable key" check reads the prefixed names.
- `onChanged` reacts only when `changes` holds one of this app's stored names.
- `reader/store.js` passes `app: "reader"`, `agent/store.js` passes `app: "explorer"`.

Callers (`sidebar.js`, `options.js`, the settings page, `providers.js`, the decision and web code) keep using `settings.geminiApiKey` and are not touched.

**Other stored values.**

| Today | After | Where |
| --- | --- | --- |
| `readerNotes` | `reader_notes` | `reader/notes.js` (`NOTES_KEY`) |
| `ontologyDraft` (session) | `reader_ontologyDraft` | `reader/ontology/draft.js` (`DRAFT_KEY`) |
| `readerPausedTabs`, `agentPausedTabs` (session) | `reader_pausedTabs`, `explorer_pausedTabs` | `shared/ui/pause.js` (`pauseKey(app)` becomes `storedName(app, "pausedTabs")`) |
| `agentToolCheck` | `explorer_toolCheck` | `agent/tool-check/store.js` (`TOOL_CHECK_KEY`) |

Every other `chrome.storage` read or write is checked by a search during the work; any name found is added to this table.

**No migration.** Old names are not read or removed. Removing them is left out on purpose: it would be one more write path for a value nobody reads. The docs say keys must be entered again once.

**Tests.** A test that walks every `chrome.storage` get and set in `reader/`, `agent/` and `shared/` (by reading the source) and checks that each name it uses comes from `storedName` or a `*_KEY` constant that starts with the app prefix. Store tests check the stored names, that the two apps' stores in one shared fake area do not see each other's values, and that `onChanged` ignores the other app.

## 2. Lost OpenAI and OpenAI-compatible settings (after confirmation, not in this round)

**Cause (suspected, see bugfix.md).** The options page saves its whole form and never refreshes it, so an older page writes its old hidden fields over newer stored values.

**Fix in `shared/ui/settings.js`.**

- Keep `loaded`: the stored form values (`toStored(readForm())`) right after the last load or save. This is the existing `savedForm`.
- `save()` sends only the keys whose stored value differs from `loaded`: `changedKeys = keys.filter((k) => form[k] !== loaded[k])`. Nothing is sent when nothing changed. A key field the user cleared on purpose is still a change and is written, as today.
- On `store.onChanged(next)`: for each field, if the user has not changed it on this page (its form value still equals `loaded[k]`), set it to `next[k]` and update `loaded[k]`. A field the user is editing is left alone. Then refresh the badges, visibility and the Save gate. A short status line says "Settings were changed in another tab. Fields you did not edit were updated."
- The Save gate keeps working on signatures. A section whose test inputs changed because of the refresh loses its earlier pass, as it would after a reload.

This also protects the case where the side panel saves the theme while the options page is open.

**Why not the other options.**

- Reload the whole page on every change: it would throw away what the user is typing.
- Lock the page when another tab saves: it is heavier and still needs a merge.
- Save only the shown provider's fields: it would still clobber a shown field that another tab changed, and it does not fix the out-of-date display.

## Risks and what is not verified

- The cause of problem 2 is not confirmed. If the confirmation step shows the key survives, the second half of this design is dropped and the cause is looked for again with the user's console output.
- Existing stored keys are not read after the change. Anyone testing the build enters their keys once more.
- The real extension in Chrome cannot be run here.
