# Decisions

Choices where `PLAN.md` was silent or where the plan could not be followed literally. Newest at the bottom.

**Index of the records the plan requires**

- Gemini model IDs, OpenAI defaults, and Jev models: Milestone 1.
- Theme names: Milestone 1.
- OpenAI `json_schema` to `json_object` fallback: Milestone 4.
- Firecrawl and TinyFish live-API check (not possible; no drift found, none ruled out): Milestone 3.
- Reader host permissions gap (Jev host, custom endpoints): Milestone 8.
- Manifest deviations (the `action` key in both apps): Milestones 7 and 8.
- Build output not produced, and what that leaves open: Milestones 7, 8, 10, and 11.

## Milestone 0

- **Apps without a manifest are skipped, not failed.** `PLAN.md` says `check.mjs` fails when a manifest is missing, but the manifests are written in Milestone 7 (agent) and Milestone 8 (reader). The Milestone 0 checkpoint requires `npm run build` and `npm run check` to pass first. So `build.mjs`, `check.mjs`, and `package.mjs` print a note and skip an app whose `manifest.json` does not exist. Once a manifest exists, every rule applies in full: valid MV3, every referenced file present, and a failing build when a reference is missing. Before submission, confirm both `agent/manifest.json` and `reader/manifest.json` exist.
- **Own zip writer in `scripts/package.mjs`.** Constraint C3 allows one dev dependency (`esbuild`). Rather than add a zip library, the script writes archives with `node:zlib` and a small CRC-32 routine. Output is deterministic (fixed timestamp, sorted file names).
- **`tests/scripts.test.mjs` is extra.** `PLAN.md` section 3 does not list it, but `tasks.md` 1.3 requires a test that a missing `dist/` reference fails the build. It also covers `check.mjs` and the zip writer.
- **`check.mjs` HTML references.** Besides the manifest, it checks files that `sidebar.html` and `options.html` load through `src=` or `href=`, so a missing `dist/sidebar.js` is caught.
- **`docs/` folder.** `PLAN.md` section 3 does not list `docs/`. It holds a docs7 site (`docs/docs.json` and `.mdx` pages) that mirrors `PLAN.md`, the spec, and the steering file.
- **Node version.** `PLAN.md` pins none. Development used Node 22.18.0. The docs7 CLI needs Node 20.19 or later.
- **`npm test` uses a glob.** `PLAN.md` specifies `node --test tests/`. On Node 22 that form fails with `Cannot find module '...\tests'`, because the directory is treated as a script. The script is `node --test "tests/**/*.test.mjs"`, which Node expands itself, so it works on Windows too. It needs Node 21 or later.

## Milestone 1

- **Model IDs (from the user).** `GEMINI_MODELS` is `gemini-3.8-flash` (default, listed first so "first entry" rules hold), `gemini-4-hydrogen`, `gemini-3.7-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`. OpenAI and OpenAI-compatible use a free-text model field with default `gpt-6-luna` (`openaiModel`, `customModel`, `decisionOpenaiModel`). This replaces the `gpt-4o-mini` default in PLAN.md. I could not verify these IDs against live docs (403). Jev models (`jev-1.13`, `jev-1.14`, `jev-latest`) arrive with the decision milestone; the default stays `jev-1.14`.
- **Theme names.** Six themes: `aurora` (default), `midnight`, `ember`, `forest`, `paper`, `mono`.
- **Vault prefix and defaults.** `createVault` defaults `storeName` to `keys`, `keyId` to `master`, and `prefix` to `enc:v1:`. Apps pass their own `dbName` (`ai_neev_kit_agent`, `ai_neev_kit_reader`). The in-memory fallback key is shared per `dbName/storeName/keyId` within a page.
- **Plain text passes through decryption.** A stored value without the prefix is returned as is, so a key saved before encryption was enabled still loads. It is encrypted on the next save.
- **`chrome.storage` is injectable.** `createSettingsStore` accepts `storage`, `changeSource`, and `defaults` (app-specific defaults). Without them it reads `globalThis["chrome"]` at call time. The bracket form keeps the `shared/` check for `chrome.*` calls passing, and the injection lets tests use a fake.
- **Type-checked settings.** A stored or saved value whose type differs from its default's type (for example a string for `maxWebResults`) is ignored: load falls back to the default, save skips the key.
- **`saveSettings` takes a partial object** and returns the full decrypted settings. Unknown keys are dropped.

## Milestone 2

- **Oversize schema.** A tool schema over 8,000 characters is replaced by `{ type: "object", additionalProperties: true }` instead of dropping the tool. The Gemini conversion then declares the tool without parameters.
- **Total cap.** `capTools` stops at the first tool that would push the 40,000-character total over the limit, so earlier tools win. Size is name + description + schema JSON.
- **`capTools` takes `nameOf`.** Duplicate detection uses `nameOf(tool)`, so the same tool name in two frames is kept. Capped tools are copies; `originalTool(copy)` returns the object passed in, and `sendChat` hands that object to `executeTool`.
- **Step limit.** A step is one model call. If the 8th reply still requests tools, they are not executed and the text is the last model text plus `[Stopped after 8 tool steps.]`.
- **History shape.** `history` is `[{ role: "user" | "assistant", text }]`. `content` is accepted as an alias for `text`. Tool turns are not kept between user turns.
- **Tool result format.** OpenAI receives the serialized string. Gemini receives `{ result }` (object results stay objects; truncated results become the truncated string) or `{ error }`.
- **Unknown tool or bad arguments.** The model gets `{ error }` and the loop continues without calling `executeTool`.
- **`log` events.** `{ kind: "tool_call" | "tool_result" | "tool_error", name, tool, ... }`.
- **Gemini usage.** `completionTokens` is candidate tokens plus thinking tokens. `cachedTokens` appears only when the API reports it.
- **Gemini model turn.** The model's content is sent back unchanged on the next step so thought signatures survive.
- **`suggestPrompt`.** It runs only when `llmProvider` is `gemini` and a Gemini key exists. Any failure returns `""`. It asks for a request under 15 words and keeps the first line, at most 120 characters.
- **Test hooks.** `http.timeoutMs` and `http.retryDelayMs` are exported so tests can shorten waits. Defaults are 30,000 and 2,000 (1,000 until spec `fix-provider-error-messages`).
- **`assertSecureBaseUrl`** also rejects URLs that contain credentials, and applies to the OpenAI base URL as well as the custom one.

## Milestone 3

- **Live API check.** Search-engine snippets of the Firecrawl and TinyFish docs agree with `PLAN.md` on the Firecrawl search URL, `sources: [{ type: "web" }]`, and the `scrapeOptions` field, and on both TinyFish endpoint URLs and the `X-API-Key` header. The response fields (`description`, `markdown`, `text`, `errors[]`) and TinyFish `domain_type` are assumed from `PLAN.md`. Check them with a live key.
- **Shared HTTP helper.** `shared/web/http.js` (`requestJson`) holds the timeout, the single 429/503 retry, redaction, and the error format. `webHttp.timeoutMs` and `webHttp.retryDelayMs` are exported for tests. Firecrawl scrape passes its own 60,000 ms timeout.
- **No redirects.** Requests use `redirect: "error"`, so a key header cannot be forwarded to another host. If a provider starts redirecting, this will surface as a request failure.
- **Redaction covers response bodies.** The key is replaced by `[redacted]` in the raw response text before it is parsed, so a key echoed in a result never reaches the model.
- **`normalizeResults` returns an array** of plain `{ title, url, snippet?, score?, content? }` objects. `provider` is accepted for API parity and does not change the output. Entries without a URL are dropped, and `title` is cut to 300 characters. `limitResult` enforces the 12,000-character cap by dropping trailing results first, then shortening the longest string.
- **Per-field cap versus single pages.** The 2,000-character cap applies to each `snippet` and `content` inside a result list (search results and TinyFish fetch pages). The `content` of one Firecrawl scrape is bounded only by the 12,000-character result cap.
- **Argument validation.** Each module validates its arguments and throws `<Provider>: <reason>` before any request. `max_results` and `limit` must be integers from 1 to 10. When omitted they default to `maxWebResults`, clamped to 1..10 (default 5). TinyFish search has no count parameter, so results are cut to that number locally.
- **`testConnection` return value.** It returns `{ ok, latencyMs, detail }` and never throws. A missing key gives `{ ok: false, latencyMs: 0, detail: "API key is missing." }`.
- **TinyFish `errors[]`.** Each entry becomes `{ url, error }` with `error` cut to 300 characters. The list appears only when it is not empty.
- **IP guard scope.** `assertPublicHttpUrl` blocks IP literals and `localhost` names. It does not resolve DNS, so a public hostname that points at a private address is not caught here. The remote provider performs the fetch, not the extension.
- **Budget.** A call counts against the 10-call limit when it starts, including calls that fail. A result that would push the total past 60,000 characters is discarded and throws the budget error.
- **Owner table.** The registry builds the tool-name to provider map once at load from each module's `listTools`, so `isWebTool` works for providers that are not active.
- **`tests/web-helpers.mjs`** is a shared fetch mock, not a test file. `tests/web-helpers.test.mjs` covers the URL guard, result helpers, and HTTP helper. `PLAN.md` does not list them.

## Milestone 4

- **OpenAI fallback (required record).** If the endpoint answers HTTP 400 to the `json_schema` request, the adapter retries once with `response_format: { type: "json_object" }`. The prompt then also carries the JSON Schema and a "single JSON object only" instruction. Only a 400 triggers it. A 400 on the retry surfaces as the error.
- **Gemini and OpenAI `score` scale.** The model returns a number from 1 to the number of tiers (decimals allowed), with tier 1 first. `legend` is built locally as `{ "1": tier1, ... }`. The plan does not define the scale for these providers. Jev returns its own `score` and `legend`, which are passed through unrounded.
- **Jev `yes_no`.** `value = noul >= 0.5`. The raw `noul` is not exposed and no `confidence` is invented, because the result shape has no field for it.
- **Answer schema.** Both structured-output providers use the same JSON Schema (`buildAnswerSchema`). It satisfies OpenAI strict mode: no extra keys and every property required, so `choice` always asks for `probabilities`. Gemini gets the same schema through `toGeminiSchema`. `confidence` is clamped to 0..1 and `probabilities` keeps only known option values.
- **State limits.** `decide` accepts a state of up to 100,000 characters for every provider (the plan sets this for Jev only), to bound request size. `builtin_decide` accepts 20,000.
- **Extra module.** `shared/decision/common.js` holds question validation, schemas, prompt building, and answer checks. `PLAN.md` does not list it.
- **Shared HTTP helper.** Decision adapters reuse `shared/web/http.js`. `requestJson` errors now carry a `status` property so the OpenAI fallback can detect a 400.
- **`builtin_decide` execution checks.** It also requires `decisionAsTool === true`, so a tool that was never declared cannot be run. The 10-call budget counts every call that passes the readiness checks, including ones that then fail validation. Budget error text: `Decision tool budget exceeded for this turn.` The reset function is `resetDecisionToolBudget()` (the plan names none).
- **Temperature.** Both structured-output providers run at temperature 0.
- **Sources.** Jev's request and response fields (`answers.decision`, `noul`, `choice`, `score`, `legend`) follow `PLAN.md`. The tests use mocked responses.

## Milestone 5

- **How a tool is run.** `PLAN.md` says the runtime re-reads the tool from `getTools()` but not how it calls it. The runtime calls the tool's `execute(args)` function. If the tool has none, it calls `modelContext.executeTool(...)`. Otherwise it throws. (Superseded by finding B4 under "Review follow-ups": the call now passes the `Tool` object, not the name.)
- **`executeTool` options.** Beyond `expectReadOnly`, it takes `frameId` (default 0) and `fromOrigins`, so same-named tools in different frames can be told apart. The content client passes the same options.
- **Return types.** `listTools` returns an array or `{ error }`, as the plan says. The content client returns the same. Results of `executeTool` are reduced to plain JSON (`null` if not serializable) because `postMessage` cannot carry functions or DOM nodes.
- **Message design.** Channel `ai-neev-kit/webmcp`. Types `LIST_TOOLS` and `EXECUTE_TOOL` go `to-page`. `RESPONSE` and `TOOLS_CHANGED` go `to-content`. Messages use the window's origin as `targetOrigin`, or `*` when the origin is opaque (`null`).
- **Tool name filter.** `sanitizeTool` accepts names matching `/^[A-Za-z0-9_.-]{1,64}$/` and skips the rest. Dots are allowed here, but OpenAI-style function names do not allow them, so the agent app's `nameOf` must replace dots. Annotations keep only `readOnlyHint` and `consequentialHint`.
- **Frame identity.** A tool whose `window` differs from the current window gets its `frameId` from `resolveFrameId`. If that returns anything but a non-negative integer, the tool is dropped instead of being labeled with a guessed frame.
- **Change events.** `onToolChange` wraps an existing `ontoolchange` handler instead of replacing it, restores it on unsubscribe, and de-duplicates an event seen by both `ontoolchange` and the `toolchange` listener. Binding is retried on later `listTools` calls if `modelContext` shows up late.
- **Trust limit.** Annotation checks run in the page's own JavaScript world, so a hostile page can lie about them. The agent's approval flow (milestone 7) is the real guard for mutating tools. This is stated in `docs/webmcp.mdx`.
- **Manual check in Chrome.** The tests use fake `window`, `document`, and `modelContext` objects. A native WebMCP build may differ from them.

## Milestone 6

