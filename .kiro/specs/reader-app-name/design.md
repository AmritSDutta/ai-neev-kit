# Reader App Name Bugfix Design

## Overview

Six user-visible strings carry the reader's name, and today they disagree with each other (`ai-neev-kit reader`, `Reader`, `The Reader`) where the agent's six equivalent strings all agree (`WebMCP Explorer`). The fix is a rename, not a redesign: every one of the six strings becomes `Site Reader Assistant` (the settings-page title becomes `Site Reader Assistant settings`, exactly as the agent appends `" settings"`).

No logic changes. No new dependency. Tests that pinned the old strings are updated to pin the new one, at the same six locations, and nowhere else.

## Glossary

- **Bug_Condition (C)**: Any of the six app-identity surfaces (manifest `name`, manifest `action.default_title`, side panel `<title>`, side panel `<h1>`, options page `<title>`/settings `title`, access-banner app name) holds a string other than the single agreed name.
- **Property (P)**: All six surfaces hold exactly `Site Reader Assistant`, except the settings-page title/heading, which holds `Site Reader Assistant settings`.
- **Preservation**: Every other string, every behavior, the agent's own six surfaces, the folder/module/vault/package names, and all documentation prose are unchanged.
- **App-identity surface**: One of the six locations named above — the places that answer "what is this extension called", as opposed to incidental uses of the word "reader" in prose.

## Bug Details

### Bug Condition

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type AppIdentitySurface   // one of the 6 locations
  OUTPUT: boolean

  RETURN input.currentValue != expectedValue(input.location)
END FUNCTION

FUNCTION expectedValue(location)
  IF location == "options_title" THEN RETURN "Site Reader Assistant settings"
  ELSE RETURN "Site Reader Assistant"
  END IF
END FUNCTION
```

Confirmed true today for all six locations (`ai-neev-kit reader` × 4, `Reader` × 1, `The Reader` × 1).

### Expected Behavior

**Formal Specification:**
```
FOR ALL six app-identity surfaces s:
  s.value == expectedValue(s.location)
```

### Preservation Specification

```
FOR ALL files f NOT IN { reader/manifest.json, reader/sidebar.html, reader/options.js,
                          shared/ui/access-banner.js }:
  f is unchanged, EXCEPT the three test files below, which are updated only at the
  exact assertions that pinned the old strings.

shared/ui/access-banner.js's APPS.agent entry SHALL NOT change.
reader/'s folder name, vault id ("ai_neev_kit_reader"), and package.json name SHALL NOT change.
docs/, USER_MANUAL_READER.md, README.md, and every other .kiro/specs/* entry SHALL NOT change.
```

## Code Changes

| File | Current | New |
| --- | --- | --- |
| `reader/manifest.json` | `"name": "ai-neev-kit reader"` | `"name": "Site Reader Assistant"` |
| `reader/manifest.json` | `"action": { "default_title": "ai-neev-kit reader", ... }` | `"action": { "default_title": "Site Reader Assistant", ... }` |
| `reader/sidebar.html` | `<title>ai-neev-kit reader</title>` | `<title>Site Reader Assistant</title>` |
| `reader/sidebar.html` | `<h1>Reader</h1>` | `<h1>Site Reader Assistant</h1>` |
| `reader/options.html` | `<title>ai-neev-kit reader settings</title>` | `<title>Site Reader Assistant settings</title>` |
| `reader/options.js` | `title: "ai-neev-kit reader settings",` | `title: "Site Reader Assistant settings",` |
| `shared/ui/access-banner.js` | `reader: { name: "The Reader", ... }` | `reader: { name: "Site Reader Assistant", ... }` |

`reader/options.html`'s `<title>` was not in the grep that found the other five, because it does not contain the literal substring `ai-neev-kit reader` or `Reader` on its own line the same way — re-check its exact current text before editing (the earlier search already confirmed `reader/options.html:5: <title>ai-neev-kit reader settings</title>` exists, so this row is confirmed, not assumed).

One longer header string changes the reader's panel width assumptions not at all: `"Site Reader Assistant"` (22 characters) is longer than `"Reader"` (6) or `"WebMCP Explorer"` (15, the agent's own `<h1>`), so the CSS for `.reader-bar h1` (if it has a fixed width, `white-space: nowrap`, or similar) must be checked and, if needed, allowed to wrap or truncate gracefully rather than overflow. Read `reader/app.css`'s header rules before finishing, and compare against how the agent's header (`agent/app.css`'s `.agent-header`) already handles its own, shorter but still multi-word, heading.

## Tests to update (pin the new name, same locations, nothing else)

- `tests/reader.test.mjs`: the manifest `name` assertion; the `<h1>` + status-line regex.
- `tests/icons.test.mjs`: the `action.default_title` ternary (reader branch).
- `tests/access-banner.test.mjs`: the three assertions that build or match the reader's banner text (`"👁 The Reader can see this tab …"` becomes `"👁 Site Reader Assistant can see this tab …"`).
- Search once more, after editing, for `ai-neev-kit reader`, `>Reader<`, `"Reader"`, `'Reader'`, and `The Reader` across `reader/` and `tests/*.test.mjs` only, to confirm no sixth occurrence was missed and no test outside this list needs a change.
