# Bugfix: the reader's visible name is inconsistent, and not what the user wants shown

## Reported problem

The reader extension's app header and top panel should show **Site Reader Assistant**, not `ai-neev-kit reader` or `Reader`.

## What is there today (confirmed by reading the code)

The reader currently uses three different names across the places a user actually sees it, where the agent uses one consistent name everywhere:

| Surface | Agent (consistent) | Reader (inconsistent) |
| --- | --- | --- |
| `manifest.json` top-level `name` (shown in `chrome://extensions`, the puzzle-piece extensions menu, and any Chrome Web Store listing) | `"WebMCP Explorer"` | `"ai-neev-kit reader"` |
| `manifest.json` `action.default_title` (the toolbar icon's tooltip) | `"WebMCP Explorer"` | `"ai-neev-kit reader"` |
| Side panel `<title>` (the document title; not usually visible, but read by some assistive tech and shown in some tab-switcher UIs) | `"WebMCP Explorer"` | `"ai-neev-kit reader"` |
| Side panel `<h1>`, the visible heading at the top of the panel | `"WebMCP Explorer"` | `"Reader"` |
| Options page `<title>` and the settings panel's own `title` config | `"WebMCP Explorer settings"` | `"ai-neev-kit reader settings"` |
| The on-page access banner (`👁 … can see this tab`, drawn at the top of the web page while the extension can see it) | `"WebMCP Explorer"` (`shared/ui/access-banner.js`, `APPS.agent.name`) | `"The Reader"` (`APPS.reader.name`) |

Reported: `grep -rn "ai-neev-kit reader\|>Reader<\|\"Reader\"\|'Reader'" reader/*.html reader/*.js reader/manifest.json` found exactly these five occurrences, plus the banner text in `shared/ui/access-banner.js`.

**Out of scope, confirmed by a broader search:** "Reader" and "ai-neev-kit reader" also appear in dozens of places across `docs/`, `USER_MANUAL_READER.md`, `README.md`, `.kiro/specs/*` (other, unrelated specs), and test descriptions, as a plain description of the extension's role ("the reader extension", "a reader of this page"). The user's report names the **app header and top panel** specifically. This bugfix changes only the user-visible app-identity surfaces listed in the table above — the places a user reads as "what is this extension called" — not every English use of the common noun "reader" elsewhere in the project's prose. Documentation can be updated separately if the maintainer wants that too; it is not part of this fix and is called out as a follow-up, not silently skipped.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a user opens the reader's side panel THEN the heading at the top reads `Reader`, and the browser tab/document title reads `ai-neev-kit reader` — two different strings for the same panel.
1.2 WHEN a user hovers the reader's toolbar icon, or looks at `chrome://extensions`, or opens the extensions menu THEN the name shown is `ai-neev-kit reader`, which does not match the panel's own heading (`Reader`) and is not the name the user wants to see.
1.3 WHEN the reader can see a tab THEN the on-page banner reads `👁 The Reader can see this tab (…)`, a third variant.
1.4 WHEN a user opens the reader's settings page THEN its title reads `ai-neev-kit reader settings`.

### Expected Behavior (Correct)

2.1 The reader's app identity SHALL be one consistent name, **Site Reader Assistant**, used everywhere the agent's extension uses `WebMCP Explorer` today: the manifest's `name`, the manifest's `action.default_title`, the side panel's `<title>` and `<h1>`, the options page's `<title>` and settings-panel `title`, and the on-page access banner's app name.
2.2 WHEN a user looks at any of those six surfaces THEN they SHALL see exactly `Site Reader Assistant` (or, for the settings page, `Site Reader Assistant settings`, matching the agent's `"<name> settings"` pattern) — never `ai-neev-kit reader`, `Reader`, or `The Reader`.
2.3 The icon files, their sizes, and the extension's functional behavior SHALL NOT change; this is a display-name fix only.

### Unchanged Behavior (Regression Prevention)

3.1 The extension's folder name (`reader/`), its internal module names, its vault id (`ai_neev_kit_reader`), its npm package name, and its `package.json`/zip-package naming (`dist-packages/reader-v<version>.zip`) SHALL CONTINUE unchanged — none of those are user-visible app-identity surfaces, and renaming them is a larger, riskier change than what was asked for.
3.2 The agent extension (`WebMCP Explorer`, all of its surfaces) SHALL CONTINUE unchanged.
3.3 All other reader behavior (approvals, notes, settings fields, permissions, the tool check equivalent if any, budgets) SHALL CONTINUE unchanged; only display strings move.
3.4 Prose uses of the word "reader" in documentation, user manuals, and other specs SHALL CONTINUE unchanged in this bugfix (see "Out of scope" above); a follow-up can address those separately if wanted.
3.5 `tests/access-banner.test.mjs`, `tests/icons.test.mjs`, and `tests/reader.test.mjs` currently assert the **old** strings at the exact locations named in the table above. These tests SHALL be updated to assert the new name, since they are pinning the defect, not a feature; no other test's expectations SHALL change.
