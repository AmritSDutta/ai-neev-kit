---
inclusion: fileMatch
fileMatchPattern: ["shared/**/*", "agent/**/*", "reader/**/*", "tests/**/*", "scripts/**/*", "public/**/*", "docs/**/*", "**/*.json", "**/*.md"]
---

# ai-neev-kit project rules

## Purpose
ai-neev-kit is a public, dependency-light Chrome MV3 repository with three top-level code folders: `shared/` (one AI library), `agent/` (WebMCP tool extension), and `reader/` (page chat and web research extension). `docs/PLAN.md` holds the full spec. This file summarizes it.

## Constraints
- C1: Chrome Manifest V3, minimum Chrome 116.
- C2: Plain JavaScript ES modules. No TypeScript, React, Vue, or CSS frameworks.
- C3: Exactly one dev dependency: `esbuild`. The only runtime dependency is `markdown-it` (formats model replies; bundled by esbuild, used only in `shared/ui/markdown.js`). Add no other runtime dependency.
- C4: Extension pages obey the manifest CSP: no inline `<script>`, no inline `style=`, no remote resources.
- C5: Every value from a page, a bridge, or a web API is rendered with `textContent`. Never `innerHTML`.
- C6: All API keys are encrypted at rest with AES-GCM-256 using a non-extractable key in IndexedDB before being written to `chrome.storage.local`.
- Stored names: every value an app stores starts with `reader_` (Reader) or `explorer_` (Agent). Use `storedName(app, name)` from `shared/data/storage-names.js`; the settings store maps setting names itself.
- C7: Model-initiated page mutations require explicit user approval. Built-in web and decision tools never change a page and may run without approval, except a model-chosen fetch or scrape of an address the user did not choose, which asks first (see the web provider rules).
- C8: All external HTTP calls use `https`. `http` is allowed only for loopback hosts (`localhost`, `127.0.0.1`, `[::1]`) in custom LLM base URLs.
- C9: The repository must be public with an MIT `LICENSE`, and `.kiro/` must be committed (never gitignored).
- C10: No secrets, `.env` files, or personal data are committed.
- C11: Total tool declarations sent to an LLM are capped at 23 tools and 44,000 characters (page tools 15 and 32,000; built-ins 8 and 12,000), see `TOOL_LIMITS` in `shared/llm/schema.js`.
- C12: Every network request has a timeout and every tool result is size-capped.
- C13: `shared/webmcp/` contains all WebMCP discovery/execution logic and never imports `chrome.*`; apps supply transport.

## Layout
- `shared/llm/`: `providers.js` (Gemini and OpenAI-compatible chat, tool loop), `schema.js` (tool conversion and caps), `prompt.js` (base system instructions).
- `shared/web/`: `registry.js` (enable flags, routing), `firecrawl.js`, `tavily.js`, `tinyfish.js`, `result.js` (normalization, truncation), `url-guard.js` (scrape/fetch URL validation).
- `shared/decision/`: `index.js` (active provider, `decide()`), `jev.js`, `gemini.js`, `openai.js`, `tool.js` (`builtin_decide`).
- `shared/webmcp/`: `index.js`, `protocol.js`, `tool-model.js`, `page-runtime.js`, `content-client.js`.
- `shared/data/`: `crypto.js` (AES-GCM vault), `settings.js` (store and defaults).
- `shared/ui/`: `chat.js`, `markdown.js` (reply formatter: markdown-it tokens to DOM, no `innerHTML`), `settings.js`, `theme.js`, `theme.css`.
- `agent/` and `reader/`: each has a manifest, source files, `app.css`, and a `dist/` build output folder (gitignored; made by `npm run build`). Apps import `shared/` by relative path; esbuild inlines it into `dist/`.
- `public/`: dependency-free playground pages and scripts. No build step.
- `scripts/`: `build.mjs`, `package.mjs`, `check.mjs`.
- `tests/`: `node --test` suites only. Mock `fetch`; never use live keys.
- Root: `server.js`, `package.json`, `README.md`, `LICENSE`, `DISCLOSURE.md`, `KIRO_USAGE.md`, `SUBMISSION.md`.
- Docs: `docs/` holds the documentation site, `docs/PLAN.md` (the full spec), and `docs/DECISIONS.md` (choices the plan left open).

