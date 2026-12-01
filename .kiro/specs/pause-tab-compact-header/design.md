# Design

## Pause state: `shared/ui/pause-store.js`

`createPauseStore({ area, app })`, with `area` set to `chrome.storage.session` by the apps and a fake in tests. Key: `<app>PausedTabs`, a list of tab IDs.

- `isPaused(tabId)`, `setPaused(tabId, on)`, `forget(tabId)`, `onChanged(cb)`.
- `storage.session` survives closing the panel and is cleared when the browser restarts (requirements 2.3 and 2.4). It needs no new permission.
- Each panel calls `forget` on `tabs.onRemoved`. The agent's service worker does the same, so a closed tab never stays in the list.

## Header cluster

Markup in both `sidebar.html` (same order and classes):

```html
<div class="header-cluster">
  <button id="pause-tab" type="button" class="icon-button" aria-pressed="false" aria-label="Pause" title="Pause">⏸</button>
  <div class="theme-control">
    <label for="theme-picker" class="icon-label" title="Theme"><span aria-hidden="true">🎨</span><span class="visually-hidden">Theme</span></label>
    <select id="theme-picker" class="compact"></select>
  </div>
  <button id="open-settings" type="button" class="icon-button" aria-label="Settings" title="Settings">⚙</button>
</div>
```

`shared/ui/theme.css` gains:
- `.header-cluster { display: flex; align-items: center; gap: 4px; }`
- `.icon-button { min-width: 26px; height: 26px; padding: 0 6px; font-size: 14px; line-height: 1; }`
- `.theme-control select.compact { height: 26px; padding: 0 4px; font-size: 12px; }`
- `.visually-hidden` (the standard clip pattern, no inline style).
- `.icon-button[aria-pressed="true"]` uses the warning color for its border and text, so a paused tab is visible at a glance.

The reader's `.bar-controls` and the agent's `.theme-control` placement are replaced by `.header-cluster`. The agent's `#open-settings` leaves `.actions`.

## Pause button: `shared/ui/pause-button.js`

`mountPauseButton({ button, appName, onToggle })` returns `{ set(paused), setEnabled(on) }`. It renders the icon, `aria-pressed`, `aria-label`, and tooltip from requirement 2.1. DOM only.

## Paused notice

A `<div id="paused-notice" class="paused-notice" role="status" hidden>` under the header in both panels, with the text from 5.1 and a `button.link-button` **Clear chat** that calls the chat's `clear()` and the app's history reset. Colors from the theme: background `--surface-2`, a left edge in `--warn`.

## Reader

- `refreshSnapshot()` returns early with `snapshot = null` and `snapshotMessage = "Paused"` when the tab is paused. This covers open, question, page load, Refresh, and the icon-click message, because they all go through it.
- `runTurn()` passes `paused: true` to `buildSystemInstruction`, which replaces the snapshot block with the paused sentence (3.3). `routeWithDecision` is skipped. The egress guard gets no page host (3.5).
- `onToggle(on)`: `setPaused`, `gate.cancel()`, `approval.cancelAll()`, `pageBanner.hide()`, drop the snapshot, then `showContext()`. On resume, `refreshSnapshot()`.
- `context-panel.js` hides Refresh when paused.

## Agent

- `refreshTools()` returns early when paused: empty tool list with the paused notice (4.2), `session.setTools([])`, `pageBanner.hide()`.
- `runTurn()` builds tools with no page tools when paused. `guardedExecute` and the manual Execute path refuse with `This tab is paused. Resume it to use page tools.` (4.1).
- `onToggle(on)`: `setPaused`, `gate.cancel()`, `approval.cancelAll()`, `pageBanner.hide()`, then `refreshTools()`.
- `background.js` reads the same session key. `updateBadge(tabId)` sets `⏸` for a paused tab and skips the scan. It reacts to `storage.onChanged` for the key.

## Why these choices

- **Per tab, per app, session only.** Matches "temporarily, for this sensitive page" without a settings screen. A saved per-site block list can come later on the same store.
- **Native select for Theme.** An icon-only theme button would hide the active theme and need a custom, accessible menu. The select keeps keyboard and screen-reader support.
- **Cancel on pause.** The only way to promise that nothing more about the page is sent after the click.
- **Honest limits.** Pause works only going forward. What was sent before is not recalled, hence the Clear chat link. The agent's scripts stay loaded but idle, because unloading them needs a reload.
