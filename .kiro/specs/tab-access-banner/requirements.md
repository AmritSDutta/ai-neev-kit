# Requirements: Tab access banner

## Introduction

Users should always know when the extension can see the tab they are on. Both side panels get an orange banner at the very top whenever the app has access to the current tab, and no banner when it does not.

The banner is in the side panel, not on the web page. The reader promises never to change a page, and the agent changes a page only through the page's own tools with approval, so neither app draws on the page.

What "access" means differs:

- **Reader:** it can read a tab only after you click its icon there (`activeTab`). It has access exactly when the last page read succeeded.
- **Agent:** it may run on every site. It has access to a tab when the page answered its scan, so it knows the page's origin and can list and run the page's tools.

## Requirements

1. WHEN the app has access to the current tab THEN the side panel SHALL show a banner across the top, above the header, with an orange background and a darker orange edge, readable in all six themes.
2. The banner SHALL name the app and the site, for example `The Reader can see this tab (example.com)`, followed by one short line on what that means.
   - Reader: `Its text is sent to your AI provider each time you ask.`
   - Agent: `It can list this page's tools and, with your approval, use them to change the page.`
   - A local file is shown as `a local file`. An unknown origin as `this page`.
3. WHEN the app loses access (tab switch, navigation, page access not granted, a page extensions cannot use, no tab) THEN the banner SHALL be hidden.
4. WHEN the Settings tab is active THEN the banner SHALL keep describing the page tab the conversation belongs to.
5. The banner SHALL be announced to screen readers when it appears (`role="status"`), and SHALL set text with `textContent` only, with no inline styles.