- **Style files.** The build joins `theme.css`, `chat.css`, and `settings.css` into one `dist/theme.css`, so all three exist. `theme.css` holds the tokens, base styles, buttons, inputs, and badges. The other two hold the chat and settings components.
- **Extra module.** `shared/ui/dom.js` holds two small helpers (`el`, `uniqueId`). `PLAN.md` does not list it.
- **Colors.** Themes are plain CSS variables set under `[data-theme="..."]`: `aurora`, `midnight`, `ember`, `forest`, `paper` (light), and `mono`.
- **`applyTheme(root, id)`.** `root` is a document, or any node inside one. An unknown id applies `aurora`.
- **Chat input flow.** When the user sends, the chat shows the user message, clears the input, then calls `onSend(text)`. The app does not call `appendUser` for typed messages. Clear empties the log first, then calls `onClear`. Calling `clear()` from code does not call `onClear`.
- **Chat call shapes.** The plan lists only the method names. `appendAssistant(text, usage)`, `appendToolCall({ name, args, badges })`, and `appendToolResult({ name, result, isError, badges })` are my choices. `getAssistantMeta({ text, usage })` returns an optional string for a second badge. `onTrace` events are `{ kind: "user" | "assistant" | "tool_call" | "tool_result" | "error", ... }`.
- **Token badge.** It always shows total, in, out, and cached. A missing count shows as `–` instead of `0`.
- **Results per search field.** `PLAN.md` lists no UI for `maxWebResults`, but nothing else can set it, so the Web search section has a number field (1 to 10).
- **Jev model list.** `JEV_MODELS` (`jev-1.13`, `jev-1.14`, `jev-latest`) was added to `shared/data/settings.js` and drives the Jev model select. A stored model that is not in a list is added to the select, so it is not lost.
- **Save rules.** The OpenAI base URL is required. The OpenAI-compatible base URL may be empty (the provider is then not ready) but must be secure when set. Save writes the whole form in one call. The theme saves on change and is also part of Save.
- **Test buttons.** Tests run on the form's values without saving. The top button tests the LLM, plus the selected web provider (when web search is enabled and has a key) and the selected decision provider (when ready). The section buttons run one check and are disabled until their provider has a key. This is how I read "each configured integration" when only one provider of each kind is active. The LLM test sends one short message ("Reply with the single word OK."). The decision test asks one yes/no question. Both cost a small number of tokens.
- **`mountSettings` extras.** It takes an optional `deps` argument that replaces the network checks (used by tests) and resolves to `{ save, reload, getValues, destroy }`.
- **Keys in the DOM.** Keys live only in password inputs. They are never put in text, titles, or status lines, and test errors are passed through the same redaction as the providers use.
- **Manual check in Chrome.** The tests use a small fake DOM (`tests/dom-fake.mjs`). It throws on `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and `.style`. Real layout, focus behavior, and CSP are checked in Chrome.

## Milestone 7

- **`action` key added to the manifest.** `PLAN.md` section 6.1 has none, but Chrome's `chrome.action` API (the badge) and opening the side panel from a toolbar click both need it. The manifest is otherwise exactly as in the plan.
- **`agent/dist/`.** The bundles are built by `npm run build` (CI runs it) and are not committed.
- **Extra pure modules.** `PLAN.md` lists only background, content, injected, sidebar, and options. I added `bridge.js`, `frames.js`, `guard.js`, `tools.js`, `tab-session.js`, `store.js`, `approval.js`, and `tool-list.js`, so the safety logic can be imported and tested in Node without `chrome.*` (as section 9.1 asks).
- **Frames and origins.** Each frame's content script answers for its own tools. The side panel stamps every tool with the real Chrome `frameId` and with the origin the content script read from its document. The shared runtime's `resolveFrameId` stays at its default, and no `fromOrigins` is passed, so "cross-origin" means a frame whose origin differs from the top frame's.
- **Cross-origin tools.** With `includeCrossOriginTools` off they are hidden from the list (the panel says how many) and `guardedExecute` also refuses them.
- **Origin checks.** Three: the guard compares fresh frame origins before approval and again after; the content script compares its own origin to `expectedOrigin` immediately before calling the page.
- **Always allow.** It is keyed by origin and held in the tab session, so switching tabs (or coming back) forgets it. An approval that finishes after a tab switch is dropped.
- **Read-only tools.** The guard runs them with `expectReadOnly: true`. If the page runtime says the tool is not read-only any more, the guard falls back to asking for approval, since the tool may have changed since it was listed.
- **`confirmToolCalls`.** It stays in the defaults, as the plan lists it, but does nothing and is not shown on the options page, because turning approval off would break constraint C7.
- **Page tool names for the LLM.** `_<frameId>_<name>` with characters outside `[A-Za-z0-9_-]` replaced by `_` and the result cut to 64 characters, since LLM APIs reject other names. Two tools that end up with the same name are reduced to one by `capTools`.
- **Routing by marker.** Page tools carry `source: "page"` and are routed to the page bridge before any name check. A page tool called `builtin_tavily_search` therefore cannot reach the web search executor.
- **Tab pinning.** Each chat turn is bound to the tab it started in. If the tab changes mid-turn, tool calls fail and the late reply is dropped.
- **History.** Per tab, at most 30 entries (15 turns). The Clear button also empties it.
- **Badge.** The service worker counts the tools in all frames of a tab and shows the number (`99+` above 99). It refreshes on page load, tab switch, and tool-change messages. Injection into open tabs runs on install and on update, and the scripts guard against running twice.
- **Settings page.** The options page shows the shared settings with one toggle, "Include tools from cross-origin frames". The side panel opens it with `chrome.runtime.openOptionsPage()`.

## Milestone 8

- **Reader host permissions (the gap noted in the old `docs/reader.mdx`, now the pages under `docs/reader/`).** `https://jev-ai.org/*` was added to `host_permissions`, since the Jev adapter calls it and the reader would otherwise rely on that host's CORS headers. Custom LLM base URLs cannot be listed in advance, so the manifest has `optional_host_permissions` (`https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`). When settings are saved with a custom or non-OpenAI base URL, `options.js` calls `chrome.permissions.request` for that host (`reader/permissions.js`). The request happens right after the Save click, so Chrome should count it as a user action. If the user declines, those calls may be blocked. `http://[::1]/*` is not listed, because Chrome match patterns do not take IPv6 hosts.
- **`action` key added** to the reader manifest for the same reason as in the agent: opening the side panel from a toolbar click needs it, and that click grants `activeTab`.
- **`activeTab` limits.** The grant covers only the tab whose icon was clicked. After switching to another tab the reader shows "Click the extension icon to grant page access." On pages with a non-http, non-file URL it shows a different message (those pages cannot be read by any extension). The reader does not have the `tabs` permission, so a tab's URL may be unknown until `activeTab` is granted; then the grant message is shown.
- **`extractPage` does not edit the page.** Instead of deleting `script`, `nav`, and the others, it walks the tree and skips them, plus elements with the `hidden` attribute. Nothing is cloned or changed.
- **Paragraphs are kept.** `text` has one block per line (blocks end at paragraph, heading, list item, table row, and line break). Whitespace is collapsed within each block. The plan says only "collapse whitespace"; this keeps paragraph boundaries so `[p1]` sections are meaningful.
- **`extractPage` signature.** `extractPage(options, env)`. `options.includeSelection` (default true) comes from `executeScript`'s `args`. `env` is for tests and is never passed in the browser. The function has no outside references, because Chrome serializes it.
- **Word count and limits.** `wordCount` counts the whole article before the 40,000-character cap. Selection is capped at 10,000 characters, headings at 50 (200 characters each, `h1` to `h3`), description at 500, title at 300. Scanning stops after 1,000,000 characters of text.
- **Sections.** The prompt splits the snapshot into sections of about 1,200 characters, labeled `[p1]`, `[p2]`, and so on. The selection is cited as `[selection]`. The snapshot goes in the system instruction, marked as untrusted data, and is rebuilt for every turn, not stored in history.
- **Fresh snapshot per answer.** Before each turn the reader reads the page again, so the answer reflects the current page and selection. If that fails, it uses the last snapshot.
- **Routing.** `routeWithDecision` returns null when routing is off or no decision provider is ready (skipped silently). If the decision call itself fails, the chat continues without a hint and the chips show "Routing: unavailable". The routing state is the page title plus the user message (cut to 3,000 characters).
- **Chips.** `appendChips` was added to the shared chat. The chips above an answer are: the routing result, `Page: <title>`, and `Web: <host>` for up to five hosts found in this turn's web results.
- **Notes.** Stored as an array under `readerNotes`, newest last, with `createdAt` as an ISO timestamp. At most 100 are kept, the 10 newest are shown, and stored values are checked when read. Titles are cut to 300 characters, URLs to 2,000, and answers to 20,000.
- **Reader toggles.** `includeSelection` and `decisionRouting` can be changed both in the page context panel and on the options page. Both save immediately to the same settings.
- **History.** Per tab, at most 30 entries. Switching tabs clears it and the chat.

## Milestone 9

- **Polyfill and tools.** `public/js/webmcp-polyfill.js` holds both the `document.modelContext` stand-in and the six sample tools, as the docs describe. The tools receive a small `page` object from `agent-demo.js`, so the polyfill file does not touch the page directly. The polyfill installs only if `document.modelContext` is missing.
- **Tool shape.** The polyfill's `getTools()` returns `{ name, description, inputSchema, annotations, execute }`, which is the shape the shared page runtime reads. Results are plain objects, not MCP `content` arrays. The real WebMCP API may differ; this is the same assumption as in milestone 5.
- **Annotations.** The read-only tools use `{ readOnlyHint: true, consequentialHint: false }`. The three tools that change the page use `{ readOnlyHint: false, consequentialHint: true }`.
- **`notifyToolChange()`.** I added this non-standard method to the polyfill so the demo's "HTML in a description" checkbox can announce a change. The description is read on every `getTools()` call.
- **Markup test.** A checkbox on the agent demo adds `<b>` and `<img onerror>` text to the description of `get_page_info`. It supports check 38 without adding a seventh tool. The page itself never renders that text as HTML.
- **Server.** `createStaticServer`, `resolveConfig`, and `resolveFile` are exported so tests can use them. The server resolves symlinks and refuses anything that ends up outside `public/`. It sends a Content-Security-Policy and `nosniff`, which the plan does not ask for. An invalid `PORT` stops it with an error rather than falling back to 8000.
- **Test socket.** `tests/playground.test.mjs` opens the server on `127.0.0.1` with an OS-chosen port. That is loopback only. It is separate from the hermetic end-to-end test planned for milestone 10, which uses no sockets.
- **Articles.** `reader-demo.html` and `article.html` are invented text. Both include a navigation bar, an aside (reader demo only), and a footer, so extraction can be seen to leave them out.

## Milestone 10

- **Same keys, not identical keys, in E2E-3.** The three decision adapters return the same required keys (`provider`, `model`, `latencyMs`, `type`, `value`) and the same value type per question type. Optional keys differ because the providers differ: Jev's yes/no has no `confidence`, while Gemini and OpenAI give one.
- **Mock responses.** The fetch mock returns objects with `text()` and `json()`. A route handler can return a status, so a test can simulate an error. Any request without a route is recorded and also throws, and an `after` hook fails the suite. I checked that by deleting a route in a scratch copy of the test.
- **History.** `sendChat` does not store history itself. E2E-1 uses the agent's tab session (`addTurn`) and checks that the next request carries the earlier turn.
- **No timers waited on.** The content client's request timers are set and cleared; the test never waits on them. The whole file checks its own elapsed time against the 5-second limit in an `after` hook.
- **The reader flow uses a small tree of plain objects** (not a DOM) to feed `extractPage`.
- **`confirmToolCalls`, `includeSelection`, `decisionRouting`** are added to the test's settings defaults so one store can serve both apps' flows.

## Milestone 11

- **Hooks location.** The hook tool wrote the two hook files to the workspace root (`/projects/sandbox/.kiro/hooks/`), which is outside the repository. They were copied into `.kiro/hooks/` in the repository and the stray copies were deleted, because a `Stop` hook that runs `npm test` in a folder without a `package.json` would fail every turn.
- **`test.json` command.** `npm test` alone prints TAP output on success. A `Stop` hook may read standard output as a decision, so the command captures the output, prints nothing on success, and on failure exits with code 1 and prints the last 30 lines to standard error. Exit code 1 keeps the agent working.
- **Hook file format.** The files use Kiro's `v1` hook format with `trigger`, `matcher`, and a `command` action, as produced by the hook tool. `PLAN.md` gives only the trigger, the pattern, and the command.
- **`tasks.md` checkboxes.** Tasks that were done are ticked.
- **Final checkpoint (task 12.8).** `docs/acceptance.mdx` walks every criterion in `PLAN.md` section 11 and says whether it is automated, checked, or open. Open items are listed there with next steps. They are not hidden elsewhere.
- **README.** Rewritten as the user guide. The per-milestone notes it used to hold are in this file and in the pull request descriptions.
- **Submission files.** `SUBMISSION.md` has no video link because no video was recorded. `KIRO_USAGE.md` does not have the original spec-generation prompts because they are not in the repository. `DISCLOSURE.md` says the code was written by an AI assistant and merged by the owner.
- **Secrets check (task 12.6).** `git ls-files` lists no `.env*` file, `.kiro/` is tracked and not ignored, and a search for key-like patterns (`AIza…`, `sk-…`, and similar) in the working tree found nothing. The repository is public with an MIT license, as reported by GitHub.

## dist/ is gitignored (owner decision)

- **Change.** `agent/dist/`, `reader/dist/`, and `dist-packages/` are now in `.gitignore`. `PLAN.md` said to commit `dist/` so a judge could load the extensions with no setup; the owner chose to build instead. This reverses that part of the plan, and `PLAN.md`, the steering file, `design.md`, the docs, the README, and `SUBMISSION.md` were updated to match.
- **Consequences.** A fresh clone needs `npm install && npm run build` before the extensions can be loaded, which is what acceptance criterion 1 already describes. The submission test steps already start with those commands. Anyone who loads the repository without building gets Chrome errors about missing files.
- **Tests.** The `E2E-6 build output` test has no `todo` guard. It fails until `npm run build` has run, with a message saying so, so `npm test` needs a build first.
- **Nothing was ever committed under `dist/`**, so no `git rm --cached` was needed.
- **Earlier text.** The Milestone 7, 8, 10, and 11 entries above talk about committing `dist/`. They describe the situation at the time and are left as written.

## Review follow-ups

A review of the whole repository on 2026-11-30 produced the findings below. The decisions were recorded with the owner on 2026-12-01. Each item is "decided" until its task in `.kiro/specs/ai-neev-kit/tasks.md` (Milestone 12, task 13) is ticked. The IDs are defined here so they stay meaningful on their own.

### Finding IDs

| ID | Severity | One-line definition |
| --- | --- | --- |
| B4 | High | Page tools fail on Chrome's `Tool` interface. `shared/webmcp/page-runtime.js` calls `mc.executeTool(name, args)` with a string, but Chrome's `executeTool` takes the `Tool` object. |
| B1 | Medium | A stalled response body hangs a turn. The abort timer is cleared once headers arrive, then the body is read with no timeout (`shared/web/http.js`, `shared/llm/providers.js`). Breaks C12. |
| B2 | Medium | A turn keeps running after a tab switch, then its `finally` resets the new tab's Send button and thinking line. |
| B3 | Medium | Page tools can silently crowd out web search and the decision tool, because `capTools` stops at the first overflow and page tools come first. |
| S1 | Medium | `builtin_firecrawl_scrape` and `builtin_tinyfish_fetch` run without approval and the model picks the URL, so injected text can send the conversation to any host. |
| S2 | Low | A pending approval bar survives a tab switch and a new approval queues behind it. |
| S4 | Low | `http://localhost./` passes the URL guard because the trailing dot defeats the `localhost` check. |
| C1 | Medium | The settings notices talk about API keys only. Nothing in the product says page text, questions, and tool results go to the selected provider. |
| B5 | Low | `builtin_tinyfish_fetch` gives up at 30 s, while TinyFish documents 110 s per URL and 120 s per batch. |
| S3 | Low | A page can detect the agent through the `Symbol.for("ai-neev-kit.agent.page-runtime")` flag and the wrapped `ontoolchange`. |
| C2 | Medium | Chrome Web Store review would want a written justification for each broad permission. |

### Decisions

