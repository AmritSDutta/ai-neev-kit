# Requirements Document

## Introduction

ai-neev-kit is a public, dependency-light Chrome MV3 repository with three top-level code folders:

- `shared/`: one reusable AI library (LLM providers, decision models, encrypted settings, chat and settings UI, web research integrations, WebMCP exploration).
- `agent/`: a Chrome extension that discovers WebMCP page tools, chats with a selected LLM, and runs tools only after guarded approval when they change the page.
- `reader/`: a Chrome extension that chats about the active page and researches the web. It never changes the page.

`docs/PLAN.md` is the full source of truth. Criterion IDs such as "11.5" refer to docs/PLAN.md section 11, and IDs such as D1–D6, H1–H4, and W1–W6 refer to the matching docs/PLAN.md sections.

Out of scope (docs/PLAN.md section 12): backends, accounts, telemetry, cloud sync, Chrome Web Store submission, browsers other than Chrome, LLM vendors beyond Gemini and OpenAI-compatible endpoints, crawling or browser automation, simultaneous web providers, simultaneous decision providers, and free-text decision models.

## Glossary

- **Vault**: the AES-GCM-256 encryption helper in `shared/data/crypto.js`.
- **Web provider**: one of `tavily`, `firecrawl`, `tinyfish`. Exactly one, or `none`, is active.
- **Decision provider**: one of `jev`, `gemini`, `openai`. Exactly one, or `none`, is active.
- **Built-in tool**: a tool named with the `builtin_` prefix. Always read-only.
- **Page tool**: a WebMCP tool that a page registers through `document.modelContext`.
- **Guarded execution**: the `agent` path that checks origin, annotations, and user approval before a page tool runs.

## Requirements

### Requirement 1: Repository, build, and packaging

**User Story:** As a judge or contributor, I want to clone, build, and test the repo with no setup, so that I can verify it quickly.

#### Acceptance Criteria

1. WHEN a clean clone runs `npm install && npm run build && npm test`, THE repository SHALL complete all three commands successfully. (11.1)
2. THE `package.json` SHALL declare exactly one dev dependency, `esbuild` (`^0.25.0`), and no runtime dependencies. (C3)
3. THE `package.json` SHALL set `"type": "module"`, `"license": "MIT"`, `"private": true`, and the scripts `build`, `package`, `test`, `check`, `start`, and `dev` as specified in docs/PLAN.md section 4. (Section 4)
4. WHEN `npm run build` runs, THE build SHALL bundle each listed entry with esbuild as IIFE, target `chrome116`, no sourcemap, no minify, and write the output to the matching `dist/` folder. (Section 4)
5. WHEN `npm run build` runs, THE build SHALL copy the theme stylesheet into `agent/dist/` and `reader/dist/`. (Section 4)
6. IF a manifest references a file that does not exist in `dist/`, THEN `npm run build` SHALL exit with a non-zero code. (Section 4)
7. WHEN `npm run package` runs, THE packager SHALL create `dist-packages/agent-v<version>.zip` and `dist-packages/reader-v<version>.zip`, each with `manifest.json` at the archive root. (Section 4)
8. WHEN `npm run check` runs, THE checker SHALL verify that both manifests are valid MV3, every referenced file exists, `.kiro/` exists, `LICENSE` exists, no `.env*` file exists, and no `chrome.*` call appears in `shared/` including `shared/webmcp/`. (Section 4, W1)
9. WHEN both apps load unpacked in Chrome 116 or later, THE extensions SHALL produce no console errors. (C1, 11.2)

### Requirement 2: Shared LLM layer

**User Story:** As a user, I want to chat with Gemini or an OpenAI-compatible model and have the model call tools safely, so that the chat is useful.

#### Acceptance Criteria

