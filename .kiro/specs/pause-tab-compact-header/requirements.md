# Requirements: Pause this tab, and a compact icon header

## Introduction

A user on a page with something sensitive needs a quick, temporary way to stop the extension from seeing that tab, without losing the conversation or disabling the extension. Today the only options are closing the panel, switching tabs, or turning the extension off.

Both side panels get a **Pause** toggle for the current tab. To fit it in the header, the theme and Settings controls become compact icon controls, and Pause sits immediately left of the theme control.

What "seeing the tab" means differs:

- **Reader:** reading the page text (and selection) after an icon click, and sending it to the AI provider and, with routing, the decision provider.
- **Agent:** scanning the page for tools, offering them to the AI, and running them.

## Glossary

- **Paused tab:** a tab the user paused in this app. Pausing is per app: pausing in the Reader does not pause the Agent.
- **Header cluster:** the group of controls in the top-right corner of a side panel header.

## Requirements

### 1. Compact header cluster

1.1 Both panels SHALL show a header cluster in the top-right corner with, from left to right: **Pause**, **Theme**, **Settings**.

1.2 **Settings** SHALL be an icon button `⚙`, with the tooltip and accessible name "Settings". It SHALL open or focus the settings tab, as today.

1.3 **Theme** SHALL stay a native select showing the current theme's name. Its visible label SHALL be the icon `🎨`, with the accessible name "Theme" and the tooltip "Theme".

1.4 All three controls SHALL share one compact size: 26 px tall, 12 px text, small padding. Each click target SHALL be at least 24 × 24 px.

1.5 Agent: the **Settings** button SHALL move from the actions row into the header cluster. **Refresh tools** SHALL stay in the actions row.

1.6 Icons SHALL be text characters, not image files. Every icon-only control SHALL have a tooltip (`title`) and an accessible name (`aria-label`), and a visible focus outline.

1.7 The cluster SHALL fit on one line in a 320 px wide panel without overlapping the title.

### 2. Pause toggle

2.1 **Pause** SHALL be a toggle button: `⏸` with tooltip "Pause: stop <App> seeing this tab" when active, `▶` with tooltip "Resume: let <App> see this tab" when paused, with `aria-pressed` set to match.

2.2 Pausing SHALL apply to the current tab only, in the app where it was pressed.

2.3 A paused tab SHALL stay paused when the user switches away and back, opens Settings, or closes and reopens the side panel.

2.4 A paused tab SHALL be resumed only by pressing Resume. Closing the tab or restarting the browser SHALL clear the pause.

2.5 Pressing Pause SHALL immediately: cancel a reply that is being written, deny and close any open approval for that tab, and remove the page banner from that tab.

2.6 The Pause button SHALL be disabled when there is no current tab.

### 3. Reader while paused

3.1 The Reader SHALL NOT read the paused tab at all: no snapshot on open, on question, on page load, on Refresh, or after an icon click.

3.2 The Reader SHALL discard its current snapshot of the tab when it is paused.

3.3 Questions SHALL still work. The prompt SHALL say that page content is unavailable because the user paused the Reader on this tab, and that the model must say so if asked about the page.

3.4 No page text and no selection SHALL be sent to the AI provider, and routing SHALL NOT run, while the tab is paused.

3.5 Web search SHALL still work, and fetch approvals SHALL still apply. The page's own host SHALL no longer count as approved, because the page is not in view of the Reader.

3.6 Page context SHALL show `Page context: Paused` and hide the Refresh button.

### 4. Agent while paused

4.1 The Agent SHALL NOT scan the paused tab for tools, and SHALL NOT offer any page tool to the AI or run one, including manual Execute.

4.2 The tools list SHALL show `Paused. Resume to see this page's tools.`

4.3 The toolbar badge for that tab SHALL show `⏸` instead of a tool count.

4.4 Web search and the decision model SHALL still work. The page's host SHALL no longer count as approved for fetches.

4.5 The Agent's page scripts stay loaded in the tab but SHALL NOT be asked anything while paused.

### 5. Paused notice

5.1 While the current tab is paused, the panel SHALL show one line under the header: `⏸ Paused: <App> can't see this tab. Earlier messages may still contain page content.` followed by a **Clear chat** link-button.

5.2 **Clear chat** SHALL clear the conversation and the history sent to the model, as the chat's Clear button does.

5.3 The notice SHALL be announced to screen readers (`role="status"`).

### 6. Resume

6.1 Resume SHALL restore normal behavior at once. Reader: it reads the tab again if it still has page access, else asks for an icon click as today. Agent: it scans the tab again.

6.2 The page banner SHALL return once the app can see the tab again.

### 7. Unchanged

7.1 Switching to an unpaused tab SHALL behave as today.

7.2 Settings, saved notes, and the theme SHALL work the same while a tab is paused.

7.3 No new extension permissions.
