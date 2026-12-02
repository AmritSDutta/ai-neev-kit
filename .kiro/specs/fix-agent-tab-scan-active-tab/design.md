# Agent Tab Scan Bugfix Design
## Overview
`getAllFrames` in `agent/frames.js` calls `executeScript` without host access and returns `[]` on failure, so the panel cannot scan tabs like news.google.com. Not chosen, per the user: content-script frame reporting.
## Glossary
- **Bug_Condition (C)**: https tab scanned via `executeScript` with no host permission and no `activeTab` grant.
- **Property (P)**: Frames, or no frames plus one named reason.
- **Preservation**: Behavior outside C that must not change.
## Bug Details
### Bug Condition
```
FUNCTION isBugCondition(input)
  INPUT: input of type TabScan
  OUTPUT: boolean
  RETURN input.tab.url is https AND NOT hostPermissionCovers(input.tab.url)
         AND NOT input.hasActiveTabGrant
END FUNCTION
```
Example: news.google.com shows "Tab origin unknown." and no badge.
## Expected Behavior
### Preservation Requirements
**Unchanged Behaviors:**
- `content_scripts` matches and the nine API `host_permissions`
- Pause and session behavior; reader manifest
- `shared/webmcp` has no `chrome.*`
## Hypothesized Root Cause
Unverified. Step 0: run the console check from `bugfix.md`. Suspected: `executeScript` lacks host access and the error is swallowed.
## Correctness Properties
Property 1: Bug Condition - Named reason or frames

_For any_ input where the bug condition holds (isBugCondition returns true), the fixed scan SHALL return frames or one reason category, and the panel SHALL show it.

**Validates: Requirements 2.2, 2.3, 2.4, 2.5**

Property 2: Preservation - Unchanged behavior

_For any_ input where the bug condition does NOT hold (isBugCondition returns false), the fixed code SHALL produce the same result as the original, preserving the behaviors above.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7**
## Fix Implementation
1. `agent/manifest.json`: add `activeTab` to permissions.
2. `agent/background.js`: `openPanelOnActionClick: false`; `action.onClicked` calls `sidePanel.open` before any await, then sends `AGENT_ACCESS_GRANTED` so sidebar and badge rescan.
3. `getAllFrames` throws `FrameScanError` (`accessNotGranted`, `restricted`, `loading`, `error`). Panel shows one fixed `textContent` message per category; badge "?" when not granted; `builtin_read_page` uses the same path.
4. Update tests (`makeFrameApi`, `tests/reader.test.mjs` agent-no-activeTab, `tests/agent.test.mjs` manifest) and docs (`side-panel.mdx`, `permissions.mdx`, `docs/PLAN.md`, new `docs/DECISIONS.md` entry).

Costs: re-click after tab switch or navigation; "?" on unclicked tabs; install warning stays.
## Testing Strategy
Needs a real browser: root cause, grant lifetime across reload and SPA navigation, whether the localhost demo fails today (req 3.1), `sidePanel.open` from `onClicked`.
### Unit Tests
- Classifier maps fixture errors to one category; click handler order; badge text.
### Property-Based Tests
- Seeded loop: successful scans match the original output.
### Integration Tests
- Manual in Chrome 116+: click icon, switch tab, navigate, `chrome://extensions`.