1. WHEN a prompt is sent with a configured LLM provider, THE layer SHALL return assistant text and a token usage badge with total, input, output, and cached counts. (11.5)
2. THE Gemini adapter SHALL send `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` with the key only in the `x-goog-api-key` header. (5.4, 11.6)
3. THE OpenAI-compatible adapter SHALL send `POST <baseUrl>/chat/completions` with `Authorization: Bearer <key>`. (5.4, 11.6)
4. WHEN the model requests a tool, THE loop SHALL resolve the name through `nameOf` to the original tool object, then call `executeTool(tool, args)`. THE loop SHALL NOT parse frame IDs out of tool names. (11.7, E2E-1)
5. THE layer SHALL declare at most 20 tools and 40,000 characters of tool declarations to any LLM. (C11, 11.8)
6. WHEN a tool result exceeds 32,000 characters, THE layer SHALL truncate it and append `[truncated N chars]`. (11.9)
7. WHEN `executeTool` throws, THE loop SHALL return `{ error }` to the model and continue. (5.4)
8. THE tool loop SHALL run at most 8 steps per user turn. (5.4)
9. THE layer SHALL normalize usage to `{ promptTokens, completionTokens, totalTokens, cachedTokens? }`. (5.4)
10. WHEN `suggestPrompt` runs, THE layer SHALL call Gemini only and return one short query or an empty string. (5.4)
11. THE schema helpers SHALL encode frame-prefixed names as `_<frameId>_<name>` and decode them, and SHALL convert tools to OpenAI and Gemini shapes using a custom `nameOf` when given. (5.3, 9.1)

### Requirement 3: Settings, encryption, and themes

**User Story:** As a user, I want my settings and API keys saved safely and applied immediately, so that I do not have to set them again.

#### Acceptance Criteria

1. THE settings store SHALL apply the shared defaults and app-specific defaults from docs/PLAN.md section 5.1, fill missing keys with defaults, and ignore unknown keys. (5.1, 9.3)
2. WHEN settings are saved, THE store SHALL encrypt every key listed in `SENSITIVE_KEYS` before writing to `chrome.storage.local`. (C6, 20)
3. WHEN settings are loaded, THE store SHALL decrypt every sensitive key. (5.1)
4. THE vault SHALL use AES-GCM-256, a random 12-byte IV per value, and a non-extractable key persisted in IndexedDB. IF IndexedDB is unavailable, THEN the vault SHALL use an in-memory key. (C6, 5.2)
5. THE vault SHALL store values as `<prefix><base64(iv)>:<base64(ciphertext)>`. (5.2)
6. IF decryption fails, THEN the vault SHALL return an empty string and log a warning that does not include the ciphertext. (5.2)
7. Settings SHALL persist across panel close and reopen, and across browser restart. (19)
8. WHEN a base URL is not `https` and not loopback, THE settings save SHALL reject the form and persist nothing. (21)
9. WHEN a theme is picked, THE UI SHALL apply it immediately and persist the choice. (22)
10. WHEN the user runs a connection test, THE UI SHALL report latency for the selected LLM and for each configured integration. (23)

### Requirement 4: Network safety and result limits

**User Story:** As a user, I want every outbound call bounded and every result capped, so that a slow or large response cannot hang the extension or flood the model.

#### Acceptance Criteria

1. THE system SHALL send all external HTTP calls over `https`. It SHALL allow `http` only for the loopback hosts `localhost`, `127.0.0.1`, and `[::1]` in custom LLM base URLs. (C8)
2. WHEN a request is sent, THE system SHALL set a timeout: 30 seconds for LLM, web, and decision calls, 60 seconds for Firecrawl scrape, 8 seconds for WebMCP list, and 20 seconds for WebMCP execute. (C12, 17)
3. WHEN a provider returns HTTP 429 or 503, THE system SHALL retry once after 1,000 ms. THE system SHALL NOT retry for any other status. (5.6, 17)
4. WHEN a provider returns a non-2xx status, THE system SHALL throw `Error("<Provider> <status> <statusText>: <first 300 chars>")`, with the API key replaced by `[redacted]` if the response echoes it. (5.6, 15)
5. WHEN a web result is normalized, THE system SHALL return at most 5 results by default and at most 10 when `maxWebResults` is raised. Each `snippet` or `content` SHALL be capped at 2,000 characters and each tool result at 12,000 characters, with the marker ` …[truncated]`. (5.7, 16)
6. WHEN a URL is passed to scrape or fetch, THE system SHALL accept only `http` or `https` URLs and SHALL reject loopback and private IP literals. (18)

### Requirement 5: Web research tools

**User Story:** As a user, I want to pick one web search provider and have the model use only that provider's tools, so that results come from a single known source.

