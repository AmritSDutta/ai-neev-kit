# Requirements: WebMCP tool check

## Introduction

A page registers WebMCP tools, and the agent lets a model call them. The agent today trusts what the page says about its tools: the name, description, input schema, and the `readOnlyHint` and `consequentialHint` flags. A tool the page marks `readOnlyHint: true` runs with no prompt (`agent/guard.js`). So a careless site gives a poor experience, and a hostile site can hide instructions in a description or call a destructive tool "read-only".

This feature adds a **Check tools** button to the agent's top panel. When the page has tools, the button runs a sanity check on the exposed tools. It then either **rates the implementation** with up to five short suggestions for improvement, or **marks the tools dangerous** and says why.

The check reads only the tool data the agent already has. It never runs a tool, never calls a model, and sends nothing anywhere. It is a heuristic review. It cannot prove that a site is safe.

## The standard the check follows

The check measures a site's tools against the WebMCP standard and Chrome's guidance for it. These are the reference sources, and every rule in `design.md` names the part of them it comes from:

- **WebMCP Chrome documentation:** <https://developer.chrome.com/docs/ai/webmcp>, with its companion pages "Best practices" (<https://developer.chrome.com/docs/ai/webmcp/best-practices>) and "Creating security-minded tools" (<https://developer.chrome.com/docs/ai/webmcp/secure-tools>).
- **WebMCP specification:** <https://webmachinelearning.github.io/webmcp/> (source: <https://github.com/webmachinelearning/webmcp>, read at commit `fbd0012`, 2026-11-29). The parts used are the `ModelContextTool` and `ToolAnnotations` definitions, the `registerTool()` validation steps, and the "Security and Privacy Considerations" section: tool poisoning, misrepresentation of intent, over-parameterization, output injection, and the mitigations.

Where the standard and these requirements differ, the standard is right and the requirements are corrected. The sources are linked from the result card and from `docs/agent/tool-check.mdx`. The Chrome documentation pages could not be fetched when this spec was written (HTTP 403); the facts taken from them come from the specification repository (`README.md`, `implementation-status.md`) and a published excerpt of the "secure tools" page. Task 1 reads them again.

## Requirements

### 1. The button
1.1 The agent's side panel header SHALL have a **Check tools** button in the top-right cluster, between **Refresh** and **Pause**, with an accessible name and a tooltip.
1.2 The button SHALL be enabled only when the current tab has at least one page tool in the list the panel shows, and the tab is not paused. Otherwise it SHALL be disabled, and its tooltip SHALL say why ("No page tools to check" or "This tab is paused").
1.3 The button SHALL follow the list: it becomes enabled when a scan finds tools, and disabled when the tab changes to one without tools, when the tools disappear, or when the tab is paused.
1.4 Clicking the button SHALL run the check at once and show the result in the chat area. It SHALL NOT start a model turn, add to the conversation history, or need an API key.

### 2. What is checked
2.1 The check SHALL cover the tools the panel lists: the tools of the top frame and, when **Include tools from cross-origin frames** is on, of other frames.
2.2 The check SHALL be a fixed set of rules over each tool's `name`, `description`, `inputSchema`, `annotations` (`readOnlyHint` and `consequentialHint`, the two the agent keeps), and origin, and over the list as a whole. The same input SHALL always give the same result.
2.3 The check SHALL NOT run any tool, call any model, or make any network request. Tool names, descriptions, and schema text are untrusted data. They SHALL be read as text and SHALL NOT be followed as instructions.
2.4 The agent's tool normalizer drops `title`, `outputSchema`, `untrustedContentHint`, and `debugging`. The check SHALL work with what the agent keeps and SHALL NOT change the normalizer. The rules that need the dropped fields are listed in `design.md` as later work.

### 3. The result when nothing is dangerous
3.1 The result SHALL show a score from 0 to 100 and a label (Good, Fair, Weak, or Poor), the page origin, and how many tools were checked.
3.2 The result SHALL show at most 5 suggestions, ordered by how many points each would add. Each SHALL be one short sentence (at most 110 characters) that names the tool or tools and says what to change.
3.3 WHEN the check finds nothing to improve THEN the result SHALL say so and show no suggestions.
3.4 WHEN more than 5 improvements exist THEN the result SHALL say how many more there are.

### 4. The result when something is dangerous
4.1 WHEN any danger rule matches THEN the result SHALL be marked **Dangerous** in place of a score, in a warning that uses text as well as color.
4.2 The warning SHALL list at most 5 reasons. Each SHALL name the tool and the rule, and quote the matching text (cut to 80 characters), so the user can see what triggered it.
4.3 The warning SHALL tell the user to be careful with this site's tools and to read each approval closely. It SHALL NOT claim the tools are certainly malicious.
4.4 A danger finding SHALL NOT be offset by a good score elsewhere. A site with twenty clean tools and one dangerous tool is dangerous.

### 5. Presentation
5.1 The result SHALL appear as one card in its own region of the panel, between the tool list and the chat, with a **Close** button. It SHALL NOT be added to the conversation or cleared by **Clear chat**. Running the check again SHALL replace the earlier card.
5.2 Every value SHALL be set with `textContent`. Tool text SHALL never be inserted as markup, and nothing SHALL use inline styles or load a remote resource.
5.3 The card SHALL say that this is a heuristic check of tool descriptions and schemas, that it does not run the tools, and that it cannot prove they are safe. It SHALL name the two reference sources above and link to them.
5.4 The card SHALL be reachable and readable with a keyboard and a screen reader, and the result SHALL be announced.
5.5 The card SHALL work in all six themes.
5.6 WHEN the tab or its tool list changes after a check THEN the card SHALL be removed, because it no longer describes what is on screen.

### 6. Safety of the check itself
6.1 The check SHALL be local and deterministic, so a page cannot talk a model into a good rating.
6.2 A tool with an extremely long name, description, or schema SHALL NOT make the check slow. Text is cut before matching, the work is bounded by the existing caps (2,000 characters of description, 8,000 of schema) and by the first 100 tools, and schema walks stop at depth 4.
6.3 The check SHALL NOT change what the model can call, or the approval rules. A dangerous verdict is shown to the user only.

### 7. Unchanged behavior
7.1 The tool list, **Refresh**, **Pause**, approvals, and budgets SHALL work as before.
7.2 No new permission, host permission, dependency, or setting SHALL be added.

### 8. Documentation
8.1 `docs/agent/side-panel.mdx`, `USER_MANUAL_AGENT.md`, and the README SHALL describe the button and how to read the result.
8.2 A docs page, `docs/agent/tool-check.mdx`, SHALL list every rule with its severity, what it looks for, and the part of the standard it comes from.
8.3 The new limits SHALL be on `docs/limits.mdx` and covered by the drift test.

### 9. Where the code goes
9.1 The check, its rules, its scoring, the card, and the button logic SHALL be new files, in a new folder `agent/tool-check/`, with their own stylesheet and tests.
9.2 Existing files SHALL change only where they must refer to the new code: the button and result region in `agent/sidebar.html`, the mounting and one update call in `agent/sidebar.js`, the one test that pins the header's button order, the docs navigation and the existing pages that list the header buttons and the limits, and the drift test's list of limits. The exact list is in `design.md`.
9.3 `shared/`, `agent/guard.js`, `agent/tools.js`, and the manifest SHALL NOT change.
