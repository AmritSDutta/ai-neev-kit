# Requirements: A saved WebMCP baseline for Check tools, and a 10-item report

## Introduction

**Check tools** (`.kiro/specs/webmcp-tool-check/`, `.kiro/specs/tool-check-settings-panel/`) asks the user's language model to review a page's WebMCP tools. The extension holds no rules. The reviewer prompt names two URLs and tells the model to read them. When web search is off, or a page cannot be read, the model judges from memory, and the card says so.

This feature makes three small changes, in this order, each safe without the next:

1. **A longer report.** The review keeps up to 10 suggestions and up to 10 reasons instead of 5.
2. **A saved baseline.** One read-only tool, `builtin_webmcp_standard`, gives the reviewer a short, dated set of basic WebMCP rules, with links to the live standard. It exists only inside the tool check. It never replaces the live pages: where the two differ, the live pages win.
3. **A truthful card.** When the reviewer used the saved rules, the card and the settings section say so, with the date.

Source of the rules: the spec's own text (`webmachinelearning/webmcp`: the README "Best Practices" section and the `ToolAnnotations` definitions in `index.bs`), read on 2026-12-03. The spec is a Draft Community Group Report with no version number, so the baseline is identified by the spec repository's latest commit at that time (`7567116`, 2026-12-02), the date it was saved, and a revision number of its own.

## Requirements

### 1. A longer report (suggestions and reasons up to 10)
1.1 `MAX_SUGGESTIONS` and `MAX_REASONS` in `agent/tool-check/parse.js` SHALL be 10. A reply with more is cut to 10 and the rest are counted in `moreSuggestions` and `moreReasons`, as today.
1.2 The reviewer instruction in `agent/tool-check/prompt.js` SHALL ask for at most 10 short suggestions, not 5.
1.3 The side panel's short card SHALL still show at most 2 items (`SHORT_CARD_MAX_ITEMS` is unchanged). The settings page SHALL still show every kept item.
1.4 No other cap SHALL change: `MAX_SUGGESTION_CHARS` (110), `MAX_QUOTE_CHARS` (80), `MAX_RAW_CHARS`, `MAX_REVIEWED_TOOLS`, `MAX_DATA_CHARS`, the stored-origin limit, and the model-call limits stay as they are.

