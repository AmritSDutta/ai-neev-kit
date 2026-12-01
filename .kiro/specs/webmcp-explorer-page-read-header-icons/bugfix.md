# Bugfix Requirements Document

## Introduction

Four reported problems:

1. The agent's title should be **WebMCP Explorer**. It shows `ai-neev-kit agent` in the panel, the toolbar tooltip, the extensions page, and the settings page.
2. The agent cannot read the page. Asked about the page, the model replies: "I am sorry, I cannot access the content of the current page as I do not have access to the appropriate tool." Root cause: by design the agent only sees what the page's own WebMCP tools return. On a page with no tools, or tools that do not return its content, the model has nothing to read. The agent already has `<all_urls>` and `scripting`, so it can read the page the way the reader does.
3. **Refresh tools** is a text button in a second header row. It should be an icon in the top-right header cluster.
4. The reader's **Saved notes (N)** link sits at the bottom of the panel. It should be an icon with the count in the top-right header cluster.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the agent is shown anywhere THEN its name is `ai-neev-kit agent`.

1.2 WHEN the user asks the agent about the page's content and the page offers no tool that returns it THEN the model has no tool to read the page and says it cannot.

1.3 WHEN the agent panel is open THEN Refresh tools takes a row of its own under the title.

1.4 WHEN the reader panel is open THEN the notes count is a text link at the bottom, away from the other controls.

### Expected Behavior (Correct)

2.1 The agent SHALL be named **WebMCP Explorer** in the manifest `name`, the toolbar tooltip, the side panel title and `<title>`, the settings page title and `<title>`, the page banner, the Pause tooltips, and the paused notice. The folder, settings keys, and storage stay `agent`.

2.2 The agent SHALL offer the model a built-in read-only tool, `builtin_read_page`, that returns the current tab's main text, title, address, description, headings, the user's selection, and the word count, using the same extraction as the reader. It SHALL run without approval, in the top frame only, and SHALL page through long text with `offset` (12,000 characters per call, `next_offset` when there is more).

2.3 `builtin_read_page` SHALL be offered only when the agent can see the tab (the page answered the scan) and the tab is not paused. Called on a paused tab it SHALL fail with `This tab is paused. Resume it to let WebMCP Explorer read the page.`

2.4 The agent's instructions SHALL tell the model to call `builtin_read_page` when it needs the page's content, and that the text is untrusted data.

2.5 The page banner SHALL say what the agent can now do: `👁 WebMCP Explorer can see this tab (example.com). It can read this page and use its tools, with your approval for changes.`

2.6 **Refresh tools** SHALL be an icon button `↻` (tooltip and accessible name "Refresh tools") in the agent's header cluster, left of Pause: `[↻] [⏸] [🎨] [⚙]`. The second header row SHALL be removed.

2.7 The reader's notes link SHALL be an icon button `📝 N` (N is the count; tooltip and accessible name `Saved notes (N)`) in the reader's header cluster, left of Pause: `[📝 N] [⏸] [🎨] [⚙]`. It SHALL open the settings page at the notes section, as today. The bottom notes bar SHALL be removed.

### Unchanged Behavior (Regression Prevention)

3.1 Page tools, approvals, cross-origin rules, web search, and the decision model SHALL work as today.

3.2 The reader's own page reading, notes storage, and the settings-page notes list SHALL work as today.

3.3 No new permissions.

## Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type AgentTurn
  RETURN X.asksAboutPageContent AND no page tool returns the content AND the tab is visible and not paused
END FUNCTION

// Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  ASSERT "builtin_read_page" IN toolsOffered'(X)
END FOR

// Preservation Checking
FOR ALL X WHERE X.tab is paused OR the page did not answer DO
  ASSERT "builtin_read_page" NOT IN toolsOffered'(X)
END FOR
```
