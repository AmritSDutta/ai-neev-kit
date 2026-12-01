# Design

- `shared/ui/access-banner.js` (no `chrome.*`):
  - `siteLabel(url)`: the hostname for http(s), `a local file` for `file:`, else `this page`.
  - `accessBannerText({ app, url })`: the one line for `app` `reader` or `agent`.
  - `updateAccessBanner(node, info | null)`: sets the line as `textContent` and `title` and shows the banner, or hides and empties it.
- Markup: `<div id="access-banner" class="access-banner" role="status" hidden>` as the first child of each app's root. One text line, no child elements.
- CSS in `shared/ui/theme.css`: `background: var(--warn)`, `color: var(--bg)`, `white-space: nowrap`, `text-overflow: ellipsis`. No fixed colors, so the theme decides. The 👁 icon is part of the text.
- Reader: `showContext()` already runs after every snapshot change. It calls `updateAccessBanner` with the snapshot URL when a snapshot exists, else null.
- Agent: `refreshTools()` calls it after the scan with the top frame's origin when at least one frame answered, else null. `setTab()` hides it at once, before the new scan.