#### Acceptance Criteria

1. WHEN web search is at its defaults (`webSearchEnabled: false`, `webSearchProvider: "none"`), THE registry SHALL declare zero web tools. (10)
2. WHEN `webSearchEnabled` is true and the provider is `none`, OR the selected provider's key is empty, THE registry SHALL declare zero web tools, even when other providers' keys are stored. (11)
3. WHEN Tavily is selected and its key is present, THE registry SHALL declare exactly `builtin_tavily_search`. (12)
4. WHEN Firecrawl or TinyFish is selected and its key is present, THE registry SHALL declare only that provider's tools, and the other providers' tools SHALL be absent even when their keys are stored. (12, 13)
5. WHEN the user switches providers, THE switch SHALL be atomic within one settings save, and at no point SHALL tools from two providers be declared. (13)
6. WHEN `executeWebTool` receives a tool from a provider that is not active, THE function SHALL throw `Error("<Provider> is not the active web search provider.")`. (13)
7. EVERY built-in tool SHALL have `annotations: { readOnlyHint: true, consequentialHint: false }` and SHALL run without approval. (C7, 5.5)
8. THE registry SHALL allow at most 10 built-in calls and 60,000 returned characters per user turn. WHEN the limit is exceeded, THE registry SHALL throw `"Built-in web tool budget exceeded for this turn."`. THE app SHALL reset the budget at the start of each user prompt. (5.5)
9. THE Tavily, Firecrawl (search and scrape), and TinyFish (search and fetch) modules SHALL send the method, URL, headers, and body in docs/PLAN.md section 5.6. Keys SHALL travel only in the documented header. (14)
10. IF the live Firecrawl API differs from docs/PLAN.md, THEN the implementation SHALL follow the live API and record the change in `docs/DECISIONS.md` and `README.md`. (5.6)
11. WHEN TinyFish fetch returns per-URL failures in `errors[]`, THE module SHALL include them in the result as `errors: [{url, error}]` and SHALL NOT throw. (5.6)

### Requirement 6: Decision models

**User Story:** As a user, I want an optional decision model that returns typed answers (yes or no, a choice, or a score), so that the app can make structured decisions without free text.

#### Acceptance Criteria

1. WHEN `decisionProvider` is `none`, THE system SHALL make no decision calls and SHALL NOT declare `builtin_decide`. (D1)
2. WHEN keys are stored for Jev, Gemini, and OpenAI but `decisionProvider` is `none`, THE system SHALL make no decision calls. (D2)
3. WHEN Jev is selected, THE adapter SHALL send `POST https://jev-ai.org/api/v1/systemone/` (superseded: `https://api.typesafe.ai/v1/systemone`, see `docs/DECISIONS.md`) (trailing slash required) with the body mapping in docs/PLAN.md section 5.9. THE adapter SHALL map `yes_no` to `noul`, `choice` to `choice`, and `score` to `score`, and SHALL NOT round a score before thresholding. (D3, 10)
4. WHEN Gemini is selected, THE adapter SHALL set `generationConfig.responseMimeType = "application/json"` and a `responseSchema` for `{ value, confidence, probabilities? }`. (D3)
5. WHEN OpenAI-compatible is selected, THE adapter SHALL send `response_format: { type: "json_schema", json_schema: { name: "decision", strict: true, schema } }`. IF the endpoint returns HTTP 400, THEN THE adapter SHALL retry once with `{ type: "json_object" }` and a JSON-only instruction, and SHALL record the fallback in `docs/DECISIONS.md`. (D3)
6. ALL three adapters SHALL return the same normalized shape for `yes_no`, `choice`, and `score`. (D3, E2E-3)
7. ONLY the selected provider SHALL be called. WHEN the selection changes, THE previous provider SHALL NOT be called again. (D4)
8. `builtin_decide` SHALL be declared only when `decisionReady(settings)` is true AND `decisionAsTool` is true. (D5)
9. WHEN `builtin_decide` receives a `state` longer than 20,000 characters, THE system SHALL reject the call before sending any request. (D5)
10. `executeDecisionTool` SHALL reject unknown names, re-check `decisionReady` at execution time, and allow at most 10 decision calls per turn. (5.9)
11. THE decision layer SHALL never produce free text. Its errors SHALL be prefixed with the provider name, SHALL redact the key, and SHALL use the 30-second timeout and the 429/503 retry rule. (D6)

