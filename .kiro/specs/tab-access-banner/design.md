# Design

- `shared/ui/access-banner.js`: `siteLabel(url)` and `accessBannerText({ app, url })`, the one line for `reader` or `agent`.
- `shared/ui/page-banner.js` (no `chrome.*`; the API is passed in as `ext`):
  - `pageBannerInPage(cmd)` runs in the page's top frame through `scripting.executeScript`. It is self-contained. It keeps one `<ai-neev-kit-banners>` element on `<html>` with a closed shadow root (`position: fixed; top: 0; z-index: 2147483647; pointer-events: none`) and one `<ai-neev-kit-banner data-app>` line per app, each with its own shadow root and `<style>`. Colors are accepted only as hex, `rgb()`, or `hsl()`. Each call sets a timer that removes the line after `ttlMs` unless called again.
  - `createPageBanner({ ext, app, getColors, textFor })`: `show(tabId, url)`, `hide()`, `refresh()`. `show` on a new tab removes the old tab's line first. A 4 s interval renews the line on the current tab with a 10 s TTL. A failed `executeScript` is ignored; the line then expires.
- Colors: each panel reads `--surface-2`, `--text`, and `--warn` from its own `document.body` with `getComputedStyle`, so the bar matches the chosen theme.
- Reader: `showContext()` calls `show(tabId, snapshot.url)` with a snapshot, else `hide()`. A theme change calls `refresh()`.
- Agent: `refreshTools()` calls `show(tabId, top)` when at least one frame answered, else `hide()`. `setTab()` calls `hide()` first. A theme change already triggers a rescan, which redraws it.
