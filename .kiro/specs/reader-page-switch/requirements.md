# Requirements: Reader page switch and a tidier Page context row

## Introduction

The Topics page could only be reached by analyzing a page, so saved graphs could not be opened on their own, and the Topics page had no way back to Settings. The side panel's Page context box had its two checkboxes on separate lines and a text Refresh button at the bottom.

User decisions: a switch with Settings, Topics, and Notes; Topics greyed out with the tooltip "Turn on Topics in Settings" while it is off; the two checkboxes stay where they are (side panel and the Language model tab) and work as before, only side by side; Refresh becomes an icon on the "Page context: …" row; nothing else changes for these options. A fourth "Page context" item and moving the checkboxes to the settings page were considered and dropped.

## Requirements

1. The settings page and the Topics page SHALL show a switch, centred at the top, with **⚙ Settings**, **🗺 Topics**, **📝 Notes**, in that order. The page shown now SHALL be marked (`aria-current="page"`). The icons SHALL be hidden from screen readers.
2. On the settings page, Settings SHALL scroll to the top, Notes SHALL scroll to Saved notes, and Topics SHALL open the Topics page in its own tab, or focus the one already open. On the Topics page, Settings and Notes SHALL open the settings page (Notes at `#notes`) in the settings tab, or the one already open, so the open graph stays.
3. WHILE Show Topics is off THEN 🗺 Topics on the settings page SHALL be greyed out, `aria-disabled="true"`, focusable, with the tooltip `Turn on Topics in Settings`, and SHALL do nothing when chosen. WHEN the setting changes (saved here or anywhere else) THEN the switch SHALL follow at once.
4. The side panel's Page context box SHALL put **Include my selection** and **Route with decision model** on one row (wrapping on a very narrow panel). They SHALL keep their labels, their instant saving, and the routing hint.
5. Refresh SHALL be an **↻** icon button (`aria-label="Refresh page context"`) at the right end of the "Page context: …" row, outside the summary so a click does not open or close the box, and SHALL be hidden while the tab is paused.
6. The agent's settings page SHALL show its own switch, centred at the top, with **⚙ Settings** (scrolls to the top) and **🩺 Tool check** (scrolls to the Tool check section). Its code SHALL be a separate copy in `agent/page-switch.js` (owner's choice for now); the styles are the shared ones.
7. The settings page's Language model tab SHALL not change. The agent changes only by requirement 6. No new permission or dependency; theme variables only; `textContent` only.