### Requirement 7: WebMCP exploration (shared)

**User Story:** As a developer, I want page tool discovery and guarded execution in one shared module, so that both apps and their tests use the same logic.

#### Acceptance Criteria

1. `shared/webmcp/` SHALL import in Node with a fake `window` and `document`, and SHALL contain no `chrome.*` reference. (W1, C13)
2. WHEN `listTools` runs against a fake `modelContext`, THE runtime SHALL return name, description, inputSchema, annotations, and frameId for each tool. (W2, 5.10)
3. THE runtime SHALL copy an annotation only when the page value is exactly `true`. A missing or truthy non-boolean value SHALL be `false`. `readOnly` SHALL mean `readOnlyHint === true && consequentialHint !== true`. (W2, 5.10)
4. WHEN `executeTool` runs, THE runtime SHALL re-read the real tool from `getTools()`, re-check annotations, and throw when `expectReadOnly` is true and the real tool is not read-only. (W3)
5. WHEN a tool's `window` is not the current `window`, THE runtime SHALL get its frameId from `resolveFrameId`. The default SHALL return `0`. THE runtime SHALL NOT trust the tool's self-reported origin. (5.10)
6. WHEN `window.modelContext` is missing, THE runtime SHALL return a clear error. Missing `ontoolchange` or `addEventListener` SHALL be ignored. (5.10)
7. WHEN the page emits a tool change, THE runtime SHALL emit a `TOOLS_CHANGED` envelope, and THE content client SHALL forward it through `sendToBackground`. (W5, 5.10)
8. THE content client SHALL accept messages only when `event.source === window`, SHALL enforce 8-second list and 20-second execute timeouts, and SHALL clear pending requests on `destroy`. (W4)

### Requirement 8: Agent extension

**User Story:** As a user, I want to see page tools, let the model use the ones that only read, and approve each change before a page is modified.

#### Acceptance Criteria

1. WHEN the agent sidebar opens on the demo page, THE tool list SHALL show the six playground tools, each with origin and a read-only badge where applicable. (24)
2. WHEN the model requests a read-only tool that `injected.js` verifies as read-only, THE agent SHALL run it without approval. (25)
3. WHEN the model requests a mutating tool, THE agent SHALL show `Tool`, `From`, and the full arguments, with the choices Allow once, Always allow from this origin, and Deny. (26, 6.2)
4. WHEN the user chooses Deny, THE page SHALL remain unchanged. WHEN the user chooses Allow once, THE tool SHALL run. (26)
5. "Always allow from this origin" SHALL apply to the current tab only and SHALL expire when the user switches tabs. (27)
6. IF no approval is given within 60 seconds, THEN THE agent SHALL deny the call. (6.2)
7. Cross-origin tools SHALL be hidden or refused unless `includeCrossOriginTools` is on. (28)
8. AFTER approval, THE agent SHALL re-verify the target frame origin and SHALL abort when the origin has changed. (6.2)
9. WHEN the user switches tabs, THE agent SHALL clear the previous tab's tool list, history, and allowed origins. (29)
10. THE agent SHALL send only `capTools()` output to the LLM. Its tool list SHALL be `capTools([...pageTools, ...getWebTools(settings), ...getDecisionTools(settings)])`. (6.2)
11. THE agent SHALL route `builtin_*` web names to `executeWebTool`, `builtin_decide` to `executeDecisionTool`, and all other names to the page bridge. (6.2, E2E-5)
12. WHEN enabled web tools are called from chat, THE agent SHALL show their results as tool cards. Decision results SHALL also appear as tool cards and SHALL NOT execute page tools. (30, 6.2)
13. Manual Execute SHALL call `executeTool` directly. Every model-requested call SHALL go through `guardedExecute`. (6.2)
14. ON install, `background.js` SHALL update the badge and inject bridge scripts into existing tabs. (6.2)

### Requirement 9: Reader extension

**User Story:** As a reader, I want to ask questions about the article I am reading and get answers that cite the page and the web, with no risk of the page changing.

#### Acceptance Criteria