## Web provider rules (`shared/web/registry.js`)
- `webSearchEnabled` is the master flag. `webSearchProvider` is exactly one of `none`, `tavily`, `firecrawl`, `tinyfish`.
- `activeWebIntegration` returns a provider only when `webSearchEnabled === true`, the provider is not `none`, and its key is non-empty. Tavily is the exception: with an empty key it still runs, in keyless mode.
- Keys for other providers are retained but never declared or executed.
- Switching providers is atomic. Never expose tools from two web providers.
- `executeWebTool` rejects a non-active provider's tool with `"<Provider> is not the active web search provider."`
- `builtin_firecrawl_scrape` and `builtin_tinyfish_fetch` need approval unless every URL's host is the active tab's host or was typed in the user's current message. Hosts from search results never count. Allow once or Deny only, no answer in 60 s is Deny, and a denied call sends nothing and does not use the budget. Both apps use `shared/web/egress-guard.js`. Search tools are not gated.
- Per-turn budget: 10 built-in calls and 60,000 returned characters. Exceeding it throws `"Built-in web tool budget exceeded for this turn."`

## Decision provider rules (`shared/decision/index.js`)
- `decisionProvider` is exactly one of `none`, `jev`, `gemini`, `openai`. Gemini and OpenAI reuse `geminiApiKey` and `openaiApiKey`; Jev uses `jevApiKey`.
- Only the selected provider is called. Keys for the others are retained and ignored.
- `builtin_decide` is declared only when `decisionReady(settings) && settings.decisionAsTool === true`.
- `decide()` returns typed results only. Decision models never generate free text and Jev is never a chat model.
- `builtin_decide` input `state` is at most 20,000 characters. Per-turn budget: 10 decision calls.
- `providerReady` covers only the LLM provider. Web tools and decision models never affect it.

## WebMCP boundary (`shared/webmcp/`)
- Never imports `chrome.*` and never injects DOM. Apps supply transport through `createPageRuntime` and `createContentClient`.
- `executeTool` re-reads the real tool and re-checks its annotations. The extension's belief about annotations is never authoritative.
- A page tool with no `execute` function runs through `modelContext.executeTool(tool, args)` with the `Tool` from the same `getTools()` read, never a name. Frame identity reads `source ?? window`.
- `reader` does not inject WebMCP by default.

## Tool names
| Name | Input |
| --- | --- |
| `builtin_tavily_search` | `query`, `max_results` (1..10), `search_depth` (`basic`, `advanced`) |
| `builtin_firecrawl_search` | `query`, `limit` (1..10), `include_content` |
| `builtin_firecrawl_scrape` | `url` |
| `builtin_tinyfish_search` | `query`, `domain_type` (`web`, `news`, `research_paper`) |
| `builtin_tinyfish_fetch` | `urls` (1..5), `format` (`markdown`, `html`, `json`) |
| `builtin_decide` | `state`, `question` |

Every built-in tool has `annotations: { readOnlyHint: true, consequentialHint: false }`. Page tool names are frame-encoded as `_<frameId>_<name>`.

## Settings defaults
- Shared: `llmProvider: "gemini"`, `geminiModel` (first `GEMINI_MODELS` entry), `openaiModel: "gpt-6-luna"`, `customBaseUrl: ""`, `customModel: "gpt-6-luna"`, `theme: "aurora"`, `webSearchEnabled: false`, `webSearchProvider: "none"`, `decisionProvider: "none"`, `jevDecisionModel: "jev-latest"`, `decisionGeminiModel: "gemini-decision-1"` (`GEMINI_DECISION_MODELS`), `decisionOpenaiModel: "gpt-6-luna"`, `decisionAsTool: false`, `maxWebResults: 5`.
- `agent`: `confirmToolCalls: true`, `includeCrossOriginTools: false`.
- `reader`: `includeSelection: true`, `decisionRouting: false`.
- Encrypted keys: `geminiApiKey`, `openaiApiKey`, `customApiKey`, `tavilyApiKey`, `firecrawlApiKey`, `tinyfishApiKey`, `jevApiKey`.

