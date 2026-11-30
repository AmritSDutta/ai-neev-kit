# Implementation Plan: Theme selector in the side panel's top right corner

## Overview

Small change. Both side panels get a labelled theme `<select>` in the top right of their header. It reuses `mountThemePicker` and `applyTheme` from `shared/ui/theme.js` and the existing `theme` setting, so the panel and the options page stay in sync.

## Tasks

- [x] 1. Add the theme selector to the agent side panel
  - In `agent/sidebar.html`, add `<label for="theme-picker">Theme</label>` and `<select id="theme-picker">` to the `.agent-header`, after the existing buttons
  - In `agent/app.css`, place the label and select in the header's top right corner (no inline style)
  - In `agent/sidebar.js`, call `mountThemePicker($("theme-picker"), { value: settings.theme, onChange })`. The `onChange` applies the theme with `applyTheme(document, id)` and saves it with `store.saveSettings({ theme: id })`. In the existing `store.onChanged` handler, call the picker's `setValue(next.theme)`
  - Tests in `tests/agent.test.mjs`: the header has a labelled `#theme-picker` select with no inline style, and `agent/sidebar.js` mounts it and saves `theme`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3_

- [x] 2. Add the theme selector to the reader side panel
  - Same as task 1, in `reader/sidebar.html` (`.reader-bar`, next to the Settings button), `reader/app.css`, and `reader/sidebar.js`
  - Tests in `tests/reader.test.mjs`: the same checks as task 1
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3_

- [x] 3. Update the docs
  - `docs/agent/side-panel.mdx` and `docs/reader/side-panel.mdx`: add the theme selector to the header row of the layout table, and say it saves the same setting as the options page
  - `docs/settings.mdx` ("Theme"), `docs/agent/settings.mdx`, and `docs/reader/settings.mdx`: say the theme can also be changed from the side panel, and the two stay in sync
  - `docs/agent/overview.mdx` and `docs/reader/overview.mdx` ("What you see"): mention the selector
  - Check each changed page loads on the docs preview (`http://localhost:3333`)
  - _Requirements: 1.1, 2.2, 2.3_

- [x] 5. Fix after review: empty dropdown, and the theme selector left on the options page
  - In `shared/ui/theme.css`, set `color-scheme: dark` for the five dark themes and `light` for `paper`, and give `option` and `optgroup` the theme's surface and text colors
  - In `shared/ui/settings.js`, remove the Theme field; keep applying the saved theme and follow `store.onChanged`
  - Tests in `tests/ui.test.mjs`, and a check in a real browser
  - _Requirements: 4.1, 4.2_

- [ ] 4. Checkpoint: `npm run build`, `npm test`, and `npm run check` pass
  - _Requirements: 1.1, 2.1, 3.3_

## Notes

- Run `npm test` after each task. On Windows PowerShell, use `npm.cmd test`.
- (Changed after review.) The options page no longer has a theme picker.
- No new dependencies, no inline script or style, `textContent` only.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2"] },
    { "id": 1, "tasks": ["3"] },
    { "id": 2, "tasks": ["4"] }
  ]
}
```
