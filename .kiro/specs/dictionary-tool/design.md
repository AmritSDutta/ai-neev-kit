# Design

## `shared/dictionary/index.js` (no extension APIs)

- `DICTIONARY_TOOL_NAME = "builtin_define_word"`, `DICTIONARY_URL = "https://api.dictionaryapi.dev/api/v2/entries/en/"`.
- `getDictionaryTools()` → `[DEFINITION]` with `READ_ONLY_ANNOTATIONS`.
- `isDictionaryTool(name)`, `resetDictionaryToolBudget()`, `DICTIONARY_BUDGET = { maxCalls: 10 }`.
- `cleanWord(word)` → the validated, lowercased word, or throws.
- `trimEntries(json)` → the trimmed result (requirement 3), or `null` when there are no meanings.
- `fallbackAdvice(settings)`: uses `activeWebIntegration(settings)` and `getWebTools(settings)` from `shared/web/registry.js` to name the active search tool (the one ending in `_search`), or the web-search-off sentence.
- `executeDictionaryTool(name, args, settings)`: budget, `cleanWord`, `requestJson({ provider: "Dictionary", url })`, 404 → not-found message, other errors → failure message, `trimEntries` null → not-found message.

## Apps

- Agent `tools.js`: the dictionary tool joins the built-ins after `builtin_read_page`. `routeTool` → `"dictionary"`, `executeRouted` → `executeDictionaryTool`. One prompt line. The side panel resets the budget each turn.
- Reader `tools.js`: `buildReaderTools` adds it; `executeReaderTool` routes it. `prompt.js` gains one line. The side panel resets the budget and badges it `dictionary`.
- The built-in caps (5 tools, 8,000 characters) still hold with page read, a two-tool web provider, decision, and dictionary.

## Tests

Trimming against the sample `hello` response, merging, caps, input validation, not-found and failure messages with and without web search, budget, routing in both apps, and the reader manifest host.