### 2. The saved baseline tool
2.1 There SHALL be one tool, `builtin_webmcp_standard`, with `annotations: { readOnlyHint: true, consequentialHint: false }` and an empty input schema (no arguments).
2.2 Its result SHALL be the same on every call and SHALL contain: the name of the standard, `specCommit`, `savedOn` (a `YYYY-MM-DD` date), `rulesRevision` (a whole number), `rules` (a list of `{ id, rule, source }`), `links` (the live sources), and one sentence saying that the rules are a saved baseline and that the live pages decide when they differ.
2.3 The rules SHALL be short and basic, about 10, each at most 160 characters, and each SHALL have a `source` that names where it came from. A rule SHALL be included only if its wording was confirmed in the spec text on the date it was saved. The first revision SHALL contain these rules:
- one job per tool, with no overlapping tools;
- a precise verb in the name that says what happens;
- a description that says what the tool does and when to use it, in positive wording;
- a description on every input parameter, and plain words in enums, not internal IDs;
- accept raw user input where reasonable, so the model does not compute or convert;
- a loose schema, strict checks in `execute`, and clear errors the agent can act on;
- a small tool count, registered for the current page state;
- re-register a tool when its name, description or schema change;
- `readOnlyHint` is true only for a tool that changes no state;
- `consequentialHint` is true for a tool whose action is significant, real-world or not reversible.
2.4 The rules SHALL NOT include `untrustedContentHint`, `debugging`, or the declarative form attributes. The reviewer is not shown them (`agent/tool-check/prompt.js` passes only the two hints the agent keeps), so a rule about them would give false suggestions.
2.5 `links` SHALL list the spec (<https://webmachinelearning.github.io/webmcp/>), the Chrome overview (<https://developer.chrome.com/docs/ai/webmcp>), the Chrome best-practices page (<https://developer.chrome.com/docs/ai/webmcp/best-practices>), and the Chrome secure-tools page (<https://developer.chrome.com/docs/ai/webmcp/secure-tools>).
2.6 The tool SHALL make no network request, read no page data and no setting, and write nothing.
2.7 The tool SHALL be declared only in `runToolCheck`. It SHALL NOT be declared in the agent's chat, in the reader, or in any built-in tool list, and it SHALL NOT use the web-tool budget or go through the egress guard.
2.8 The reviewer SHALL be able to call it when web search is off. With no web tool, the tool list sent to the model SHALL still contain this one tool.
2.9 `REVIEWER_INSTRUCTION` SHALL get one added sentence: call `builtin_webmcp_standard` first, treat its rules as a baseline, and follow the live pages where they differ. Every existing sentence of the instruction SHALL stay, each source URL SHALL still appear exactly once, and the instruction SHALL NOT contain the rule texts or the terms `readOnlyHint`, `consequentialHint`, `untrustedContentHint`, `128 characters` or `inputSchema` (`tests/tool-check.test.mjs` checks this).
2.10 The tool's description SHALL follow the built-in tool rule from `fix-tool-descriptions`: say what it does and returns, repeat nothing from the system prompt or the schema.
2.11 `STANDARD_URLS`, `STANDARD_HOSTS`, `hostsRead`, and the line from `standardLine` about reading the live pages SHALL NOT change. Calling this tool SHALL NOT count as having read the current standard.

### 3. The card says when saved rules were used
3.1 `runToolCheck` SHALL return a `baseline` field: `{ savedOn, rulesRevision }` when the model called the tool during the review, otherwise `null`.
3.2 The stored record SHALL hold `baseline` (the same two fields, or `null`). A record saved before this feature, with no `baseline`, SHALL load with `baseline: null`.
3.3 WHEN `baseline` is set THEN the short card and the settings section SHALL show one extra line, for example "Also used the saved WebMCP rules from 2026-12-03 (revision 1). The live pages are the current standard." WHEN it is `null` THEN no line SHALL be added.
3.4 The extra line SHALL be set with `textContent`, SHALL be separate from the standard line, and SHALL NOT change what that line says.

### 4. Unchanged behavior
4.1 What the review sends, which tools it may call, the approval and budget rules, the 8-step limit, and the parsing of the reply SHALL NOT change, except for requirements 1 and 2.9.
4.2 `shared/` SHALL NOT change. `sanitizeTool` keeps only `readOnlyHint` and `consequentialHint`.
4.3 The agent's chat tool list, `TOOL_BUDGETS`, and every other built-in tool SHALL NOT change.
4.4 No new permission, host permission or dependency SHALL be added.
4.5 Existing tests SHALL keep passing, except those that state the old value 5 for the two caps, which this feature changes on purpose.

### 5. Keeping the baseline current
5.1 `agent/tool-check/standard.js` SHALL start with a comment that says how to refresh the rules: re-read the spec, edit the rules, and update `specCommit`, `savedOn` and `rulesRevision` together.
5.2 A test SHALL check that `savedOn` is a valid `YYYY-MM-DD` date, that `rulesRevision` is a whole number, that every rule has an `id`, a `rule` of at most 160 characters and a `source`, and that the ids are unique. It SHALL NOT compare the date with the current date, so the suite never fails because time passed.

### 6. Documentation
6.1 `docs/agent/tool-check.mdx` SHALL describe the saved baseline, that it is a fallback and never replaces the live pages, the extra card line, and the change from 5 to 10 items.
6.2 `docs/limits.mdx` SHALL show 10 for the two caps and still show 2 for the short card. `USER_MANUAL_AGENT.md` SHALL match.
6.3 `docs/DECISIONS.md` SHALL record that the extension now holds a small, dated copy of basic rules as a fallback, which changes the earlier "no copy of its rules" decision, and why: it works with web search off or a blocked page, and the live pages still win.
6.4 The docs SHALL NOT state exact counts of rules or tests. Fixed limits such as 10 and 160 are exact.

### 7. Where the code goes
7.1 One new module, `agent/tool-check/standard.js`: the data and the tool functions (`getStandardTools`, `isStandardTool`, `executeStandardTool`), with no `chrome.*` call.
7.2 Existing files change only for wiring: `agent/tool-check/run.js`, `agent/tool-check/prompt.js`, `agent/tool-check/parse.js`, `agent/tool-check/store.js`, `agent/tool-check/view.js`, `agent/tool-check/controller.js` (pass `baseline` through), and the docs and tests above.
