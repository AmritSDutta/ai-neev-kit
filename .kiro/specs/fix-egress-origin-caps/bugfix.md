# Bugfix Requirements Document

## Introduction

A security review found three ways a hostile page can get more than it should. The user chose surgical fixes for all three, and for the second finding only the history part (not the read-only or "Always allow" design).

1. **Same-site fetch carries the conversation.** The fetch approval (`shared/web/egress-guard.js`) checks only the host. An address on the tab's own host never asks, so an instruction planted in the page can make the model scrape `https://<page host>/?q=<the user's message>`, and the page's server receives it (Firecrawl or TinyFish only).
2. **The agent keeps the chat when the tab goes to another site.** History and "Always allow" grants are cleared on a tab switch only (`agent/tab-session.js`). After the same tab navigates from site A to site B, B's tools can be handed what the user said on A.
3. **Page data reaches the extension uncapped.** `sanitizeTool` caps a tool's name and description but not its `inputSchema`, and a tool result of any size is passed on. Both are cut later, after crossing into the side panel. This is CPU and memory, not disclosure.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the model asks to scrape or fetch an address on the tab's host, or on a host the user typed, THEN the system runs it with no prompt, even when the address carries a query string (`?…`) that the user never typed.

1.2 WHEN the agent's tab navigates to a page with a different top origin THEN the system keeps the chat history and the "Always allow" grants of the earlier site.

1.3 WHEN a page registers a tool with a very large `inputSchema`, or a tool returns a very large result, THEN the system passes it on whole from the content script.

### Expected Behavior (Correct)

2.1 WHEN a scrape or fetch address is on an allowed host and has a query string THEN the system SHALL ask first, unless that exact address appears in the user's message. An allowed address with no query string SHALL still run with no prompt. The approval reason SHALL say that the address carries data in it.

2.2 WHEN the agent's scan finds a top origin that differs from the last known top origin of the same tab THEN the system SHALL clear the chat history sent to the model, the "Always allow" grants, and the chat shown in the panel, and SHALL say so in the status line ("New site in this tab: the conversation was cleared."). An unknown or failed scan SHALL NOT count as a change.

2.3 WHEN the content script receives a tool list THEN `sanitizeTool` SHALL replace an `inputSchema` longer than 8,000 characters (serialized) with an open object schema. WHEN it receives a tool result longer than 32,000 characters (serialized) THEN it SHALL pass on the first 32,000 characters with a `[truncated N chars]` marker. The caps run in the content script (isolated world), not in the page runtime, which the page can change.

2.4 WHEN the work ships THEN the docs (`docs/security.mdx`, `docs/web-research.mdx` or the approval pages, `docs/limits.mdx` and the drift test for the two new constants, both manuals where they describe fetch approval or the agent's history) SHALL describe the new behavior. No new dependency or permission.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a fetch is to a host outside the tab's host and the user's message THEN the system SHALL CONTINUE TO ask first. Search tools SHALL CONTINUE TO run with no prompt.

3.2 WHEN the user switches tabs THEN the agent SHALL CONTINUE TO clear everything as today. A reload of the same site SHALL CONTINUE TO keep the chat.

3.3 WHEN a page tool is read-only, or its origin was given "Always allow" in this tab and site, THEN it SHALL CONTINUE TO run with no prompt (design kept by the user).

3.4 WHEN a schema or result is within its cap THEN it SHALL CONTINUE TO pass on unchanged.
