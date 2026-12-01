# Requirements: Tab access banner

## Introduction

Users should always know when the extension can see the tab they are on. Both apps draw a one-line banner across the top of the web page whenever they have access to that tab, and nothing when they do not. The banner is an overlay only: it changes none of the page's own content.

What "access" means differs:

- **Reader:** it can read a tab only after you click its icon there (`activeTab`). It has access exactly when the last page read succeeded.
- **Agent:** it may run on every site. It has access to a tab when the page answered its scan, so it knows the page's origin and can list and run the page's tools.

## Requirements

1. WHEN the app has access to the current tab THEN it SHALL draw a one-line banner fixed across the top of that page, above the page's content. Its background, text, and edge colors SHALL come from the user's chosen theme (surface, text, and warning colors), so it matches the theme. A long line SHALL be cut with `…`.
2. The banner SHALL name the app and the site, then say what that means, on the same line, for example `👁 The Reader can see this tab (example.com). Its text is sent to your AI provider each time you ask.`
   - Reader: `Its text is sent to your AI provider each time you ask.`
   - Agent: `It can list this page's tools and, with your approval, use them to change the page.`
   - A local file is shown as `a local file`. An unknown origin as `this page`.
3. WHEN the app loses access (tab switch, navigation, page access not granted, a page extensions cannot use, no tab) THEN the banner SHALL be hidden.
4. WHEN the Settings tab is active THEN the banner SHALL stay on the page tab the conversation belongs to.
6. The banner SHALL NOT change the page's content or styles, SHALL be unreachable by page CSS, SHALL let clicks through to the page, and SHALL remove itself within about 10 seconds after access ends or the side panel closes.
7. WHEN the theme changes THEN the banner SHALL take the new colors.
5. The banner SHALL be announced to screen readers when it appears (`role="status"`), and SHALL set text with `textContent` only.
