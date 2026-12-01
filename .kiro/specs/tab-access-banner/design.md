# Design

- `shared/ui/access-banner.js` (no `chrome.*`):
  - `siteLabel(url)`: the hostname for http(s), `a local file` for `file:`, else `this page`.
  - `accessBannerText({ app, url })`: `{ title, detail }` for `app` `reader` or `agent`.
  - `updateAccessBanner(node, info | null)`: fills and shows the banner, or hides and empties it.
- Markup: `<div id="access-banner" class="access-banner" role="status" hidden>` as the first child of each app's root, holding `strong.access-banner-title` and `span.access-banner-detail`.
- CSS in `shared/ui/theme.css`: `--access-bg`, `--access-edge`, `--access-text` set once for the dark themes and overridden for `paper`. A 👁 icon via the title text.
- Reader: `showContext()` already runs after every snapshot change. It calls `updateAccessBanner` with the snapshot URL when a snapshot exists, else null.
- Agent: `refreshTools()` calls it after the scan with the top frame's origin when at least one frame answered, else null. `setTab()` hides it at once, before the new scan.