- **B4. Pass the `Tool` object.** `executeTool` in the page runtime passes `entry.raw`, the object from the same `getTools()` read, to `mc.executeTool(tool, args)`. The `raw.execute(args)` branch stays for the playground stand-in and older shapes. Frame identity reads `rawTool.source ?? rawTool.window`, because Chrome 160 renames `window` to `source`. Chrome 160 also returns `null` for an unset `inputSchema`, `outputSchema`, and `annotations`; normalization already handles that. Evidence: Chrome for Developers, "WebMCP API updates" (https://developer.chrome.com/docs/ai/webmcp/updates, published 2026-11-26), sections "Chrome 160: New Tool interface replaces RegisteredTool dictionary" and "Chrome 155: Change executeTool input arguments type". The Chrome 155 note already shows `executeTool(myTool, inputObject)`, so the string form may have been wrong before Chrome 160. Only current stable Chrome and newer is supported: there is no `JSON.stringify(args)` retry for builds up to Chrome 154. The playground polyfill gains an `executeTool(tool, input)` and a `?mode=chrome` switch that drops `execute`, so the new path is exercised. This cannot be proven without a real WebMCP build, so it stays open in `docs/acceptance.mdx`.
- **B1. Time out the body too.** Every `fetch(` under `shared/` reads the body inside the timed section. Defaults are unchanged: 30 s, and 60 s for the Firecrawl scrape.
- **S4. Strip trailing dots.** Hostnames lose trailing dots before the URL-guard checks. `normalizeHost` is exported and reused by the egress guard.
- **S2. Cancel the approval bar.** The approval bar moves to `shared/ui/approval.js` and gains `cancelAll()`, which resolves every pending and queued request as Deny. The agent's `setTab` calls it.
- **B2. Abortable turns.** `sendChat` takes an optional `signal`. A tab switch aborts the turn. A small turn gate (`shared/ui/turn.js`) lets a superseded turn finish without touching the new turn's UI. An in-flight web or decision call still completes (bounded by its own timeout). Only later steps are skipped. The web and decision budgets stay module-level; overlapping turns are now rare because the old turn is cancelled.
- **B3. Fixed reserve for built-ins (deviation from `PLAN.md` 6.2).** Built-ins get a reserve of 5 tools and 8,000 characters, always, even when web search is off. Page tools get 15 tools and 32,000 characters. The overall limits (20 tools, 40,000 characters) still hold. Page tools stay first in the list. `capTools` takes optional `maxTools` and `maxTotalChars`. A chip shows when page tools were trimmed. The owner chose a fixed reserve over a reserve sized to what is declared, accepting that web-off turns lose up to 5 page-tool slots.
- **S1. Approval for model-chosen fetch and scrape (amends C7).** In both apps, `builtin_firecrawl_scrape` (`url`) and `builtin_tinyfish_fetch` (`urls`) need the user's approval unless every URL's host equals the active tab's host or a host the user typed in the current message. Hosts that came back in search results do not count: an injection usually arrives through a result, so its host would already be on the list. The choices are Allow once and Deny, and no answer in 60 s is Deny. A denied call sends no request and does not count against the web budget. Search tools are not gated, because their query goes to the vendor and the attacker cannot read it. The reader gets the shared approval bar for this purpose only. It still has no page tools, no content scripts, no `<all_urls>`, and no way to change a page. This replaces the reader's "no approval UI" rule in `PLAN.md` 7.1, criterion 34, and W6.
- **C1. One disclosure sentence.** Both `legalNotice` strings, `DISCLOSURE.md`, and the README safety section say that page text, questions, and tool results are sent to the model provider you select. There is no `PRIVACY.md`, because store submission is a non-goal.

### Not done, with reasons

- **B5 withdrawn.** The 30 s timeout for the TinyFish fetch stays as is. `PLAN.md` criterion 17 and the steering timeouts are unchanged. A slow page can fail at 30 s where TinyFish would have answered; the owner accepts that.
- **S3 accepted as a fingerprint.** The bridge posts `ai-neev-kit/webmcp` envelopes through `window.postMessage`, which any page `message` listener can see, and `PLAN.md` 5.10 fixes that channel. The flag also keeps re-injection idempotent when the service worker injects into open tabs. A PING/PONG handshake would add a protocol message and a race at `document_start` without removing detectability.
- **C2 deferred.** Chrome Web Store submission is a non-goal (`PLAN.md` section 12). Write the per-permission justification if that changes.

### Known limits

- **A page can lie about read-only annotations.** `readOnlyHint` and `consequentialHint` are set by the page. The runtime re-reads the tool and re-checks them at run time, which stops stale or mistaken information but not a page that lies at that moment. The approval bar is the real safeguard for anything that can change a page. This was previously only in the docs.
- **DNS is not resolved.** Already recorded under Milestone 3, "IP guard scope".

### Review follow-up progress

- **13.1 (B4) done.** `shared/webmcp/page-runtime.js` calls `mc.executeTool(entry.raw, args)` when the tool has no `execute`, using the context and the tool object from the same `getTools()` read. `frameIdOf` reads `source ?? window`. The polyfill (`public/js/webmcp-polyfill.js`) gained `executeTool(tool, input)` and `?mode=chrome`, which returns fresh getter-only Tool objects and accepts only a Tool from the latest `getTools()` call. The error text for a tool with nothing to run it changed to "the page gave no way to run it". Still unproven against a real WebMCP build; see `docs/acceptance.mdx`.
- **13.2 (S4) done.** `normalizeHost` (exported from `shared/web/url-guard.js`) lowercases a hostname and strips trailing dots, and `isBlockedHost` uses it. Covered: `localhost.`, `LOCALHOST..`, `a.localhost.`, and IPv4 literals written with a trailing dot. The egress guard in task 13.7 is meant to reuse `normalizeHost`.
- **13.3 (B1) done.** One function, `fetchText` in `shared/web/http.js`, now owns the timer for every request under `shared/` (there were only two `fetch(` calls: `http.js` and `providers.js`, and the second now calls the first). The timer runs from the start of the request until the body has been read. At the deadline it aborts the request and also rejects on its own, so a transport or test double that ignores the abort signal is still cut off. The LLM path reads the body as text and parses the JSON itself, so its "not valid JSON" error is unchanged. Timeout messages are unchanged: `<Provider> request timed out after N s.` A 429 or 503 is still retried once, and the retry gets a fresh timer.
- **13.4 (S2) done.** The approval bar moved to `shared/ui/approval.js` and its styles to `shared/ui/approval.css` (added to the build's CSS list). `agent/approval.js` is gone and the agent's CSS lost the approval rules. The 60 s helper `askWithTimeout` and the choice constants moved to `shared/approval/ask.js`; `agent/guard.js` re-exports the constants so existing imports work. The bar now keeps an explicit queue instead of a promise chain, takes a `kind` (`page-tool` or `egress`), and has `cancelAll()`, which denies the open request and every queued one. A request whose `signal` aborts while still queued is denied without ever showing. `askWithTimeout` also catches a prompt that throws before returning. The `egress` kind (full URLs, a reason, only Allow once and Deny) is built and tested here; tasks 13.7 to 13.9 will use it. The agent's `setTab` calls `approval.cancelAll()`.
- **13.6 (B2) done.** `sendChat` takes an optional `signal`. It is checked before each model call and before each tool, it cancels a request in flight (including a stalled body and the wait before a 429 retry), and the error has `cancelled: true` and is not reported as a timeout. A tool call already running is not interrupted, and no later one starts. `fetchText` and `requestJson` accept the same `signal`. `shared/ui/turn.js` is the turn gate (`begin`, `cancel`, `isCurrent`, `finish`, `busy`). Both sidebars use it: `setTab` cancels the turn, `finish` runs `onEnd` only for the current turn, and a cancelled turn ends without an error message. This also fixes a bug in the reader, where an early `return` inside `try` still ran `finally`, which reset the new tab's Send button and thinking line. The reader has no approval bar yet (task 13.9), so only the agent calls `cancelAll()`. A web or decision call that is already running still finishes (bounded by its own timeout), and its result is discarded.
- **13.5 (B3) done.** `capTools` takes optional `maxTools` and `maxTotalChars`, which can only lower the global limits. `buildToolsWithReport` in `agent/tools.js` gives page tools 15 tools and 32,000 characters and the web and decision tools their own 5 tools and 8,000 characters, then joins them with page tools first and does not cap again. `buildTools` is kept and returns just the list. The reserve applies even when web search is off (the owner's choice, recorded above). When page tools are left out, the agent shows a chip: "N page tools left out: page tools are limited to 15 tools and 32,000 characters." `sendChat` caps the joined list once more; the two groups are already within the global limits, so nothing changes and each tool still resolves to the object that was passed in.
- **13.7 (S1) done.** `shared/web/egress-guard.js` has `urlsFor`, `hostsInText`, `hostOfUrl`, `isEgressTool`, and `createEgressGuard`. Details that the plan left open:
  - Hosts are compared after `normalizeHost` (lowercase, no trailing dots, no port). A subdomain is a different host (`www.example.com` is not `example.com`).
  - `hostsInText` reads full `http(s)` addresses, bare domains such as `docs.python.org/3`, and IPv4 addresses. It ignores the domain of an e-mail address, because someone who types an address to write to has not asked for a page to be fetched.
  - An address that the tool will refuse anyway (not `http(s)`, not a URL) does not raise a prompt, because no request would be made.
  - One prompt covers every address in a call. It lists all of them in full (query strings included) and names the outside hosts as the reason.
  - Only Allow once runs the call. Any other answer, a failing prompt, or no answer in 60 seconds is a denial. The error is `The user did not allow fetching <hosts>.`, with ` No answer within 60 seconds.` added after a timeout.
  - The guard runs before `executeWebTool`, so a denial sends no request and does not use the web budget.
- **13.8 (S1) done, agent.** The tab session holds the top frame's host (`setTopHost`, cleared on a tab switch), set from the top frame's origin whenever the tool list refreshes. Each turn builds an egress guard with that host plus the hosts in the message, and `executeRouted` takes it as an `egress` argument for its web branch. The system prompt gained one line: never put user data in an address you ask a web tool to fetch, and do not retry a denied fetch.
- **13.9 (S1) done, reader.** `reader/sidebar.html` has an approval host between the chat and the page context. The sidebar mounts the shared bar, builds the guard per turn from the snapshot's host plus the message hosts, passes it to `executeReaderTool`, and cancels the bar on a tab switch. The reader's system prompt gained the same line. The reader tests that said "no approval UI" now check: no page-tool approval, no page tools, no content scripts, no `webNavigation`, no `<all_urls>`, no files injected, no import from the agent, and the bar used only for fetches. This replaces the rule in `PLAN.md` 7.1, criterion 34, and W6, which were updated.
- **13.10 (C1) done.** Both `legalNotice` strings, `DISCLOSURE.md`, and the README safety section say: "Page text, your questions, and tool results are sent to the model provider you select." `DISCLOSURE.md` and the README add that they can also reach the web or decision service you select, when a tool needs them. A test checks all four places.
- **13.11 done.** `PLAN.md` (C7, 5.5, 5.6, 5.10, 6.2, 7.1, 7.2, section 9, section 11 with new criteria R1 to R7), the steering file, `KIRO_USAGE.md`, `SUBMISSION.md`, and the docs pages were brought in line.

## webNavigation removed from the agent (owner decision)

- **Change.** The agent manifest no longer lists `webNavigation`. Chrome shows that permission to users as "Read your browsing history", and the agent only used it to list a tab's frames and to clear the badge. `PLAN.md` section 6.1 listed it, so the plan, the spec's design table, the docs, and the permission tests were updated.
- **Frame list.** `makeFrameApi(chrome)` in `agent/frames.js` (used by the side panel and the service worker) runs `FRAME_PROBE`, a script that only returns `location.href`, in every frame with `chrome.scripting.executeScript({ allFrames: true })`. Each result carries its `frameId`, so the list of frames comes from there. The probe runs in the isolated world and loads no file. The existing content-script messages are unchanged, so the real frame ID and the frame's own origin still come from the content script, never from the page.
- **Tabs that refuse extensions.** `executeScript` throws on pages such as `chrome://` or the Web Store. The adapter turns that into "no frames", so the panel shows its existing "This tab does not allow extensions" notice instead of an error.
- **Frames that are not ready.** A frame that has not committed yet, or that the browser will not inject into, is left out of the list until the next refresh. Before, `getAllFrames` listed such frames and the later message to them failed, so the visible result is the same: no tools from that frame.
- **Badge.** `chrome.webNavigation.onBeforeNavigate` is replaced by `chrome.tabs.onUpdated` with `status: "loading"`, which fires when the tab starts loading a page.
- **What still shows a warning.** `<all_urls>` ("Read and change all your data on all websites") stays, because the agent must find tools on any site. The reader never had `webNavigation` and still has no `history` or `tabs` permission.
- **Manual check in Chrome.** Whether `executeScript` with `allFrames` lists every frame the old call did (nested and about:blank frames in particular): the Agent demo page and a page with an iframe. The tests use a fake `chrome`.

## Dated prompts and search queries (owner decision)

- **Change.** Chat prompts end with the line `as of {current_month}, {current_year}`, and every web search query starts with `as of {current_month}, {current_year}, `. Both placeholders are filled just before the text is sent, so the model reads `as of December, 2026` and the search provider receives `as of December, 2026, whale diet`. `PLAN.md` did not ask for this; it was added so the model and the search results know roughly when "now" is.
- **Month resolution only.** The day and the time are never sent.
- **Code.** `shared/llm/date-suffix.js` holds the month-year generator (`monthYear`), the two placeholder strings (`DATE_LINE`, `QUERY_PREFIX`), `fillDate`, and `datedQuery`. It has no `chrome.*` and no dependency. `DATE_LINE` is the last line of the agent prompt (`agent/tools.js`) and the reader prompt (`reader/prompt.js`). `sendChat` fills it once before the tool loop, so every step of a turn sees the same date. `suggestPrompt` gets the same line. The three search tools (`shared/web/tavily.js`, `firecrawl.js`, `tinyfish.js`) call `datedQuery` when they build the request.
- **Choices that look arbitrary.**
  - Month names come from a fixed English list, not `toLocaleString`, so the text does not change with the browser's language.
  - The date is the browser's local clock. An invalid date falls back to now. Tests pass a fixed date.
  - The search result keeps the query the model asked for, without the prefix, so tool cards and citations read as before.
  - The prefix is added after the query length check, so it does not count toward the 400-character (Tavily) and 500-character (Firecrawl, TinyFish) limits.
  - **Test connection** runs the same search code, so its one-word test search is dated too.
- **Not covered.** Decision-model prompts in `shared/decision/` are unchanged; they were not part of the request. Scrape and fetch take addresses, not queries, so they are unchanged.
- **Tests.** `tests/date-suffix.test.mjs`, and the request assertions in the Tavily, Firecrawl, TinyFish, and hermetic end-to-end tests now expect the dated query.

## Theme selector in the side panels

Spec: `.kiro/specs/theme-selector-sidepanel-top-right/`.

- **Shared helper.** Both sidebars use `mountThemeSelector` (new, in `shared/ui/theme.js`) on top of `mountThemePicker` and `applyTheme`. It lives in the shared library so the behavior can be tested in Node, and so the agent and reader cannot drift apart.
- **Failed save.** The spec says a choice applies immediately and is saved, but not what happens when saving fails. The selector goes back to the last theme that was really saved, applies it, and reports the error: in the agent's status line, and in the reader's chat as an error message (the reader's context panel hides its message when a snapshot exists, so it would not be seen).
- **Following the options page.** The existing `store.onChanged` handler calls `themeSelector.sync(next.theme)`, which updates the select, applies the theme, and treats it as the last saved theme. A save that finishes right after another one can make the select flick between two values for a moment. It ends on the last value written.
- **Layout.** The agent header is a two-column grid with the selector placed in the top right cell, whatever its place in the markup (it comes after the buttons in the markup, so keyboard order is title, Refresh, Settings, Theme). The reader puts the selector and the Settings button in a `bar-controls` group on the right of the header. The `.theme-control` styles are shared and live in `theme.css`.
- **Label.** A visible small "Theme" label sits beside the select, linked with `for`/`id`, so it has an accessible name. A native `<select>` is keyboard-operable.

### Theme selector: fixes after the owner's review

- **Empty dropdown.** The open list of the theme select looked empty. The options inherited near-white text (`rgb(230, 237, 243)` in `aurora`) with a transparent background, and the pages never declared a `color-scheme`, so Chrome drew the open list on white: white text on white. Checked by loading the side panel from source in headless Chromium with a stubbed `chrome` object and reading the computed styles. Fix in `shared/ui/theme.css`: `color-scheme: dark` for `aurora`, `midnight`, `ember`, `forest`, and `mono`, `light` for `paper`, and explicit `option`/`optgroup` colors from the theme. This affected every dropdown in both apps, including the options page, not only the new one. The fake-DOM tests could not catch it, because they never render.
- **Theme selector left on the options page.** The spec said the options page stays unchanged, so it kept its own Theme select, and the theme could be chosen in two places. The owner wanted one place. The Theme field is removed from `shared/ui/settings.js` (both apps' options pages use it). The page still applies the saved theme on load, follows `store.onChanged` while open, and Save never writes `theme`. The spec's requirements and tasks were amended (requirement 4, task 5).

## Reader page access: open the panel from action.onClicked (bug fix)

- **Bug.** The reader could never read a page. Every answer said the page could not be read, and selections were ignored. The service worker opened the panel with `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`, and Chrome deliberately grants no `activeTab` when the panel opens that way ([Chromium issue 336592430](https://issues.chromium.org/issues/336592430), closed as intended). So `chrome.scripting.executeScript` always failed. Node tests use a fake `chrome`, so they could not catch it.
- **Fix.** `reader/background.js` sets `openPanelOnActionClick: false` on install and startup, and handles the click with `chrome.action.onClicked`, which does grant `activeTab` for that tab. It calls `chrome.sidePanel.open({ windowId })` first, with no `await` before it, because Chrome only allows it inside the click. Then it sends `READER_ACCESS_GRANTED` with the tab ID, and an open panel reads the tab again, so clicking the icon on a new tab works without reopening the panel.
- **Visible reason.** The collapsed **Page context** line now shows why there is no page copy, for example `Page context: Click the extension icon to grant page access.`, instead of hiding it inside the section.
- **Upgrade note.** The old automatic setting is stored by Chrome. It is reset to `false` when the extension is installed, updated, or reloaded, so reload the reader on `chrome://extensions` after building.
- **The agent is unaffected.** It reads pages through `<all_urls>` and content scripts, not `activeTab`, so it keeps the automatic open-on-click setting.
- **Tests.** `tests/reader.test.mjs` runs `reader/background.js` against a fake `chrome` and checks the click opens the panel, sends the message, and the automatic setting is off. Whether Chrome grants `activeTab` this way is Chrome's documented behavior and still needs a check in a real browser.

## Tavily keyless mode

- **Change.** With web search enabled and Tavily selected, an empty Tavily key no longer disables search. The request goes to the same `POST https://api.tavily.com/search` with the header `X-Tavily-Access-Mode: keyless` and no `Authorization` header. See https://docs.tavily.com/documentation/keyless. Firecrawl and TinyFish still need a key.
- **One auth header.** A request carries either `Authorization: Bearer <key>` or the keyless header, never both and never an empty Bearer.
- **No fallback from an invalid key.** A non-empty key that Tavily rejects with 401 reports `Tavily 401 ...`. It is not retried keyless, so a typo stays visible.
- **Rate limits.** Keyless is rate-limited. After the existing single retry, a 429 is thrown as `Tavily 429 <statusText>: <first 300 chars>`, so Tavily's text reaches the model unchanged.
- **Settings.** The Tavily key field has the hint "Optional. Leave empty to use Tavily keyless mode (free, rate-limited).", the badge reads `keyless` for an empty key, and Test connection works without a key.
- **Source.** Keyless mode follows Tavily's documentation. The tests use a mocked `fetch`.

## Jev key is sent as entered

- **Change.** `decideWithJev` trims the Jev key and sends it as `Authorization: Bearer <key>`. There is no client-side format, prefix, or length rule, because Jev key formats change (`sk-glm5-`, `sk-jev-`, later ones). The Jev server decides validity.
- **Hint.** Superseded below by the TypeSafe hint.
- **Tests.** `tests/jev-key.test.mjs` checks keys of several formats reach Jev unchanged, the 401 error keeps its format and redacts the key, an empty key sends nothing, and Test connection sends one real request.

## Test connection is per tab, and Save needs a pass

- **Change.** **Test connection** tests only the open tab. Before, it ran the language model, web search, and decision model together, so the Language model tab called the other tabs' APIs.
- **Save gate.** Save is disabled until a change exists and every changed, testable section has passed with its current values. Each section's inputs are its provider, model, base URL, and key (the decision model's Gemini and OpenAI options also depend on the shared language model key). Any edit to them voids the pass. Toggles and "Results per search" call no provider and need no test.
- **Escape hatch.** With `showConnectionTest: false` there is no Test button, so Save is not gated.
- **Programmatic `save()`** is not gated. Only the button is.

## Gemini decision model is `gemini-decision-1`

- **Change.** The decision model's Gemini select used the chat model list, with default `gemini-3.8-flash`. It now uses `GEMINI_DECISION_MODELS` (`gemini-decision-1`) and that is the default for `decisionGeminiModel`. Chat models (`geminiModel`) are unchanged.
- **Saved values.** Superseded below: a stored value outside the list now reads as the default.
- **Source.** The ID comes from the maintainer. The endpoint was later corrected; see "Bugfix: Gemini decision model 404s on `gemini-decision-1`" below.
- **Update, 2026-12-01.** The model IDs and model lists were tested by hand by the maintainer (reported 2026-12-01). They are still not checked against provider documentation.

## OpenAI decision model uses the Decisions API

- **Bug.** The OpenAI decision adapter called `POST <base>/chat/completions` with a JSON-schema prompt. OpenAI has a dedicated Decisions API, `POST /v1/decisions`, which takes `{ model, input, questions }` and returns typed answers ([reference](https://developers.openai.com/api/reference/resources/decisions/methods/create)). The model ID was right and the endpoint was wrong.
- **Fix.** All three question types go to `<openaiBaseUrl>/decisions` with one question named `decision`. `yes_no` is a `predicate`, read from `probability` with `value = probability >= 0.5`, the same cut-off as Jev. `choice` sends `choices` and reads `choice`, `confidence`, and `probabilities`. `score` sends one `levels` entry per tier and reads `score` and `confidence`. A `refusal` answer, an unknown choice, or an out-of-range score is an error.
- **Score index.** The API counts levels from 0 (the LangChain reference says levels are indexed from 0 and the score is the probability-weighted average of those indices). The app counts tiers from 1, so `value = score + 1`. This is the one rule not stated in OpenAI's own reference text, so check it with a live score question.
- **Fallback.** HTTP 404 or 405 from `/decisions` means the host has no such route, so the question is retried once on chat completions. Other errors, including 400 for an unsupported model, are not hidden.
- **Source.** The request and response shapes come from the maintainer's copy of the OpenAI reference. The tests use a mocked `fetch`.

## Decision Test connection question

- **Change.** Test connection sends the same yes/no question to Jev, Gemini, and OpenAI: "Does a clear sky appear blue to human eyes mostly?", with the state "A clear daytime sky, seen by human eyes." The old state, "The sky is blue.", gave away the answer. The question text is the exported `DECISION_TEST_QUESTION` in `shared/ui/settings.js`.

## Jev goes to TypeSafe's official API, not jev-ai.org

- **Bug.** A valid key still got `Jev 401` from `https://jev-ai.org/api/v1/systemone/`. jev-ai.org is an independent third-party Jev host, not TypeSafe, and it issues its own `sk-jev-` keys. TypeSafe's own API is `POST https://api.typesafe.ai/v1/systemone`, with keys from console.typesafe.ai. A TypeSafe key sent to jev-ai.org is rejected. The trim fix earlier in this PR was correct, but it did not touch this cause.
- **Fix.** `JEV_URL` is `https://api.typesafe.ai/v1/systemone`. The body (`{ model, state, questions }`) and the answer (`answers.<name>`) are the same System One shape. The reader manifest's host permission changes from `https://jev-ai.org/*` to `https://api.typesafe.ai/*`. The agent already has `<all_urls>`.
- **Hint.** The Jev key field says: "A TypeSafe API key from console.typesafe.ai. Paste the full key, not the masked one."
- **Sources.** TypeSafe's JavaScript SDK on GitHub (see below).
- **Confirmed by TypeSafe's SDK.** `typesafe-ai/typesafe-sdk-js` v0.7.0 has `DEFAULT_BASE_URL = "https://api.typesafe.ai"`, posts to `/v1/systemone`, and sends `Authorization: Bearer <key>`. Its default model is `jev-latest`. The SDK does not list `jev-1.13` or `jev-1.14`, so those IDs remain unconfirmed.
- **Score fix.** The SDK types say score criteria are "indexed by score from zero", and the legend and probabilities are keyed by that 0-based score. The adapter passed the Jev score through as a 1-based tier, so every Jev score was one tier too low. It now returns `score + 1`, rejects a score outside 0 to (tiers − 1), and builds `legend` from the tiers.

## Gemini decision model list is enforced on load

- **Bug.** The select still listed `gemini-3.8-flash`. The store kept any saved string, and the select appends a saved value it does not know, so a chat model saved before the change stayed visible and in use.
- **Fix.** The store limits `decisionGeminiModel` to `GEMINI_DECISION_MODELS`. A stored value outside the list reads as `gemini-decision-1`, and saving one is ignored. Chat models are unaffected.

## Reader routing asks whether the page has the answer

- **Bug.** Routing asked a `choice` question (page, web, or both) with a state of only the page title and the user's message. The decision model never saw the page text, so it could not tell whether the page had the answer.
- **Fix.** Routing asks a `yes_no` question: does the page text contain the information needed to answer the user's message? The state is the message (3,000 characters), the page title and URL, and the page text (20,000 characters, marked untrusted). Yes routes to `page`. No routes to `web`, and the hint tells the chat model to call a web search tool before answering, or to say web search is off rather than answer from memory. `both` is gone.
- **Related misuse.** In a reported session, routing did not run (no `Routing:` chip). The chat model instead called `builtin_decide` six times as a lookup tool, with a `choice` question and no options, then answered from memory. The tool description now says it cannot look up facts or search the web, and that `choice` needs `options` and `score` needs `tiers`.
- **Tests.** They use mocked providers.

## Settings no longer clears the conversation; notes move to the settings page

- **Bug.** In both apps, **Settings** opened the options page in a tab. The side panel follows the active tab, so `onActivated` called `setTab` for the options tab and cleared the chat and history. Going back was another tab change. Saving a setting did not clear anything on its own.
- **Fix.** `shared/ui/options-tab.js` finds the app's options tab with `runtime.getContexts` (Chrome 116, the apps' minimum, no new permission), focuses it or opens one, and tells the panels which tab it is. `filterActivations` drops activations of that tab and lets only the latest activation reach `setTab`. A real page-tab switch still clears, as documented.
- **Limit.** An options tab opened outside the panel is recognized only after its page loads.
- **Not chosen.** A conversation per tab, or settings inside the panel, would also fix it, but both change documented behavior.
- **Notes.** The reader side panel shows only `Saved notes (N)`, which opens `options.html#notes`. The settings page lists every stored note at the bottom, with **Delete** per note and **Clear all notes** after a confirmation. `reader/notes.js` gains `count`, `listAll`, `remove`, and `clear`.
- **Spec.** `.kiro/specs/settings-tab-and-notes-fix/`.
- **Manual check in Chrome.** The tests use fakes for `chrome`, storage, and the DOM.

## Reply footer: provider, model, tokens, and a note star

- **Change.** Each reply ends with one footer line, above a thin border: the provider as an icon only (`✨` Gemini, `⚡` OpenAI, `🤖` OpenAI-compatible or any other ID), the model in a pill cut to 12 characters with `…`, and the full provider name and model on hover of either, `{total} tokens ({in} in / {out} out)` with locale separators, and a green `♻️ {cached} cached` pill only above zero. No model and no usage means no attribution. It replaces the `15 total · 10 in · 5 out · – cached` badge.
- **Which model.** `sendChat` now returns `provider` and `model`. `model` is what the last response reported (`modelVersion` for Gemini, `model` for OpenAI and compatible), else the configured model. Before, the agent showed the configured model and the reader showed none.
- **Star.** A quiet ☆/★ button sits at the right end of the same footer line, shown on hover or focus, always shown once on, and always shown on touch screens. In the reader it saves the answer as a note and deletes that note when turned off, replacing the **Save note** button. The agent keeps no notes, so there it highlights the reply for the rest of the conversation only.
- **Not included.** The requirement listed icons for other providers (Mistral, Requesty, Nebius, Ollama, a subagent). The apps do not support them, so only the three supported providers have entries; anything else gets the fallback.
- **Spec.** `.kiro/specs/response-attribution-footer/`.

## Banner on the page when the app can see the tab

- **Change.** While the app has access to a tab, it draws one line across the top of that web page, for example `👁 The Reader can see this tab (example.com). Its text is sent to your AI provider each time you ask.` An earlier version of this change drew it in the side panel; it moved to the page, where the user is looking.
- **When.** Reader: while the last page read succeeded, so `activeTab` is in effect. Agent: when at least one frame answered the scan. The agent's `<all_urls>` covers every site, so the banner tracks the tab it is connected to, not the permission.
- **How.** `shared/ui/page-banner.js`. The panel runs `pageBannerInPage` in the top frame with `scripting.executeScript` (both apps already have `scripting`; the reader uses its `activeTab` grant). The bar lives in a closed shadow root on `<ai-neev-kit-banners>`, fixed at the top with the highest z-index and `pointer-events: none`. It changes none of the page's own content.
- **Self-removal.** The panel renews it every 4 s. Each renewal keeps it for 10 s, so it disappears soon after the panel closes or access ends. A failed renewal is the access check.
- **Colors.** The panel reads its own theme tokens (`--surface-2`, `--text`, `--warn`) and passes them in, so the bar matches the chosen theme. The page side accepts only hex, `rgb()`, and `hsl()` values.
- **The reader's promise.** It still never changes a page's content, clicks, or types. The bar is its only addition, and the docs now say so.
- **Limits.** It covers about 24 px at the top of the page. Only the top frame gets it.
- **Spec.** `.kiro/specs/tab-access-banner/`.

## Pause this tab, and a compact icon header

- **Header.** Both panels have three compact controls in the top-right corner, in this order: **⏸** Pause (▶ when paused), the **🎨** theme selector, and **⚙** Settings. 26 px tall, 12 px text, each with a tooltip and an accessible name. Theme stays a native select so the current theme stays visible and keyboard and screen-reader support come free. The agent's Settings moved up from the actions row; **Refresh tools** stays there. Icons are text characters, not images.
- **Pause.** Per tab and per app, stored in `storage.session` under `readerPausedTabs` / `agentPausedTabs` (no new permission). It survives switching tabs, opening Settings, and closing the panel; it ends on Resume, tab close, or browser restart.
- **Reader while paused.** `refreshSnapshot` returns before any `executeScript`, so no path reads the page. No page text, selection, or routing is sent; the prompt says the tab is paused. The page's host is no longer pre-approved for fetches.
- **Agent while paused.** No scan, no page tools offered, guarded and manual execution refused, badge `⏸` (set by the service worker from the same key). Its page scripts stay loaded but idle; removing them needs a reload.
- **On pause.** The running reply is cancelled, open approvals are denied, the page banner is removed, and a notice offers **Clear chat**, because pause works going forward only.
- **Not done.** A timed pause was discussed and left out until chosen.
- **Spec.** `.kiro/specs/pause-tab-compact-header/`.

## App icons

- **Change.** Both apps had no icons, so Chrome showed its puzzle piece. Each app now ships 16, 24, 32, 48, and 128 px PNGs in `<app>/icons/`, listed under `icons` (16, 32, 48, 128) and `action.default_icon` (16, 24, 32). Reader: the orange tile with an open book and "R". Agent: the white tile with a robot head. Mapped from the supplied file names, `reader.png` and `agent.png`.
- **128 px.** A 96 px tile with 16 px of transparent padding, per Chrome's icon guidance. Smaller sizes use the full tile, because padding would make them too small to read.
- **Generation.** `scripts/icons.py` (`npm run icons`), Python standard library only, so no image package is needed. It crops to the rounded tile, makes the background and shadow transparent with an anti-aliased rounded mask, and box-filters with premultiplied alpha. The outputs are committed.
- **Tile detection.** A color threshold fails on the agent's white tile, which is barely brighter than the background. The strongest edge on the center lines finds the left, right, and top; the bottom is set to make the tile square.
- **Build.** `manifestRefs` now includes `icons` and `action.default_icon`, so a missing icon fails `npm run build`. `npm run package` already zips the whole app folder.
- **Small sizes.** The robot's gear eye and the book outline are soft at 16 px. Both stay recognizable; a simplified 16 px variant can be added if needed.

## WebMCP Explorer: the agent's name, page reading, and header icons

- **Name.** The agent is called **WebMCP Explorer** wherever a user sees it: manifest `name`, toolbar tooltip, side panel title, settings page, page banner, Pause tooltips, and the paused notice. Folder, storage keys, and settings stay `agent`.
- **Bug: it could not read the page.** It saw only what the page's WebMCP tools returned, so on a page with no tools the model said it had no tool to read it. It now has `builtin_read_page` (`agent/page-read.js`), which runs the reader's `extractPage` (moved to `shared/page/extract.js`; `reader/extract.js` re-exports it) in the top frame. Read-only, no approval, 12,000 characters per call with `offset`/`next_offset`. Offered only when the tab answered the scan and is not paused, first among the built-ins so the cap never drops it. No new permission: the agent already had `scripting` and `<all_urls>`.
- **Privacy change.** The agent now sends page text to the AI provider when the model reads the page. The page banner says so ("It can read this page and use its tools, with your approval for changes."), and Pause stops it.
- **Header.** Agent: **↻** Refresh tools joins the cluster, `[↻] [⏸] [🎨] [⚙]`, and the second header row is gone. Reader: **📝 N** saved notes joins the cluster, `[📝 N] [⏸] [🎨] [⚙]`, with `Saved notes (N)` as its tooltip and accessible name, and the bottom notes bar is gone.
- **Spec.** `.kiro/specs/webmcp-explorer-page-read-header-icons/`.

## Dictionary tool: builtin_define_word

- **Change.** A shared tool, `shared/dictionary/index.js`, looks up English words with the Free Dictionary API (`GET https://api.dictionaryapi.dev/api/v2/entries/en/<word>`, no key). Both apps offer it on every turn, read-only, with no setting.
- **Trimmed for the model.** Only `word`, `phonetic`, up to 6 `meanings` (part of speech, up to 3 definitions with examples, up to 5 synonyms and antonyms, no empty lists), `source`, and `license`. Audio and per-sound licenses are dropped. Text is capped at 500 characters. The sample `hello` answer shrinks to under half its size.
- **Fallback.** A 404, an answer with no meanings, or a failed request returns an error naming the active web search tool (`Use builtin_tavily_search to look up its meaning instead.`), or, with web search off, telling the model to say the word was not found. Both prompts repeat the rule.
- **Limits.** 10 lookups per message, shared HTTP helper (30 s, one retry on 429/503, no redirects). Input: 1 to 64 letters, spaces, hyphens, apostrophes.
- **Permissions.** Reader: new host `https://api.dictionaryapi.dev/*`; Chrome may ask the user to approve it on update. Agent: none (`<all_urls>`).
- **Budget.** With page read, dictionary, a two-tool web provider, and the decision tool, the agent's built-ins are 5 tools and about 3,500 characters, within the 5-tool, 8,000-character reserve.
- **Spec.** `.kiro/specs/dictionary-tool/`.

## Math tool: builtin_calculate

- **Change.** A shared tool, `shared/math/index.js`, evaluates math with the math.js web service: one `POST https://api.mathjs.org/v4/` with `{ expr: [...], precision? }`, answer `{ result, error }`. Both apps offer it on every turn, read-only, no key or setting. Expressions run in order in one scope, so variables carry over.
- **Result.** `{ results: [{ expression, result }], precision? }`, each result capped at 2,000 characters.
- **Errors for the model.** A 400 or an `error` in the answer: math.js's message plus a syntax hint and "try again with a corrected expression". An unreachable or failing service: "work it out step by step yourself and tell the user it was not checked by the calculator". Both prompts tell the model to use the calculator instead of computing in its head, and not to put personal data in expressions.
- **Limits.** 1 to 10 expressions of up to 500 characters, precision 1 to 64, 10 calls per message, 15 s timeout (the service stops at 10 s; 10,000 requests a day).
- **HTTPS.** The service's docs show `http://`. The tool uses `https://api.mathjs.org/v4/`.
- **Tool budgets.** Superseded below: page tools and built-ins now have separate budgets.
- **Permissions.** Reader: new host `https://api.mathjs.org/*`. Agent: none.
- **Spec.** `.kiro/specs/math-tool/`.

## Separate budgets for page tools and built-in tools

- **Change.** Page tools and built-in tools no longer share one 20-tool, 40,000-character limit. Each has its own budget in `TOOL_BUDGETS` (`shared/llm/schema.js`): page tools 15 tools and 32,000 characters, built-ins 8 tools and 12,000 characters. The global `TOOL_LIMITS` is their sum, 23 tools and 44,000 characters, so the final cap in `sendChat` never cuts a list that fits both budgets.
- **Why.** Adding the math tool had pushed the built-ins to 6 and the earlier fix took a slot from page tools (15 to 14). With separate budgets, adding a built-in never takes a slot or a character from page tools, and page tools never crowd out built-ins.
- **Room.** With every built-in on, the agent sends 6 built-ins in about 4,200 characters, leaving room for two more.
- **Reader.** Its tool list (built-ins only) is capped with the built-in budget.
- **Providers.** 23 function declarations is well within the Gemini and OpenAI limits.

## Formatted (Markdown) replies

- **Change.** Assistant replies are shown as formatted Markdown in both extensions (`shared/ui/markdown.js`, called from `appendAssistant` in `shared/ui/chat.js`). If formatting throws or comes out empty, the original text is shown. Spec: `.kiro/specs/markdown-replies/`.
- **C3 changes.** `markdown-it` (`^14.1.0`) is now the one runtime dependency. `PLAN.md` still says "zero runtime dependencies"; this entry supersedes it for C3.
- **`md.parse`, not `md.render`.** `md.render` returns an HTML string, which would need `innerHTML` (banned by C5 and by the source scan in `tests/ui.test.mjs`). The formatter walks markdown-it's token list and creates elements with `textContent`. The formatting is the same.
- **Safety.** `html: false` (raw HTML is shown as text). Only `http`, `https`, and `mailto` links become links, with `target="_blank"` and `rel="noopener noreferrer"`. Images are never created; the alt text is shown. More than 50 nested elements falls back to the original text.
- **Original text is kept.** Tracing, the conversation history, and reader notes receive the original Markdown text.

## GitHub Actions CI

- **Change.** `.github/workflows/ci.yml` runs `npm ci`, `npm run build`, `npm run check`, and `npm test` on pull requests to `main`, on pushes to `main`, and by hand. Spec: `.kiro/specs/github-actions-ci/`.
- **One job, Ubuntu, Node 22.** The README requires Node 21 or later, and development used Node 22. A matrix can be added later.
- **Build before test.** E2E-6 and `scripts.test.mjs` need `dist/` and `esbuild`. Without the build step they fail, as they did on a machine where `esbuild` was not installed.
- **`npm ci`.** It fails when `package-lock.json` does not match `package.json`.
- **Least privilege.** `permissions: contents: read`, no secrets, `persist-credentials: false`, and `pull_request` (never `pull_request_target`), so a fork's code gets no write access.
- **Actions.** Only `actions/checkout@v7` and `actions/setup-node@v7`, the latest majors when written (read from the tags on GitHub). Both run on Node 24. Pinning to a commit SHA instead of a major tag would be stricter and can be done later.
- **Required check.** Blocking a merge on a failed run is a repository setting (Settings, Branches), not part of this change.

## PLAN.md and DECISIONS.md moved into docs/

- **Change.** `PLAN.md` and `DECISIONS.md` moved from the repository root to `docs/`, so the root keeps `README.md`, `LICENSE`, and the submission documents (`DISCLOSURE.md`, `KIRO_USAGE.md`, `SUBMISSION.md`). Spec: `.kiro/specs/move-plan-decisions/`.
- **References.** Every mention elsewhere in the repository (README, specs, steering, docs pages, and the three `see docs/DECISIONS.md` messages in `scripts/`) now says `docs/PLAN.md` or `docs/DECISIONS.md`. Earlier entries in this file that say `PLAN.md` mean this same file, now in the same folder.
- **Not published.** `docs/` is the root of the documentation site, so `docs/.docs7ignore` lists both files. The Docs7 CLI reference documents this file (and `.mintignore`) for uploads; it does not say whether a GitHub-connected deployment reads it, so check the next deploy. `PLAN.md` holds text such as `{requirements.md,design.md,tasks.md}` that the site's MDX parser could reject.
- **Old links.** A link to either file at the repository root now returns 404. GitHub keeps no redirect.

## Code review fixes (2026-12-01)

An independent code review had 11 findings (R1 to R11). Each was checked against the code before any change. Spec: `.kiro/specs/code-review-fixes/`.

**Fixed**
- **R2, model requests refuse redirects.** `fetchText` forces `redirect: "error"`. A cross-origin redirect keeps custom headers such as `x-goog-api-key`, and the agent has `<all_urls>` host permission, so permissions would not have stopped it. A base URL that redirects now fails; the fix is to use the final address.
- **R8, budgets.** At most 16 tool calls run per step; the rest get an error response (both providers need a response for every call). Page reads are limited to 10 and page tool calls to 20 per turn.
- **R5, the opaque origin.** All frames with no named origin report `null`, so "Always allow" is not offered for it and is never remembered.
- **R3 (part), rescans and storage.** Scans started by a page's tool-change messages run at most once every 1,500 ms per tab. The agent restricts `chrome.storage.local` to trusted contexts on each start.
- **R7, vault.** Keys that cannot be unlocked are reported on the settings page. Keys are not saved when the browser cannot store the master key. The master key is created in one transaction. An empty form value no longer overwrites a stored key that could not be read.
- **R9 (part).** The "no modelContext" message says WebMCP is a preview needing Chrome 146 or later with `#enable-webmcp-testing`. `package.json` has `engines` (`node >=21`). `confirmToolCalls` has a comment.
- **R1, R6, R11, documentation.** Model IDs are described as tested by hand by the maintainer (reported 2026-12-01). The security page, both settings notices, `DISCLOSURE.md`, and the README now name the dictionary and math services, which are always on and need no key. "Read-only" is described as the page's own claim, the banner as best-effort, and the old Jev address in `docs/PLAN.md` points to the current one.

**Not changed, with the reason**
- **The install flag and detectability (R3).** See S3 above. The flag keeps re-injection idempotent, and the `postMessage` channel reveals the extension anyway.
- **`match_about_blank` (R3).** A test pins it and nothing shows it is unneeded. Left to the maintainer.
- **`minimum_chrome_version` stays 116 (R9).** The agent still reads pages, searches the web, looks up words, and calculates without WebMCP, so raising it would block those uses. The message explains the WebMCP requirement instead.
- **`confirmToolCalls` stays (R9).** `docs/PLAN.md` lists it, four docs describe it as inert, and tests pin it.
- **Lint (R9).** A linter would be a second dev dependency, against C3. The maintainer decides.
- **R4, the duplicated side-panel shell.** A real maintenance risk, but a refactor. It needs its own spec.
- **R10.** `settings.js` is long but linear, and the notes race needs two writes within milliseconds from one user.
- **Turning off the dictionary and math tools.** Would be a feature (a setting per tool). Not part of this fix.

## Check tools: a model review that reads the standard of the day

- **Change.** The agent's header has a **Check tools** button (🩺). When the panel lists at least one tool and the tab is not paused, it asks the user's selected language model to review the page's tools and either rate them (a score and up to 5 short suggestions) or mark them Dangerous (up to 5 reasons, each quoting the tool text). Spec: `.kiro/specs/webmcp-tool-check/`. Page: `docs/agent/tool-check.mdx`.
- **The model decides, not a rule list.** The WebMCP standard keeps changing, so the extension holds no copy of its rules. The request names the two sources of record (`https://developer.chrome.com/docs/ai/webmcp` and `https://webmachinelearning.github.io/webmcp/`) and tells the model to read their current versions. A first design with fixed rules written from a snapshot of the standard was dropped for that reason.
- **Whether the standard was read comes from what happened.** The card says "read" only when a web fetch returned text (at least 500 characters) from one of the two hosts. A claim by the model does not count. Without web search the model judges from memory, and the card says so.
- **The reviewer is not given any power.** It gets only the web provider's read-only tools, never page tools or `builtin_read_page`. A fetch of the two hosts runs freely and any other address asks first, as in chat. The tool list is marked as untrusted data inside a delimited block, and the block cannot be closed from inside.
- **The reviewer can be attacked, and the card says so.** The page controls the text under review, so a model can be talked into a good rating. A good score means "no problem seen", never "safe". The approval prompt stays the real protection. A deterministic backstop for the Dangerous verdict was left out on purpose and can be added without changing this one.
- **The reply is checked, not trusted.** Only the expected fields are kept, the score is limited to 0 to 100, the label always follows the score, and the counts and lengths are capped (`docs/limits.mdx`). Everything is shown with `textContent`.
- **Code layout.** All of it is new files under `agent/tool-check/`. Existing files change only for wiring: `agent/sidebar.html` (button, region, stylesheet link), `agent/sidebar.js` (one import, one mount call, one update call in `showTools`), and the header test. `shared/`, `agent/guard.js`, `agent/tools.js`, and the manifest are unchanged. The result has its own region, so `shared/ui/chat.js` has no new method.
- **Demo.** `public/tool-check-demo.html` registers a good, a sloppy, or a risky tool set (`?set=`). Nothing in it does anything real.

## Tool check result: short card in the panel, full result on the settings page

- **Change.** The side panel's narrow `#tool-check` region (max-height 45% of an already narrow column) made a review with several suggestions or reasons hard to read. The short card now shows at most 2 suggestions or reasons (`SHORT_CARD_MAX_ITEMS` in `agent/tool-check/view.js`), out of the 5 the model's reply can carry, and ends with a link to a new **Tool check** section at the bottom of the agent's settings page, which shows the full, uncapped result. Specs: `.kiro/specs/webmcp-tool-check/` (the original feature) and `.kiro/specs/tool-check-settings-panel/` (this change).
- **Modeled on the reader's saved notes.** The reader already has exactly this shape for a different feature: a short indicator in the panel (`📝 N`), the full detail on the settings page (`reader/notes-section.js`, `reader/options.html#notes`), and a link that opens or focuses the one options tab at that section (`shared/ui/options-tab.js`). This feature reuses that mechanism rather than inventing a new one: `agent/tool-check/store.js` mirrors `reader/notes.js`, and `agent/tool-check/settings-section.js` mirrors `reader/notes-section.js`.
- **Only the most recent review is stored.** `agent/tool-check/store.js` keeps a single record in `chrome.storage.local`, overwritten by each new successful (`ok` or `dangerous`) review. A failed or unreadable check is never saved, so the last good result is never erased by a check that could not be completed.
- **No duplicated rendering.** `agent/tool-check/view.js`'s `reviewBody` gained an optional `maxItems`; both the short card and the full settings-page section call the same function, the difference being whether a cap and a link are present. A future change to how a suggestion or reason is shown only happens in one place.
- **The stored origin list is never truncated**, even though the side panel's own display caps it at 3 plus an ellipsis for its own `Checked N tools from …` line. The controller saves the full `origins` list it computed, separately from what it then displays.
- **The embedded card's Close button is now conditional**, not always created: `renderCheckCard`'s `onClose` is optional, since the settings page's own **Clear** action (which deletes the stored data, unlike the side panel's Close, which only dismisses the display) made a second, do-nothing Close button inside that page's card confusing.
- **No new permission.** `chrome.storage.local` is already available to the agent (`storage` permission; `agent/storage-access.js`, unchanged, already restricts it to trusted contexts, which both the side panel and `agent/options.html` are).

## Bugfix: OpenAI 400 "reasoning_effort" whenever a turn declared a tool

- **Bug.** `chatOpenAI` in `shared/llm/providers.js` never set `reasoning_effort`, and for `gpt-6-luna` — this project's own default OpenAI model — OpenAI's `/v1/chat/completions` applies a server-side default that is incompatible with function tools, answering `OpenAI 400 Bad Request: ... reasoning_effort ...`. Almost every real turn declares a tool (page tools, the active web provider, the dictionary, the calculator, the optional decision tool, and the **Check tools** review), so this hit any fresh install that picked OpenAI with its default model and asked for anything that uses a tool. Spec: `.kiro/specs/openai-reasoning-effort-tools/`.
- **Fix.** For the real OpenAI endpoint (`provider.id === "openai"`) only, when at least one tool is declared, the request now includes `reasoning_effort: "none"`. If that still gets a 400 naming `reasoning_effort` (some model families reject `"none"` specifically — an inconsistency confirmed across OpenAI's own model lineup), the same request is retried exactly once with the field removed. This mirrors the shape of `shared/decision/openai.js`'s own existing one-time fallback retries (404/405 to chat completions, json_schema to json_object on 400), rather than inventing a new retry pattern.
- **Never sent to a custom endpoint.** `provider.id === "custom"` (an OpenAI-*compatible* endpoint the user points elsewhere) never gets `reasoning_effort`, with or without tools. Whether an arbitrary compatible server accepts, rejects, or needs that field is unverified, and this codebase does not guess at provider behavior it has not seen live (the same caution as the unverified-live entries elsewhere in this file).
- **Why not `postJson`'s error shape.** `shared/decision/openai.js`'s existing fallback matches on `err.status`, which comes from `requestJson` (`shared/web/http.js`), a *different* helper that attaches `.status` to its thrown error. `chatOpenAI` uses `postJson`, defined separately inside `shared/llm/providers.js`, whose thrown error carries no `.status` — only a formatted message string. Rather than widen `postJson`'s error shape (which every other caller of it, including the Gemini path, would then also carry), the retry matches on the word `reasoning_effort` appearing in the message text, which is present in OpenAI's own error body for this exact failure.
- **Verified unaffected.** Gemini (`chatGemini`, a separate function) and `shared/decision/openai.js` (whose chat-completions fallback never sends `tools`, so the bug's trigger condition cannot occur there) needed no change, confirmed by their existing tests passing unmodified.

## Bugfix: agent's Jev Test connection failed with a genuine browser CORS error

- **Bug.** Jev's Test connection succeeded from the reader's settings page but failed from the agent's with a real, browser-enforced CORS preflight error (`No 'Access-Control-Allow-Origin' header is present`), even though the decision-model request code is identical between the two apps and the agent's manifest declared `host_permissions: ["<all_urls>"]`, a pattern this file's own earlier Milestone 8 record treated as a superset of the reader's explicit host list and therefore already sufficient. Reloading the agent extension did not change the result, ruling out a stale-manifest-cache explanation. Spec: `.kiro/specs/jev-agent-failed-to-fetch/`.
- **Corrected assumption.** `<all_urls>` and an explicit host list are not equivalent at runtime, even though `<all_urls>` is textually broader. Chrome subjects a broad wildcard host permission to the user-controlled **Site access** setting (`chrome://extensions` → Details → Site access: On click / On specific sites / On all sites); an explicit host list (the reader's approach) is granted unconditionally at install and is not subject to that toggle at all. If Site access for the agent is not "On all sites," its `fetch()` calls to any host — including ones `<all_urls>` textually covers — run unprivileged and hit genuine CORS enforcement, independent of the manifest file's content or a reload. This supersedes the Milestone 8 reasoning that `<all_urls>` already covered the Jev host for the agent: it covered it on paper, but paper coverage does not guarantee the permission is active at runtime for a wildcard grant.
- **Fix.** `agent/manifest.json`'s `host_permissions` now lists the same nine explicit API hosts as `reader/manifest.json`, instead of `<all_urls>`. This is for the agent's own `fetch()` calls (LLM providers, decision models, built-in tools) only. `content_scripts.matches` still uses `<all_urls>` unchanged, since the agent must still be able to inject its page bridge into any site to discover WebMCP tools — that is a separate grant from `host_permissions` and was not part of this bug.
- **Verified unaffected.** `chrome.scripting.executeScript` (tab injection for tool discovery) and the content/injected scripts do not depend on `host_permissions`, only on `scripting` and `content_scripts.matches`, confirmed by reading `agent/background.js`, `agent/sidebar.js`, and `agent/content.js`/`agent/injected.js`; none of them call `fetch()` or reference an API host. Tests asserting the agent's exact `host_permissions` value (`tests/agent.test.mjs`, `tests/reader.test.mjs`, `tests/hermetic-e2e.test.mjs`, `tests/tool-check-ui.test.mjs`) were updated to the new explicit list; `docs/agent/permissions.mdx` was updated to list the nine hosts and to stop attributing the content-script-injection explanation to `host_permissions`.

## Bugfix: Gemini decision model 404s on `gemini-decision-1`, for both apps

- **Bug.** `decideWithGemini` sent every Gemini decision request to `POST .../v1beta/models/gemini-decision-1:generateContent`, and Google's live API answered `404 NOT_FOUND`: `models/gemini-decision-1 is not found ... or is not supported for generateContent`. This is the default and only entry in `GEMINI_DECISION_MODELS` (see the Milestone-era entry above, "Gemini decision model is `gemini-decision-1`", itself already marked "not verified" at the time), so every install with Gemini selected as the decision provider hit this on the very first Test connection, in both apps (the decision code is shared).
- **Why `generateContent` 404s.** `gemini-decision-1`, released 2026-11-11, is Google's own model name, but per Google's announcement of the Gemini Decisions API, it does not support `:generateContent` at all. It answers typed yes/no, choice, and rubric questions with zero output tokens, and only through a dedicated endpoint, `POST https://generativelanguage.googleapis.com/v1beta/decisions`, with a request/response shape unrelated to chat completion. Source: [Google's Decisions API announcement](https://blog.google/innovation-and-ai/technology/developers-tools/gemini-decisions-api/).
- **Fix.** Rewrote `shared/decision/gemini.js` to call `POST .../v1beta/decisions` instead, with a request body `{ model, input, questions: { decision } }` and a response read from `{ answers: { decision }, usage }`. The question-type mapping (`yes_no`→`noul`, `choice`→`choice` with a `criteria` map, `score`→`score` with `criteria` as the tiers) mirrors `shared/decision/jev.js` exactly, since TypeSafe's own Decisions-style API already uses this same shape and convention.
- **What is independently confirmed, and what is not.** The `noul` (yes/no) request and response shapes are confirmed against a live example response (`{ answers: { <key>: { type: "noul", noul: 0.99, confidence: 0.99 } }, usage: {...} }`) and the request shape from a third-party client's documented contract (`model`, `input`, `questions` keyed 1–1,000 by name). The `choice` and `score` answer field names (`choice`, `score`, `probabilities`) are not independently confirmed against Gemini's Decisions API docs; they follow this project's own existing convention for the same three question types (Jev and OpenAI's Decisions API both already use `choice`/`score`/`probabilities` this way). If Gemini's real `choice`/`score` shape differs, only those two branches in `shared/decision/gemini.js` need correcting — `yes_no`/`noul` is confirmed end-to-end and should not need revisiting.
- **No chat-completions fallback was added**, unlike OpenAI's adapter (`shared/decision/openai.js`), which falls back to chat completions when a host has no `/decisions` route. Gemini's Decisions API is a fixed Google endpoint, not a user-configurable base URL, so there is no "unknown host" case to fall back for, and `gemini-decision-1` has no chat-completions-compatible substitute of its own (it has zero output tokens).
- **Tests.** `tests/decision-adapters.test.mjs`, `tests/decision.test.mjs`, `tests/jev-key.test.mjs`, and `tests/hermetic-e2e.test.mjs` were updated from the old `:generateContent`/JSON-schema mocks to the new Decisions API request/response shape. `docs/decision-models.mdx` updated to match.

## Agent content scripts match four patterns (2026-12-02)

- **Change.** Both `content_scripts` entries in `agent/manifest.json` match `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`, and `http://[::1]/*`, instead of `<all_urls>`. The first three were narrowed by hand. `http://[::1]/*` was missing, so pages on the IPv6 loopback host got no injection. It is now added.
- **What does not change.** `host_permissions` stays the nine fixed API hosts. `all_frames`, `match_about_blank`, `run_at: "document_start"`, and the `MAIN`-world script are as before. The reader manifest has no content scripts.
- **Supersedes.** The "What still shows a warning" line in "webNavigation removed from the agent", which says `<all_urls>` stays. Earlier entries stay as history.
- **Docs and tests.** `docs/PLAN.md` (manifest sample, E2E-6), `docs/agent/permissions.mdx`, `docs/testing.mdx`, `.kiro/specs/ai-neev-kit/design.md`, `.kiro/specs/code-review-fixes/design.md` (R2, R3), `tests/agent.test.mjs`, and `tests/scripts.test.mjs` now state the four patterns.
- **Manual check in Chrome.** Whether `about:blank` frames under a non-matching parent still receive the scripts.

## Jev has one model, `jev-latest` (2026-12-02)

- **Change.** `JEV_MODELS` is `["jev-latest"]` and the default `jevDecisionModel` is `jev-latest`. `decideWithJev` always sends `model: "jev-latest"`, whatever is stored. The Jev settings panel has no Model select, only the API key field. A stored older value (`jev-1.13`, `jev-1.14`, or an unknown ID) is never shown and never sent. `jevDecisionModel` is also dropped from the Jev dirty-tracking list in `shared/ui/settings.js`.
- **Why.** TypeSafe's SDK lists only `jev-latest` as a model. `jev-1.13` and `jev-1.14` were unconfirmed IDs.
- **Supersedes.** The "Jev model list" entry in Milestone 1 stays as history. This entry replaces it.
- **Assumption.** The literal ID `jev-latest` comes from the TypeSafe SDK default, not from the maintainer.
- **Docs and tests.** `docs/PLAN.md`, `docs/decision-models.mdx`, `docs/settings.mdx`, `.kiro/steering/project.md`, and the tests that used `jev-1.14` were updated. `.kiro/specs/jev-agent-failed-to-fetch/` is a historical record and was not rewritten.
## Agent tab scan uses activeTab and names the failure (bug fix, 2026-12-02)

- **Bug.** On https pages outside the nine API hosts, such as news.google.com, the panel showed "Tab origin unknown." and a generic notice. `getAllFrames` called `executeScript` without host access, swallowed the rejection, and returned `[]`. The earlier narrowing of `host_permissions` (`jev-agent-failed-to-fetch`) removed the access the scan had relied on. The confirmation step in `.kiro/specs/fix-agent-tab-scan-active-tab/bugfix.md` (run `executeScript` from the panel's DevTools and read the error) has not been run.
- **Change.** The manifest gains `activeTab`. The toolbar click is handled by `chrome.action.onClicked`, which calls `sidePanel.open` before any await and then sends `AGENT_ACCESS_GRANTED` so an open panel and the badge scan the tab again. `setPanelBehavior` is `openPanelOnActionClick: false`, as in the reader.
- **Failure categories.** `getAllFrames` throws `FrameScanError` with `accessNotGranted`, `restricted`, `loading`, or `error`. The message is fixed text and never includes the browser's error text. The panel shows it in the status line and the tools list. `builtin_read_page` throws the same category. `frameOrigins` (used by the approval guard) still treats an unscannable tab as having no frames.
- **Badge.** `?` on a tab that has no access yet, blank for restricted pages and other failures, as before for counts.
- **Alternative not chosen.** Each content script reporting its frame to the background with `runtime.sendMessage` and `sender.frameId`. The user chose `activeTab`.
- **Costs.** Click the icon again after a tab switch or navigation. `?` shows on tabs not clicked. The install warning stays, because `content_scripts.matches` still lists `https://*/*`.
- **Manual check in Chrome.** That the `onClicked` click grants `activeTab` for the agent (it does for the reader, per Chromium issue 336592430), how long the grant lasts across reload and SPA navigation, and whether the localhost demo page scans without a click. The tests use a fake `chrome`.

## Reader highlights passages the model picks (2026-12-02)

- **Change.** New reader-only tool `builtin_highlight_page` (`reader/highlight.js`). For "where does the page talk about X?" the model picks the matching passages, even when the words differ, and passes each as an exact quote from one page section. `highlightInPage` finds each quote in the live page and paints it.
- **Why quotes.** `extractPage` flattens the page to text and keeps no link to DOM nodes, so the model cannot point at a node. A quote search on the live page needs no change to extraction. A paraphrase or invented quote is not found, and the result tells the model so. This is the limit on correctness: a semantic pick is only as good as the quote.
- **Why the Custom Highlight API.** It paints ranges without adding or editing any node, which keeps "the reader never changes the page's content". The color comes from a constructed stylesheet added to the page's `adoptedStyleSheets` and removed on clear. Wrapping text in `<mark>` was rejected: it edits the DOM and can break pages that manage their own nodes.
- **Approval.** None. Highlighting only marks text that is already on the page and clears with one click. This departs from a literal reading of C7 (model-initiated page mutations need approval). The owner has not been asked; if approval is wanted, route `runHighlight` in `reader/sidebar.js` through `approval.request`.
- **Lifecycle.** Each call replaces the earlier highlights. They clear on the **🖍** button, on pause, on a tab switch, and when the page loads again. The tool is offered only when page text was read and the tab is not paused. It is pinned to the tab the turn started in.
- **No new permissions.** `activeTab` and `scripting`, as for reading the page.
- **Manual check in Chrome.** Painting, scroll, the stylesheet color, clearing, and behavior on real pages. The tests use a fake DOM.
- **Limits.** Top frame only. No iframes, closed shadow roots, or form fields. The model sees at most 40,000 characters.

## Ontology engine, phase 1: the model only names topics (2026-12-02)

- **Change.** New `shared/ontology/` (no UI, no storage, no `chrome.*`, not called by any app yet). It is phase 1 of `.kiro/specs/ontology-topics/`.
- **The principle.** The model does one small job and code does the rest, because users will connect models of very different strength. The model is asked for 5 to 10 topics as `{"topics": [...]}`. Counting, scoring, keys, the glossary, relations, their types, their evidence, and every limit are computed by code, and the result is the same for the same page and the same reply. A weak model gives a thinner graph and never a broken one.
- **Tolerant reply reader.** Any reasonable shape is accepted (see `docs/shared-library.mdx`). A plain sentence of chatter is not read as a topic.
- **"Unusable" means no topic on the page.** The spec said "no readable topic". While testing, a short chatter reply such as "no idea" read as a topic and skipped the retry. The test is now whether any named topic occurs on the page. A reply of only invented topics is retried once, then built by code.
- **Fallback.** The code finds frequent phrases itself, then short titles and headings (one to three words, whole, never cut to a fragment). The spec said "shortened to at most four words"; a trial on this repository's own docs showed that cutting headings gave fragments such as "leaves your device", so long headings are no longer used.
- **Definitions and relations ignore headings.** A heading that is only the term uses the sentence after it as its glossary entry, and a title or heading line never creates a relation. Both came from the same trial.
- **Relations.** Cue words are looked up between the two mentions only, as the spec says, and a cue right after a negation ("no part of", "does not use") is ignored. The trial showed "adds no part of the page" being read as `part-of`.
- **Retries.** One retry, with the first exchange as history. An error from the provider or the network is thrown as it is and never turned into the fallback.
- **What the trial showed.** The code-only path, run on four real pages (three docs pages and the demo article) with no model, finds common words such as "page" and "model" as often as real topics, and the relations are mostly `related-to`. This is why the model path is primary.
- **Known mistakes the rules make.** "The keepers are a small, quiet experiment" reads as `is-a` (an adjective is taken for a noun). Cue words are English only.
- **Not done in this phase:** storage, any UI, any setting, the web search call for Study, model-written definitions.

## Reader Topics page, phase 2 of the ontology feature (2026-12-02)

- **Change.** A Topics page in the reader (`reader/ontology.html`) and an **Analyze topics** button in the side panel, behind the setting `ontologyEnabled` (default off). Phase 2 of `.kiro/specs/ontology-topics/`. No new permission, no manifest change, no new dependency. Study (phase 2.1) and a `d3-force` layout (phase 3) are not part of it.
- **Where the analysis runs.** In the side panel, because the panel reads the page. It calls `analyzePage`, keeps the result as an unsaved draft in `chrome.storage.session` (memory only), and opens the Topics tab. The page only shows a record. Pausing, switching tabs, turning the setting off, or cancelling throws the result away.
- **The Topics tab does not clear the chat.** The panel ignores its activation the same way as the settings tab, through a small wrapper over both `createOptionsTabs` helpers.
- **Saving.** Explicit only. One graph per page (replace by address without the `#hash`), at most 100, in IndexedDB in the page's own origin, unencrypted, with a notice in the settings and on the page. Every stored record is checked with `validateRecord` on the way out, and one that no longer validates is ignored with a warning. The connection is closed when another tab or a newer version wants the database.
- **Layout.** One interface for every layout (`layout({ nodes, edges, width, height }) -> Map`, plus a session that takes drags). Phase 2 has the static layout: rings of 6, 12, 18 around the most connected topic, drawn as ellipses so the picture uses the width of the canvas. Pan, zoom, and selection do not depend on it. A drag is reported as a position change and nothing else, so a later force layout can react to it.
- **Colors.** Only theme variables, in a stylesheet with no color value. Relation types differ by line style and arrowhead shape as well as color. The 10 colors in use measured at least 4.4:1 against the graph background in all six themes (text and labels at least 5.7:1), checked in a browser. `paper` is the lowest.
- **Two bugs the browser trial found, both fixed.** The layout used a circle on a wide canvas, so labels collided. Chrome drew a black box around a focused node after a click, because only `:focus-visible` was handled.
- **Known weaknesses, not fixed.** Straight edges can pass behind other circles (for example a `causes` edge between two topics with another between them). Labels get small in a narrow window because the SVG scales with its width. Both are for the phase 3 review (`.kiro/specs/ontology-topics/`).
- **Tests that changed on purpose.** The reader's defaults now include `ontologyEnabled`, and the tab-activation test accepts the reader's wrapper. Nothing else was loosened.

## Topics: relations by nearness, and Study (phase 2.1) (2026-12-02)

- **The report.** After phase 2 was merged, a real run showed circles and no edges. The page code drew every edge it was given, so the cause was the data. Phase 1 related two topics only when one sentence mentions both, and real pages often never do. A short opinion piece I wrote to test this gave **0 relations** with five topics that were all on the page. On a page with no sentence-level relation the graph is only circles.
- **Change.** Relations now come in three levels by how close the two topics are: one sentence (typed by cue words, as before), one paragraph in different sentences, and neighbouring paragraphs (both `related-to`, with the two sentences joined by "…" as the evidence). A pair has one relation, at its strongest level. A heading line breaks the neighbourhood of two paragraphs, and a title or heading never relates anything.
- **Why only for isolated topics.** The first version linked every nearby pair. On the 10-topic sample page that gave 20 relations, the cap, with 9 of them from nearness alone, and the graph was a tangle. So the two weaker levels only connect a topic that no sentence links, one strongest link each (level 2 before 3, then the higher weight, then by name). The sample page now has 12 relations and the opinion piece has 2. This is a judgment call on how much to show. It is easy to change in `buildRelations`.
- **What it does not fix.** A topic with no topic near it still has no edge. Most relations are `related-to`, because plain prose rarely has cue words between topics. The page now says when a graph has no relation at all.
- **Record format.** No change. `weight` now means: the number of sentences (level 1), paragraphs (level 2), or neighbouring pairs (level 3).
- **Study.** The Topics page has a **Study** box. It acts on the selected topics (or **Select all**) and, in one click, asks the model for up to 8 questions and, when web search is on, runs up to 3 searches by topic name for up to 5 links each. Both run at once and a failure of one does not hide the other. The prompt carries the selected topics, their definitions, and the sentences that link them, never the page. Questions are display-only with a Copy button, and each is linked by code to the selected topics it mentions. Links come only from the search provider and are plain `http` or `https` anchors that open in a new tab; nothing fetches them. Nothing from Study is saved, and it clears when another graph is opened. No new setting, permission, or dependency.
- **Chatter is not a question.** The first test run kept "I am not able to help with that" as a question. A question must now end with a question mark or start with a word that asks or tells ("What", "Explain", …).
- **Cancel is immediate.** In a browser run with a slow network the button stayed on Cancel until the searches finished, because the page waited for everything to settle. Cancel now resets the box at once and ignores whatever arrives later. A search already on its way cannot be recalled, and it still counts against the web budget.
- **Layout.** On a wide window the graph stays in view while the long side column scrolls.
- **Not fixed.** Straight edges still cross other circles, which a nearness link can make worse. Labels get small in a narrow window.

## Topics: denser links, a Links control, a full-width Study (spec `topics-links-and-study-layout`)

- **The feedback.** After a real run: topics, glossary and questions were good, edges too sparse. The earlier rule connected only topics no sentence linked, one link each.
- **Change.** The engine records every nearby pair at its strongest of four levels (same sentence, same paragraph, neighbouring paragraphs, same section). The page draws up to a chosen level with a **Links** select, default "Plus neighbouring paragraphs", remembered in `localStorage`. Weaker levels are lighter. Layout uses all relations, so changing the level hides or shows edges and nothing moves. The default is a guess and may need tuning.
- **Record version 2.** Each relation has `level`. Version 1 records still open (level 1). Cap raised from 20 to 45.
- **Study.** Only level 1 and 2 relations go into the prompt (at most 12). The section is full width between the graph and the saved graphs, with **Copy all** for questions and for links. I read "a complete link too" as Copy all; this was not confirmed.

## Topics: relations from the model, ranked questions, no code fallback, fixed OpenAI address (spec `fix-topics-relations-scoring-glossary`)

- **The feedback.** After PR #56: an edge must exist because two concepts are related, not because they sit near each other in the article; Study questions should be judged by the decision model; the glossary sometimes listed "Table of contents"; and the OpenAI decision call used the chat base URL and fell back to chat completions on a host without `/decisions`.
- **Relations.** The model proposes them in the same answer as the topics, as general knowledge. Code keeps a proposal only when both ends are kept topics, and labels it `page` when one sentence of the page mentions both (that sentence is the evidence, its cue words give the type and direction) or `general` otherwise (no evidence, drawn lighter). The four nearness levels, the Links control and `links.js` are gone, and so is the rule that the model only names topics. A general relation can be wrong, since the code cannot check a fact.
- **Record version 3** (`origin` replaces `level`, `source.mode` is gone) is the only version read. Nothing was released with an older one, so there is no migration.
- **Questions are ranked in one decision request.** `decideMany` sends one `score` question per suggested question in a single request (Jev and Gemini by id, OpenAI as an array). The question text is in the score question and the state is graph data only. The questions are shown first and re-ordered when the rating arrives, best first, each with a rating like `good (3/4)`. Nothing is removed. No decision model: one grey line says so. A failure: one line with the error, questions unscored. A first idea of one call per question was rejected. The rating threshold and the four tier descriptions are guesses to tune with use.
- **No code fallback in the analysis.** If the model's answer is unusable twice, the analysis fails with a message. With a decision model set, the first graph is rated in one request and a rating below `good` asks once more; the second answer is used whatever its quality, or the first one if the second is unusable. This was the user's design: simpler than a code path that made up topics from word counts.
- **Glossary.** Only a prompt nudge (skip navigation, menus, tables of contents). No filter. If a page furniture entry still appears in real runs, the quality check may catch it, or a generic rule can be added from a real example.
- **OpenAI address is fixed** for chat and decisions (`OPENAI_BASE_URL`), in both apps. The `openaiBaseUrl` setting and its field are gone; another host uses the OpenAI-compatible provider. The Decisions API belongs to OpenAI, so the chat-completions fallback and its helpers were deleted. This also means the OpenAI key can only go to api.openai.com.
- **The five relation types** stay a fixed list. As the system is used and a need appears, the list can become configurable so the code stays generic. The prompt already builds the list from `RELATION_TYPES`.
- **Both prompts end with the month and year line**, like the other prompts.

## App-prefixed stored names (spec `fix-app-prefixed-storage-keys`)

- **Rule.** Every value an app stores starts with its storage name and an underscore: `reader_` for the Reader, `explorer_` for the Agent (WebMCP Explorer), as the user chose. Settings (`reader_openaiApiKey`, `explorer_customBaseUrl`, …), notes (`reader_notes`), the Topics draft (`reader_ontologyDraft`), paused tabs (`reader_pausedTabs`, `explorer_pausedTabs`) and the last tool check (`explorer_toolCheck`). The settings store is the only place that maps a setting name to a stored name; callers keep `settings.openaiApiKey`. A test reads every storage call in `reader/`, `agent/` and `shared/` and fails on a name that is not prefixed.
- **What it is not.** Each extension's `chrome.storage` is already private, and the two apps are separate extensions. The prefix makes ownership visible and keeps names apart; it is not extra protection.
- **No migration** (user decision, nothing was released). Old names are neither read nor removed. Keys must be entered once more.
- **Not in this round.** The report that OpenAI and OpenAI-compatible keys and the base URL get lost was not reproduced. The suspected cause, an older options tab saving its whole form over newer values, waits for the user's two-tab check in the spec. One stored key per provider was already the case.

## Fetch approval for same-site addresses with data, a new site clears the agent's chat, page data capped at the source (spec `fix-egress-origin-caps`)

- **Same-site fetch with a query string asks.** The fetch approval exempted any address on the tab's host or a host the user typed. A planted instruction could make the model scrape `https://<page host>/?q=<the user's message>`. An address on those hosts with a query string now asks, unless it is exactly the page's own address or an address the user typed. Addresses with no query string still run without a prompt, so reading more of the same site stays quick. A path can still carry data; this narrows the channel without prompting on every same-site page.
- **Another site in the same tab clears the agent's conversation.** History and "Always allow" grants were cleared on a tab switch only, so after the tab moved from site A to site B, B's tools could be handed what was said on A. When a scan finds a different top origin, the panel now cancels the turn and any approval, clears the history, the grants and the chat, and says so. A reload of the same site keeps them. Read-only tools and the per-origin "Always allow" stay as designed (owner's choice).
- **Caps at the source.** A page tool's schema over 8,000 characters becomes an open object schema, and a tool result over 32,000 characters is cut with a marker, in the content script (`sanitizeTool`, `capPageResult`), which the page cannot change. The page runtime runs in the page's own world, so it is not the place for the cap.

## The Kiro theme replaces Mono (spec `kiro-theme`)

- **Change.** The Mono theme is now **Kiro** (id `kiro`) in both apps: a dark violet palette with Kiro's brand purple `#7c3aed` as the accent (the brand purple in the theming contract of Kiro's KiroCrew repository), white text on accent fills (5.7:1), and text, muted, danger, ok and warn colors at 4.5:1 or more on every surface. A test checks those ratios.
- **No migration.** A stored `mono` reads as the default theme, like any unknown theme.
- **Links in a lighter purple.** `#7c3aed` is about 3.4:1 on the dark background, which suits buttons, borders, focus rings and graph fills but is under the 4.5:1 normal text needs. A new theme variable, `--link`, colors accent-colored text (links in replies, the saved-note star, link buttons, Study and Check tools links). Kiro sets it to `#a78bfa` (about 7:1); every other theme sets it to its own accent, so they look exactly as before. The owner chose this after a side-by-side sample.

## Prompt fixes from a review of every prompt (spec `fix-prompt-improvements`)

One-sentence additions, chosen by the owner: reply in the user's language with short Markdown (base); prefer the page's own tools (agent); "this" means the selection, and cite only real sections right after the claim (reader); say when the page text was cut at 40,000 characters (reader snapshot, `PAGE_TEXT_LIMIT` in `reader/prompt.js`, kept equal to `MAX_TEXT` by a test because the extractor cannot import it); copy topics exactly as the page writes them (Topics); name a topic and do not repeat the definitions (Study); one focused query first (search tools); another site or a `?` part asks first (scrape and fetch); the suggested prompt in plain words without a tool name. Tests check the wording; whether a model follows it is a manual check with a real model.

## Shorter built-in tool descriptions (spec `fix-tool-descriptions`)

Tool declarations are sent on every model call and on every step of a turn. The web, scrape and fetch, page reader, highlight, and decision descriptions dropped text that the system prompt or the input schema already gives: the full untrusted-content rule (each keeps "untrusted data."), counts and ranges that have a schema field, "http and https only" stated twice, the highlight examples that the reader's system prompt adds in the same turn, and the decision tool's schema limits and return-field list. The dictionary and calculator stayed as they were. Description text is about a quarter shorter; a Reader turn with Tavily sends about 15% less tool text, an Agent turn with Firecrawl about 10% less. The rule for future tools is in docs/contributing.mdx. Whether models behave the same is a manual check with a live service; the highlight tool, which lost the most text, is the one to try first.

## Topics: Annotate and two new relation types (spec `ontology-annotate-types`)

- **Annotate on demand, for the whole graph.** One model call per click carries every topic, its definition, and the relations, and never the page text (owner's option C). Storing a page excerpt for it was rejected. The items are general knowledge: up to 3 per topic, at most 120 characters each, checked by code for shape and size only, and labelled `General knowledge, not from this page.`
- **Shown in Details only.** Not in the glossary and not on the graph, so page-grounded text and model text stay apart.
- **Saved with the graph.** A run leaves the graph unsaved; Save stores the annotations in the record's `annotations` object.
- **Study uses them** as context lines marked `(general knowledge)`. They do not enter the decision-model scoring state.
- **Seven relation types.** `requires` and `contrasts-with` were added; causes and uses stay. The page cues "requires", "relies on", "depends on" moved from `uses` to `requires`; "needs" was left out as too broad. `contrasts-with` has no direction, so no arrowhead, and its edge label is `vs`. The topics prompt gives a one-line meaning for each type.
- **Record version 1, the only version.** No record version was released, so the record with `annotations` is version 1. Graphs saved by earlier development builds are ignored with a warning; Delete all clears them.

## Plain provider error messages (spec `fix-provider-error-messages`)

- **Before.** Every HTTP error read `<Provider> <code> <status text>: <first 300 characters of the body>`. Over HTTP/2 the status text is empty, so a busy Gemini showed `Gemini 503 : {` followed by its raw JSON, in the chat and on the Topics page.
- **Now.** One helper in `shared/web/http.js`, used by chat (`postJson`) and by web, decision, dictionary and math.js calls (`requestJson`): `<Provider> <what happened> (HTTP <code>). <the provider's own reason, or what to do>`. The reason is read from the usual JSON fields, cut at a word to about 200 characters (`ERROR_DETAIL_CHARS`); an HTML page from a proxy is left out. A 401, 403 or 404 also says what to check in Settings, because the provider's text rarely says so. A request that cannot be sent reads `Could not reach <Provider>: <reason>. Check the connection and try again.` The timeout message was already plain and stays.
- **Code reads fields, not text.** The error keeps `status` and the redacted `body`. math.js reads its evaluation error from `body`, and the OpenAI `reasoning_effort` retry looks for that word in `body`, so neither depends on the message wording any more.
- **Retry after 2 seconds.** The one retry on 429 and 503 waited 1 second, which the owner found too aggressive for a model under high demand. It now waits 2 seconds. Still one retry, still only on those two codes.
- **Topics page unchanged.** The owner kept the status line at the top; it now shows the plain message.

## More accurate highlighting (spec `highlight-accuracy`)

- **Hidden text is reported, not claimed.** The snapshot includes text hidden by CSS, so the model can pick a quote from a closed tab or section. Such a match is painted but listed as `hidden`, the page does not scroll to it, and the model is told to say where it is. The reader does not open anything: it never changes the page. `checkVisibility()` is in Chrome 105, and the reader requires 116.
- **Scroll to the content.** Highlighting searches the whole body, the snapshot reads only `article`/`main`. The scroll now prefers a visible match in that container, so a copy in a menu or a sidebar does not take it.
- **One word boundary rule.** Table cells were glued together in the snapshot (`Basic12 dollars` from a minified table), and `<br>` joined two lines in the highlighter. Both now give a space. The snapshot fix also reaches the agent's `builtin_read_page`.
- **Quote cleanup stays exact.** Citation markers, Markdown marks, wrapping quotes, an ellipsis, and a changed final period no longer make a correct quote fail. Each search string is cut from the model's quote, never rewritten, so a paraphrase still marks nothing.

## A saved WebMCP baseline for Check tools, and a 10-item report (spec `webmcp-standard-baseline`)

- **Before.** The reviewer prompt only named two URLs. With web search off, or a page that blocks the fetch, the model judged from memory. The report stopped at 5 suggestions or 5 reasons.
- **Decision: a small, dated copy of basic rules, as a fallback.** This changes the earlier decision that the extension holds no copy of the rules. The copy is one read-only tool, `builtin_webmcp_standard`, declared only inside Check tools (never in chat or the reader, so the 8-tool built-in budget is untouched). It returns about 10 short rules, the date they were saved, the spec commit they were checked against, a revision number, and links to the live sources. The prompt tells the model to call it first and to follow the live pages where they differ.
- **Why it is acceptable.** The rules are kept out of the prompt (a test forbids the hint names there), each rule names its source, and a rule is included only if the spec text confirms it. The tool result is static, so a page cannot change it. The live pages still decide.
- **What is left out.** `untrustedContentHint` and `debugging`: the reviewer is not shown those fields, so a rule about them would give false suggestions. They can be added when the reviewer is given those fields.
- **Honest card.** Calling the tool is not counted as reading the standard. `hostsRead` and the standard line are unchanged. When the tool was used, a separate line says so with the date and revision.
- **Report size.** `MAX_SUGGESTIONS` and `MAX_REASONS` are 10. The short card still shows 2.
- **Keeping it current.** The date, commit and revision are edited together with the rules. A test checks the shape of the data and never compares the date with today's date.

## Study is shown as Deliberation (spec `topics-deliberation-name`)

- **Screen name only.** The Topics page says **Deliberation** for the questions-and-reading box. The code keeps `study` (files, functions, `STUDY_LIMITS`, CSS classes, ids, prompts), like Topics on screen and `ontology` in the code. A full code rename was costed at about 300 lines in 25 files with no change a user would see, so it was not done.
- **The link is written down.** The Topics docs, the reader manual, and the first comment of both `study.js` files name both, so a reader of the code or the docs can follow it. No "/ study" on screen, so users see one name.

## The Kiro theme's haunting (spec `kiro-theme-haunting`)

- **Kiro is the default theme.** Its palette was already close to the look wanted, so it is kept. A theme already saved is kept; only a new install or an unknown value gets Kiro.
- **Spooky where it means something.** In the Kiro theme only: ghosts mark general knowledge (glowing, fading relations the page does not state; 👻 in the details and legend, and nowhere else), the topic web gets a web behind it, the approval bar becomes a summoning circle, tool results get a spectral edge (outside data), and a paused tab is warded. Headings get 🎃 (page titles), 🕯️ (sections), 🦉 (topics); headings in a model's reply get none, because they are its content.
- **The other themes are untouched.** Every rule starts with `[data-theme="kiro"]`, and a test checks it. Glyphs are CSS content with empty alternative text, motion runs only without a reduced-motion preference, and no rule changes a text color, so the contrast checks still hold.
- **The Skeleton Crew line** ends both settings pages in every theme; the Kiro theme adds 💀.
- **Left for later:** the lantern, a light that follows the pointer over the graph. It is the only part that needs code and tuning.

## Reader page switch and the Page context row (spec `reader-page-switch`)

- **A switch between the reader's pages.** Settings, Topics, and Notes, centred at the top of the settings page and of the Topics page. The Topics page used to be reachable only by analyzing a page, so saved graphs could not be opened on their own. Each choice opens or focuses the other page's tab instead of navigating away, so an open graph (and unsaved annotations) or unsaved settings stay. Topics is greyed out, with `Turn on Topics in Settings`, while it is off; it uses `aria-disabled` rather than `disabled` so its tooltip can still be reached.
- **The agent has its own switch.** Its settings page gets `⚙ Settings | 🩺 Tool check`, centred at the top, both on the same page. The code is a separate copy in `agent/page-switch.js`, on the owner's choice for now, rather than one shared module; the styles are shared in `shared/ui/theme.css`.
- **Considered and dropped:** a fourth "Page context" item with the two checkboxes moved to a settings section. The checkboxes stay in the side panel and on the Language model tab, as before.
- **The Page context row.** The two checkboxes share one row, and Refresh became an ↻ icon at the end of the "Page context: …" line. It sits outside the `<summary>`, so a click refreshes without opening or closing the box, and it is hidden while the tab is paused.

## Unsaved Topics analysis can be removed (spec `topics-unsaved-cleanup`)

- **The gap.** The latest analysis is kept as a draft in session memory and opened first by the Topics page, whichever tab or site it came from. Session storage lasts until Chrome fully quits, which on many systems is not when its windows close. Nothing removed it.
- **Discard.** Next to Save while the open graph is the unsaved analysis. It removes only the draft, at once and without a question (analyzing again brings it back), then shows the newest saved graph or nothing.
- **Delete all means all.** It now also removes the draft and leaves the page empty, and it is usable while only a draft is left.
- **Left for later:** clearing the draft when its tab is paused, leaves its site, or is closed. It needs the draft to remember its tab, and noticing a site change in a background tab would need the `tabs` permission.

## Privacy and Terms (spec `privacy-and-terms`)

- **Before.** The facts about what leaves the device were in `DISCLOSURE.md`, `docs/security.mdx` and each settings page's notice. There was no single document to accept, and nothing said who carries the risk.
- **Decision: one combined document, `PRIVACY_AND_TERMS.md`.** The Privacy part says the Maintainer collects nothing and lists, by use case, what leaves the device and what is stored. The Terms part puts the risk on the user, to the maximum extent permitted by law: as is, no warranty, AI output can be wrong, the user answers for every action taken through the Software, independent use (no agency or relationship with the Maintainer), a liability cap of zero where allowed, an indemnity, a statutory-rights clause, no support, and an age limit.
- **Party and law.** The Maintainer is the person named in `LICENSE`. Contact is GitHub issues. Governing law is the law at the Maintainer's place of residence, with no court named, so the owner can add one later.
- **Acceptance.** A link only, at the bottom of both side panels, both settings pages and the Reader's Topics page. Using the Software means agreeing. There is no first-run screen and nothing is stored about acceptance. A screen can be added later without changing the document.
- **The link is not a resource.** Extension pages must load nothing remote. An `<a href>` to the document is navigation, so the page checks in the tests strip exactly that one anchor (`tests/policy-link.mjs`) and still reject every other remote reference.
- **Kept true by tests.** The document must name both extensions, every manifest permission and every host, the Limited Use statement, the clauses above and the contact, and must make no compliance claim. Nothing compares a date with today's date.
- **Chrome Web Store.** The document has a Limited Use statement and a permissions table, and `docs/chrome-web-store.mdx` records the single-purpose wording, the permission and host justifications, the data answers and the points a review may question. Nothing has been submitted.
- **Not legal advice.** The wording was written from the code and the owner's decisions. It should be reviewed by a lawyer before a public release or a store submission.

## More protection in the Privacy and Terms (spec `privacy-terms-protections`)

- **Why.** A review against a checklist of protections for a software maker in India found gaps. The checklist assumes a vendor that gives an indemnity to a paying business client. This Software is free and open source, the Maintainer gives none and holds no user data, so each item was applied in the direction that fits.
- **Intellectual property.** The Maintainer gives no indemnity of any kind, including for IP, and no warranty that anything is original. The code includes open-source components and AI-written code, and the Maintainer may change, remove or stop the Software on any claim, without liability. There is no refund clause, because there are no fees.
- **Damages and the cap.** The waiver also names punitive damages, business opportunity, goodwill and business interruption. The cap stays at zero (the owner's choice), with "to the maximum extent permitted by law" and the statutory-rights clause. A fixed small amount would be easier to defend, and is a one-line change if counsel advises it. No shortened period for claims is added.
- **Indemnity.** It is the user's, in addition to sections 124 and 125 of the Indian Contract Act, 1872, and covers fines, the user's content and the personal data they process. The Maintainer controls the defence and settlement at the user's cost. The user gives notice, cooperates and does not settle without consent.
- **Personal data of others.** The user decides purpose and means, so the user answers, "to the extent applicable", under the Digital Personal Data Protection Act, 2023 and any other law. The Maintainer is not a processor and keeps no logs. The DPDP Rules were notified on 13 November 2025, and most duties start on 13 May 2027. There is no claim of compliance with the DPDP Act or CERT-In directions.
- **New risks covered.** Prompt injection and untrusted content, keys and spend, high-risk use, third-party and open-source components, modified and unofficial copies, trademarks and no affiliation, and the experimental status of WebMCP and Chrome features.
- **Downloads from GitHub Releases.** Acceptance covers downloading, installing, loading an unpacked folder, enabling or using, from any source, and the document applies to every version, old releases included. The release zips now carry `LICENSE`, `PRIVACY_AND_TERMS.md` and `THIRD_PARTY_NOTICES.md` at their root, so the terms and the licence notices of the bundled packages (`markdown-it` and its bundled packages) travel with every download. The extension files in the zips are unchanged. Releases already published are not edited by this change.
- **Acceptance.** Still a link only, with no screen. It is tightened to downloading, installing, enabling or using, and the store listing line says so.
- **Law and courts.** The law of India, with exclusive jurisdiction of the courts at Kolkata, and no arbitration clause. Age is 18 or the age of majority where the user lives, if higher.
- **Not legal advice.** The Indian-law points have not been checked by a lawyer. Please have counsel review the text before a public release or a store submission.

## Further reading groups open one at a time (Topics page, Deliberation)

- **Change.** In the Deliberation box, each topic's links are a group under its "About ..." line that opens and closes. The first group is open at first, and opening one closes the others, so the column stays short. A search that failed or found nothing says so on its heading (`· search failed`, `· no links`).
- **No script of note, no new dependency.** The groups are `<details>` and `<summary>`, which work with the keyboard and with screen readers. The "one at a time" rule is a small `toggle` handler, not `<details name>`, because that needs Chrome 120 and the extensions support Chrome 116.
- **A redraw keeps the reader's choice.** The result is drawn again when the decision model has rated the questions. The redraw reads which group was open (or that all were closed) from what is on the page, so it does not undo what the reader did.
- **Unchanged.** The links, their limits, their attributes, Copy all, the Questions column, and what is sent and searched.

## The version in the footer line

- **Change.** The footer line at the bottom of both side panels, both settings pages and the Topics page now reads `v1.1.0 | Privacy & Terms`: the extension's version, a bar, and the link.
- **Read at run time, not written in the HTML.** `shared/ui/version.js` writes `v<version>` from the extension manifest into an empty span, with `textContent`. So the number is always the one in the manifest, in a store build, a release zip or a folder loaded unpacked, and a release needs no edit to five pages. If the version cannot be read, the span stays empty.
- **The bar is CSS.** It is drawn only while the span has text, and is marked as decoration, so a screen reader does not read it and a page without a version shows just the link.
- **Unchanged.** The link, its address and attributes, and the rule that no script builds the link. The script only fills the version.