1. WHEN the user clicks the toolbar action and opens the side panel, THE reader SHALL extract the title, word count, and text. No content script SHALL run. (31)
2. `extractPage` SHALL remove `script`, `style`, `nav`, `footer`, `aside`, `noscript`, and `svg` elements, prefer `article`, `main`, or `[role=main]` before `body`, collapse whitespace, and cap `text` at 40,000 characters. (7.2, 9.7)
3. WHEN the selection toggle changes, THE next snapshot SHALL reflect it. (33)
4. WHEN `activeTab` has not been granted, THE reader SHALL show "Click the extension icon to grant page access." (7.1)
5. THE reader's answers SHALL cite page sections as `[p1]` and web results as URLs, and SHALL state clearly when the answer is not on the page or in the results. (32)
6. WHEN the user saves a note, THE reader SHALL store `{ title, url, answer, createdAt }` under `readerNotes` in `chrome.storage.local` and list the 10 most recent notes. (7.2, 33)
7. WHEN `decisionReady` is true and `decisionRouting` is on, THE reader SHALL call `decide()` with `type: "choice"` over `["page", "web", "both"]` before the LLM call, show the result as a source chip, and add it as a routing hint. WHEN the decision provider is inactive, THE reader SHALL skip this step silently. (7.2)
8. THE reader SHALL declare only the active web provider's tools and the optional `builtin_decide`. It SHALL NEVER declare page tools. (35)
9. THE reader SHALL NOT mutate the page and SHALL NOT show an approval UI. (34)

### Requirement 10: Security and safe rendering

**User Story:** As a user, I want page content and API keys to be unable to run code or leak, so that browsing a hostile page cannot compromise the extension.

#### Acceptance Criteria

1. THE code SHALL NOT use `innerHTML` with any external data. Every page, bridge, or web value SHALL be rendered with `textContent`. (C5, 36)
2. EXTENSION HTML SHALL contain no inline `<script>` and no inline `style=`, and SHALL load no remote resource. (C4, 37)
3. WHEN a page tool description contains `<img src=x onerror=...>` or `<b>`, THE UI SHALL render it as visible plain text, SHALL NOT run an alert, and SHALL NOT create an image element. (38)
4. API keys SHALL NOT appear in the activity log, in any error message, or in any committed file. (C10, 39)
5. Model-initiated page mutations SHALL require explicit user approval. Built-in web and decision tools SHALL be read-only and MAY run without approval. (C7)

### Requirement 11: Playground

**User Story:** As a judge, I want a local demo page that exercises both extensions, so that I can test them without a live website.

#### Acceptance Criteria

1. `server.js` SHALL use no dependencies, SHALL bind `127.0.0.1` on port `8000` by default, SHALL honor `PORT` and `HOST`, and SHALL serve only `public/`. (8)
2. `public/index.html` SHALL explain both extensions, give install steps, and link to both demos. (8)
3. `public/agent-demo.html` SHALL register `get_page_info`, `list_notes`, and `search_catalog` as read-only, and `append_note`, `set_theme`, and `increment_counter` as mutating, using `public/js/webmcp-polyfill.js`. (8, 24)
4. `public/reader-demo.html` SHALL show an article with headings, selectable text, and an "About" section. (8)
5. THE playground SHALL have no build step. (8)

### Requirement 12: Tests

**User Story:** As a maintainer, I want one command that proves the whole skeleton works without network, browser, or keys.

#### Acceptance Criteria

1. THE test suite SHALL use `node --test` only, SHALL mock `fetch`, and SHALL use no live keys. (9)
2. THE repository SHALL contain the test files listed in docs/PLAN.md section 3 and covering the scopes in docs/PLAN.md section 9 items 1–12. (9)
3. `tests/hermetic-e2e.test.mjs` SHALL finish in under 5 seconds and SHALL use no network, browser, live key, wall-clock wait, DOM, or snapshot. (9.1, H1)
4. THE hermetic test SHALL replace `globalThis.fetch` with a route table and SHALL fail the suite on any unmatched URL. (H3)
5. THE hermetic test SHALL cover E2E-1 through E2E-7 in one run. (H2)
6. THE hermetic test SHALL assert both manifests, their `dist/` references, and that both apps import from `shared/`. (H4, E2E-6)
7. THE suite SHALL fail if the two apps diverge from their declared permission profiles. (9.1)

