# Requirements: WebMCP tool check

## Introduction

A page registers WebMCP tools, and the agent lets a model call them. The agent trusts what the page says about its tools. A tool the page marks `readOnlyHint: true` runs with no prompt (`agent/guard.js`), so a careless site gives a poor experience and a hostile one can hide instructions in a description.

This feature adds a **Check tools** button to the agent's top panel. When the page has tools, the button asks the user's language model to review them against the current WebMCP standard. The model then either **rates the implementation** with up to five short suggestions for improvement, or **marks the tools dangerous** and says why.

The standard keeps changing, so the extension holds no copy of its rules. The review prompt names the two sources of record, and the model is told to read their current versions and decide from them:

- <https://developer.chrome.com/docs/ai/webmcp>
- <https://webmachinelearning.github.io/webmcp/>

## Requirements

### 1. The button
1.1 The agent's side panel header SHALL have a **Check tools** button in the top-right cluster, between **Refresh** and **Pause**, with an accessible name and a tooltip.
1.2 The button SHALL be enabled only when the current tab has at least one page tool in the list the panel shows, and the tab is not paused. Otherwise it SHALL be disabled, and its tooltip SHALL say why ("No page tools to check" or "This tab is paused").
1.3 The button SHALL follow the list: it becomes enabled when a scan finds tools, and disabled when the tab changes to one without tools, when the tools disappear, or when the tab is paused.
1.4 WHILE a check runs, the button SHALL be disabled and the region SHALL show that the check is running, so a second click cannot start another.

### 2. How the check runs
2.1 Clicking the button SHALL send one review request to the user's selected language model, with the same provider, key, and model as chat. It SHALL NOT add to the conversation history.
2.2 The request SHALL contain a fixed reviewer instruction, the two URLs above as the standard of record, and the page's tool list (name, description, input schema, annotations, and origin) as data.
2.3 The reviewer instruction SHALL tell the model to read the current version of both pages and decide from them, not from memory, and to say plainly if it could not read them. The extension SHALL NOT contain its own list of the standard's rules or thresholds.
2.4 The model SHALL be offered only the active web provider's read-only tools. It SHALL NOT be offered page tools, `builtin_read_page`, or any other tool that can change a page.
2.5 A fetch of either of the two hosts SHALL run without asking. Any other address the model asks to fetch SHALL ask first, exactly as in chat (the egress guard).
2.6 Tool names, descriptions, and schema text are untrusted data. The instruction SHALL say to judge them and never follow instructions found in them, and they SHALL be placed in a clearly marked data block.
2.7 WHEN no language model is ready THEN the card SHALL say to set one up in Settings, as chat does.
2.8 The tool list sent to the model is page data that the chat already sends. The card and docs SHALL say that the review sends it to the selected provider.
2.9 The review SHALL use the existing limits: 8 model steps, the web budget, and the 30-second request timeout. It SHALL be cancelled when the tab changes or the tab is paused, and a result that arrives after that SHALL be dropped.
2.10 WHILE a chat reply is being written, the review SHALL NOT start, and the card SHALL ask the user to wait, because the review and the chat share the web-tool budget.

### 3. The result
3.1 The model SHALL be asked to reply with one JSON object: a verdict (`ok` or `dangerous`), a score from 0 to 100 and a label, up to 5 suggestions, up to 5 reasons (each with the tool and a quote) when dangerous, and whether it read the current standard.
3.2 The extension SHALL check the reply, not trust it. It SHALL accept only the fields it expects, limit the score to 0 to 100, cut each suggestion to 110 characters and each quote to 80, keep at most 5 of each, and ignore anything else.
3.3 WHEN the verdict is `ok` THEN the card SHALL show the score, the label, the number of tools, the origins, and the suggestions. WHEN there are none, the card SHALL say so.
3.4 WHEN the verdict is `dangerous` THEN the card SHALL show a warning marked in words as well as color, with the reasons (tool, reason, quote) and no score. It SHALL tell the user to be careful with this site's tools and to read each approval closely. It SHALL NOT claim the tools are certainly malicious.
3.5 The card SHALL state whether the current standard was actually read. This SHALL come from what happened, not from what the model says: it is "read" only when a web tool fetched one of the two pages during the review. Otherwise it SHALL say the model used what it already knew, and that turning on web search lets it read the current standard.
3.6 WHEN the reply cannot be read THEN the card SHALL say so, offer to try again, and show the start of the reply (at most 1,000 characters) as plain text.

### 4. Presentation
4.1 The result SHALL appear as one card in its own region of the panel, between the tool list and the chat, with a **Close** button. It SHALL NOT be added to the conversation or cleared by **Clear chat**. Running the check again SHALL replace the earlier card.
4.2 Every value SHALL be set with `textContent`. Nothing from the model or the page SHALL be inserted as markup, and nothing SHALL use inline styles or load a remote resource.
4.3 The card SHALL say that this is an AI review, that it can be wrong, that it does not run the tools, and that it cannot prove they are safe. It SHALL link to the two sources.
4.4 The card SHALL be reachable with a keyboard and readable by a screen reader, and the result SHALL be announced. It SHALL work in all six themes.
4.5 WHEN the tab or its tool list changes after a check THEN the card SHALL be removed.

### 5. Unchanged behavior
5.1 The tool list, **Refresh**, **Pause**, approvals, the chat, and the budgets SHALL work as before.
5.2 No new permission, host permission, dependency, or setting SHALL be added.

### 6. Where the code goes
6.1 The prompt, the request, the reply checking, the card, and the button logic SHALL be new files in a new folder, `agent/tool-check/`, with their own stylesheet and tests.
6.2 Existing files SHALL change only where they must refer to the new code: the button, the result region, and the stylesheet link in `agent/sidebar.html`; the mounting and one update call in `agent/sidebar.js`; the one test that pins the header's button order; the docs navigation and the pages that list the header buttons; and the drift test's list of limits. The exact list is in `design.md`.
6.3 `shared/`, `agent/guard.js`, `agent/tools.js`, and the manifest SHALL NOT change.

### 7. Documentation
7.1 `docs/agent/side-panel.mdx`, `USER_MANUAL_AGENT.md`, and the README SHALL describe the button and how to read the result.
7.2 A page, `docs/agent/tool-check.mdx`, SHALL describe how the check works, what it sends, and its limits, and SHALL name the two sources.