## Endpoints
- Gemini: `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`, key in the `x-goog-api-key` header only.
- OpenAI-compatible chat: `POST <baseUrl>/chat/completions`, `Authorization: Bearer <key>`.
- OpenAI decision model: `POST https://api.openai.com/v1/decisions` (fixed address, no setting) (OpenAI Decisions API, body `{ model, input, questions: [predicate | choice | score] }`) for yes_no, choice, and score. Score levels count from 0 on the API and from 1 in the app.
- Tavily: `POST https://api.tavily.com/search`, Bearer header when a key is set. With an empty key, the header `X-Tavily-Access-Mode: keyless` instead and no `Authorization`. Never both.
- Firecrawl: `POST https://api.firecrawl.dev/v2/search` and `POST https://api.firecrawl.dev/v2/scrape`, Bearer header.
- TinyFish search: `GET https://api.search.tinyfish.ai?query=...&domain_type=...`, `X-API-Key` header.
- TinyFish fetch: `POST https://api.fetch.tinyfish.ai`, `X-API-Key` header.
- Jev: `POST https://api.typesafe.ai/v1/systemone` (TypeSafe's official System One API), Bearer header with a key from console.typesafe.ai. Not jev-ai.org, which is an unofficial third-party host with its own keys.
- Keys travel only in the documented header. Never put a key in a URL, error, log, or committed file.

## Caps, timeouts, and errors
- Tool declarations: 23 tools, 2,000 characters per description, 8,000 per schema, 44,000 total.
- Tool result sent back to the LLM: 32,000 characters, marked `[truncated N chars]`.
- Web results: default 5 (maximum 10), 2,000 characters per snippet or content, 12,000 per tool result, marked ` …[truncated]`.
- HTTP timeout 30 s (Firecrawl scrape 60 s). One retry on 429 or 503 after 2,000 ms.
- WebMCP timeouts: 8 s for list, 20 s for execute. Agent approval times out after 60 s and denies.
- Chat tool loop: maximum 8 steps.
- Jev `state` is at most 100,000 characters.
- Error format: `<Provider> <what happened> (HTTP <code>). <the provider's reason, or what to do>` (`httpError` in `shared/web/http.js`), with the API key replaced by `[redacted]`. The error keeps `status` and the redacted `body`; read those, not the message text.

## Docs sync
- `docs/` is a docs7 site. `docs/docs.json` lists every page in `navigation.groups`, and each `.mdx` page is in that list.
- Each docs page names its source in the body (`docs/PLAN.md` section, spec requirement, or steering section). When that source changes, update the matching page in the same change.
- When `docs/PLAN.md`, `.kiro/specs/ai-neev-kit/`, or this file changes, check `docs/` for pages that now disagree with it.
- Write docs from source code and config once they exist. Do not copy from the README.
- Use `<Tree>` for directory layouts, not ASCII trees.
- Wrap angle-bracket placeholders such as `<Provider>` and braces in backticks, because MDX parses them as JSX or expressions.
- Keep Mermaid diagrams strict-mode safe: quote labels, no `<br/>`, no `%%` comments, no blank lines inside the block.
- Check before finishing: `node` on `validate-mermaid.mjs` for each page with a diagram, and `check-pages.mjs` against the running preview (`docs7 dev docs --port 3333`).

## Documentation
- Tool descriptions are sent on every model call: say what the tool does and returns, put limits and defaults only in the input schema, do not repeat the system prompt, keep "when to use it" in one place, keep examples only for needed syntax, and aim for about 300 characters. See docs/contributing.mdx ("Add a built-in tool").
- Docs describe the project. What a change was or was not checked with goes in its pull request description, never in the docs. Do not write "not tested in Chrome", "checked in headless Chromium", or "could not run here" in any doc; use the acceptance statuses (Automated, Manual in Chrome, Manual live service, Owner) instead.
- Avoid exact volatile counts (tests, tools, providers, themes, hosts); use an approximate count or none. Fixed limits from the code stay exact.