### Requirement 13: Kiro artifacts, documentation, and submission

**User Story:** As a hackathon judge, I want the Kiro workflow and the submission documents to be complete and committed.

#### Acceptance Criteria

1. THE repository SHALL track `.kiro/steering/project.md`, one spec under `.kiro/specs/ai-neev-kit/`, and two hooks under `.kiro/hooks/`. `.kiro/` SHALL NOT be gitignored. (10, C9)
2. `.kiro/hooks/build.json` SHALL run `npm run build` on `PostFileSave` for files matching `shared/.*\.(js|css)$`. (10)
3. `.kiro/hooks/test.json` SHALL run `npm test` on `Stop`. (10)
4. `KIRO_USAGE.md`, `DISCLOSURE.md`, and `SUBMISSION.md` SHALL be complete. (10, 43)
5. `README.md` SHALL let a stranger install, run, and test both apps in under 10 minutes. (41)
6. THE repository SHALL be public, MIT-licensed, and contain the `agent/` and `reader/` folders and `.kiro/`. (40)
7. THE demo video SHALL run under 3 minutes and show both apps and the integration toggles. (42, manual check)

### Requirement 14: Review follow-ups

**User Story:** As a user, I want page tools to work in current Chrome, requests to stop on time, and no model-chosen URL to carry my data out without my say, so that I can trust the extensions with real pages.

The finding IDs (B4, B1, B2, B3, S1, S2, S4, C1) are defined in `docs/DECISIONS.md` under "Review follow-ups".

#### Acceptance Criteria

1. WHEN a page tool runs and the tool has no `execute` function, THE page runtime SHALL call `modelContext.executeTool` with the `Tool` object from the same `getTools()` read, never with a name string. (B4, 5.10, W3)
2. THE page runtime SHALL read frame identity from `source` and fall back to `window`, and SHALL accept `null` for `inputSchema`, `outputSchema`, and `annotations`. (B4, 5.10)
3. EVERY network request under `shared/` SHALL time out including the response body read, and a server that stalls after sending headers SHALL fail with the timeout error. (B1, C12, 17)
4. THE URL guard SHALL strip trailing dots from a hostname before its checks, so that `http://localhost./` is rejected. (S4, 18)
5. THE approval bar SHALL support `cancelAll()`, and the agent SHALL call it when the active tab changes. (S2)
6. WHEN the active tab changes, THE running turn SHALL be aborted, no further model call or tool call SHALL start for it, and its completion SHALL NOT change the new tab's Send button, thinking line, or history. (B2)
7. THE agent SHALL reserve 5 tools and 8,000 characters for built-in tools, SHALL give page tools at most 15 tools and 32,000 characters, SHALL keep the overall limit at 20 tools and 40,000 characters, and SHALL show a notice when page tools were trimmed. (B3, 6.2, C11, 8)
8. WHEN the model calls `builtin_firecrawl_scrape` or `builtin_tinyfish_fetch`, THE app SHALL ask for approval unless every URL host equals the active tab's host or a host the user typed in the current message. Hosts from search results SHALL NOT count as allowed. This applies in `agent` and in `reader`. (S1, C7, 18)
9. THE approval for a model-chosen fetch SHALL offer only Allow once and Deny, SHALL treat no answer within 60 seconds as Deny, SHALL show the full URLs, and a denied call SHALL send no request and SHALL NOT count against the web budget. (S1)
10. THE reader SHALL show the approval bar only for model-chosen fetch and scrape, and SHALL still declare no page tools, have no content scripts, no `webNavigation`, no `<all_urls>`, and no way to change a page. (S1, 7.1, 34, W6)
11. THE agent and reader settings notices, `DISCLOSURE.md`, and the README safety section SHALL say that page text, questions, and tool results are sent to the model provider the user selects. (C1)
12. THE plan, steering file, spec, `docs/DECISIONS.md`, and the affected docs pages SHALL match the behavior in criteria 1 to 11. (docs sync)
13. THE decisions not to implement B5 and S3, and to defer C2, SHALL be recorded in `docs/DECISIONS.md` with their reasons. (B5, S3, C2)
