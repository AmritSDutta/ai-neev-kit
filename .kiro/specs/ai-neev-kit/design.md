# Design Document

## Overview

The repo ships one library and two Chrome MV3 extensions. Both extensions import the same `shared/` source by relative path. esbuild bundles each app's entry points into a `dist/` folder (gitignored, made by `npm run build`), and Chrome loads each app from there. The extensions differ in permissions, capabilities, and layout:

| | agent | reader |
| --- | --- | --- |
| Content scripts | Yes (`content.js` isolated, `injected.js` MAIN world) | None |
| Host access | Nine fixed API `host_permissions` for network access; content scripts on `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`, `http://[::1]/*` | Only the LLM, web, and decision API hosts (nine fixed `host_permissions`). Content scripts match `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`, and `http://[::1]/*` |
| Permissions | `sidePanel`, `scripting`, `storage` | `sidePanel`, `scripting`, `storage`, `activeTab` |
| Page tools | Discovers and runs them through guarded execution | Never declares them |
| Layout | Tool accordion, manual execute, chat, approval bar | Page context accordion, chat first, source chips, notes |

Design goals: the model never touches the page without approval, API keys are encrypted at rest, every network call is bounded, and each provider choice is exclusive.

## Architecture

```mermaid
flowchart LR
  subgraph Page
    MC[document.modelContext tools]
    INJ[injected.js MAIN world<br/>createPageRuntime]
    CS[content.js isolated<br/>createContentClient]
  end
  subgraph agent extension
    BG[background.js]
    SB[sidebar.js]
  end
  subgraph reader extension
    RBG[background.js]
    RSB[sidebar.js]
    EX[extractPage]
  end
  subgraph shared
    LLM[llm: providers, schema, prompt]
    WEB[web: registry, tavily, firecrawl, tinyfish]
    DEC[decision: index, jev, gemini, openai, tool]
    WMCP[webmcp: protocol, tool-model, page-runtime, content-client]
    DATA[data: crypto, settings]
    UI[ui: chat, settings, theme]
  end
  MC --> INJ
  INJ <-->|window.postMessage| CS
  CS <-->|chrome.runtime| BG
  BG --> SB
  SB --> LLM
  SB --> WEB
  SB --> DEC
  SB --> WMCP
  RSB --> EX
  EX -->|chrome.scripting.executeScript| Page
  RSB --> LLM
  RSB --> WEB
  RSB --> DEC
  LLM --> DATA
  WEB --> DATA
  DEC --> DATA
  SB --> UI
  RSB --> UI
```

Rule that holds across the design: `shared/webmcp/` never imports `chrome.*`. The apps supply the transport. Only `agent/content.js` and `agent/background.js` touch `chrome.runtime`, and only `reader` calls `chrome.scripting` and `chrome.storage` for notes.

## Components and Interfaces

### shared/data

- `crypto.js`: `createVault({ dbName, storeName, keyId, prefix })` returns `{ encryptString, decryptString, isEncrypted, getMasterKey }`. The key is generated with `extractable: false` and stored in IndexedDB. If IndexedDB is absent, a module-level in-memory key is used. Values are stored as `<prefix><base64(iv)>:<base64(ciphertext)>`. Decryption failure returns `""` and logs a warning that omits the ciphertext.
- `settings.js`: exports `PROVIDERS`, `GEMINI_MODELS`, `THEMES`, `SENSITIVE_KEYS`, and `createSettingsStore({ encryption })`. The store returns `{ loadSettings, saveSettings, providerReady, onChanged }` and reads and writes `chrome.storage.local`. `providerReady` checks only the LLM provider, so web and decision settings never affect it.

### shared/llm

- `providers.js`: `sendChat({ settings, message, history, tools, executeTool, log, systemInstruction, nameOf })` returns `{ text, usage }`. It runs the tool loop: resolve the name through `nameOf`, call `executeTool(tool, args)`, and send the result back. Errors become `{ error }`. A 32,000-character cap applies to each result. Every base URL passes `assertSecureBaseUrl`.
- `schema.js`: `capTools`, `toOpenAITools`, `toGeminiDeclarations`, `encodeToolName`, `decodeToolName`, and `generateTemplateFromSchema`. `capTools` enforces 20 tools, 2,000 characters per description, 8,000 per schema, and 40,000 total.
- `prompt.js`: `baseSystemInstruction()`. Each app appends its role and rules.

### shared/web

- `registry.js`: `WEB_INTEGRATIONS`, `activeWebIntegration`, `getWebTools`, `isWebTool`, `executeWebTool`, `resetWebToolBudget`. The active provider is the one named by `webSearchProvider`, and only when `webSearchEnabled === true`, the provider is not `none`, and its key is non-empty. The registry never looks at the other providers' keys when declaring tools.
- `tavily.js`, `firecrawl.js`, `tinyfish.js`: each exports `module = { id, label, isConfigured, listTools, execute, testConnection }`. Each module uses the endpoints in docs/PLAN.md section 5.6.
- `result.js`: `normalizeResults(results, { provider, maxResults, maxChars })`. Returns plain objects only.
- `url-guard.js`: accepts `http` and `https` only and rejects loopback and private IP literals for scrape and fetch.

Budget: a per-turn counter tracks 10 calls and 60,000 characters. `resetWebToolBudget()` runs at the start of each user prompt.

### shared/decision

- `index.js`: `DECISION_PROVIDERS`, `decisionReady`, `decide`, `getDecisionTools`, `isDecisionTool`, `executeDecisionTool`. Exactly one provider is called, and only the selected one.
- `jev.js`, `gemini.js`, `openai.js`: adapters. Each returns the same normalized result:

```text
{ provider, model, latencyMs, type: "yes_no" | "choice" | "score",
  value: boolean | string | number, confidence?, probabilities?, legend? }
```

- `tool.js`: `builtin_decide` with input `{ state (≤ 20,000 chars), question }`, read-only, declared only when `decisionReady && decisionAsTool`.

Jev mapping: `yes_no` becomes `{ type: "noul" }`, where `value = noul >= 0.5`. `choice` becomes `{ type: "choice", criteria: { value: description } }`. `score` becomes `{ type: "score", criteria: tiers }`, and the decimal score is never rounded before thresholding.

### shared/webmcp

- `protocol.js`: `CHANNEL`, `createEnvelope`, `isEnvelope`, `sanitizeTool`. Defines the message shapes and direction markers.
- `tool-model.js`: `normalizeTool`, `isReadOnly`, `verifyReadOnly`. Annotations are copied only when exactly `true`.
- `page-runtime.js`: `createPageRuntime({ window, document, channel, resolveFrameId })` returns `{ install, listTools, executeTool, onToolChange }`. Resolves `document.modelContext || navigator.modelContext || window.modelContext`.
- `content-client.js`: `createContentClient({ window, channel, timeoutMs, executeTimeoutMs, sendToBackground })` returns `{ listTools, executeTool, destroy }`. It uses request IDs and a pending map.

### shared/ui

- `theme.js`: `THEMES`, `applyTheme(root, id)` (sets `data-theme` on `<html>` and `<body>`), and `mountThemePicker`.
- `chat.js`: `mountChat({ container, emptyState, onSend, onClear, onTrace, getAssistantMeta })`. Returns the chat API from docs/PLAN.md section 5.8. Built with `createElement` and `textContent` only.
- `settings.js`: `mountSettings({ container, store, config })`. Renders the LLM section, the Web search section (one master checkbox, one provider select, one credential block per provider of which only the selected one is shown, a Test button for the selected provider), and the Decision model section (one provider select, a model field per provider, the Jev key, a Test button, and `decisionAsTool`). The three sections are tabs, so one shows at a time, with Save and the connection test below them. Save validates base URLs before persisting.

### agent

- `injected.js`: `createPageRuntime({ window, document }).install()`. Runs in the MAIN world.
- `content.js`: `createContentClient(...)` with a `chrome.runtime` and `chrome.tabs` transport. Forwards `TOOLS_CHANGED`.
- `background.js`: badge updates and bridge injection into existing tabs on install. Built to `dist/background.js`.
- `sidebar.js`: LLM settings, theme, tool accordion, manual execute, chat, approval bar. Keeps history and allowed origins per tab.

Guarded execution, the core safety path:

```mermaid
sequenceDiagram
  participant M as LLM
  participant S as sidebar.js guardedExecute
  participant U as User
  participant C as content.js
  participant I as injected.js
  M->>S: tool call (original tool object)
  S->>C: refresh frame origins
  alt cross-origin and toggle off
    S-->>M: { error: refused }
  else read-only per injected.js verification
    S->>C: executeTool(expectReadOnly=true)
    C->>I: run
    I-->>S: result
  else mutating
    S->>U: prompt Tool, From, full args
    U-->>S: Allow once / Always (this tab) / Deny / 60 s timeout = deny
    S->>C: re-verify frame origin
    C->>I: executeTool
    I-->>S: result or abort on origin drift
  end
  S-->>M: result or { error }
```

### reader

- `extractPage` is a pure function over a DOM-like input. It returns `{ title, url, description, headings, text, selection, wordCount }`. The function is injected with `chrome.scripting.executeScript`, and the tests call it directly over a fake DOM.
- `sidebar.js`: the page-context accordion, the chat, source chips, the notes list, and the optional routing step.
- `background.js`: opens the side panel on action click and manages the `activeTab` grant.

### public

- `server.js`: a static file server for `public/` on `127.0.0.1:8000` by default. Honors `PORT` and `HOST`.
- `js/webmcp-polyfill.js`: defines `document.modelContext` with the six sample tools for the agent demo.

## Data Models

Settings (abbreviated; full defaults in docs/PLAN.md section 5.1): `llmProvider`, `geminiApiKey`, `geminiModel`, `openaiApiKey`, `openaiBaseUrl`, `openaiModel`, `customApiKey`, `customBaseUrl`, `customModel`, `theme`, `webSearchEnabled`, `webSearchProvider`, `tavilyApiKey`, `firecrawlApiKey`, `tinyfishApiKey`, `decisionProvider`, `jevApiKey`, `jevDecisionModel`, `decisionGeminiModel`, `decisionOpenaiModel`, `decisionAsTool`, `maxWebResults`.

Page tool after normalization: `{ name, description, inputSchema, annotations: { readOnlyHint, consequentialHint }, frameId }`. Sent to the LLM as `_<frameId>_<name>`.

Built-in tool output shapes are defined in docs/PLAN.md section 5.5, for example `{ provider: "tavily", query, results: [{ title, url, snippet, score }] }`.

Reader note: `{ title, url, answer, createdAt }` under the `readerNotes` key.

## Key Flows

1. Agent chat turn: the user sends a message. `sendChat` builds `tools = capTools([...pageTools, ...getWebTools, ...getDecisionTools])`. Each model call goes through the loop. Built-in calls route to `executeWebTool` or `executeDecisionTool`. Page calls route to `guardedExecute`.
2. Web call: `executeWebTool` looks up the owning provider. If that provider is not active, it throws. Otherwise it checks the budget, validates arguments, calls the module with a 30 s timeout, normalizes the result, and returns it.
3. Decision call: `decide` picks the single active adapter, builds the request, and parses the answer. The layer always returns a typed result.
4. Reader turn: `extractPage` snapshot, then an optional routing `decide()`, then `sendChat` with `[...getWebTools, ...getDecisionTools]` only, then a render with citations and source chips.

## Error Handling

| Condition | Behavior |
| --- | --- |
| Non-2xx from a provider | Throw `<Provider> <status> <statusText>: <first 300 chars>`, key redacted |
| 429 or 503 | Retry once after 1,000 ms, then throw |
| Timeout | Abort at 30 s (60 s for Firecrawl scrape); surface as a provider error |
| Non-active web or decision tool name | Throw the provider-specific message |
| Web or decision budget exceeded | Throw the budget message |
| Tool error inside the LLM loop | Return `{ error }` to the model and continue |
| Approval timeout | Deny after 60 s |
| Origin drift after approval | Abort and report |
| Decryption failure | Return `""` and log a warning without the ciphertext |
| Invalid base URL on save | Reject the form; persist nothing |
| Jev `state` over 100,000 chars | Reject before the request |

## Security

- Renders only with `textContent`. `scripts/check.mjs` checks only the items listed in docs/PLAN.md section 4, so the `innerHTML` rule is enforced by code review and by the UI tests, not by the checker.
- Extension pages use the manifest CSP: `script-src 'self'`, `style-src 'self'`, no remote resources.
- Keys are encrypted with AES-GCM-256 under a non-extractable key before storage and sent only in the documented header.
- The model cannot mutate the page without a user choice. Annotations from the page are never trusted; `executeTool` re-reads them.
- `reader` has no content scripts and no `<all_urls>`, so it cannot read or mutate pages it was not asked to read.

## Build and Packaging

- `scripts/build.mjs` bundles five agent entries and three reader entries with esbuild (IIFE, `chrome116`, no sourcemap, no minify). It copies `theme.css` into both `dist/` folders and checks every manifest reference.
- `scripts/package.mjs` zips each app folder with `manifest.json` at the root.
- `scripts/check.mjs` runs the static checks listed in Requirement 1.8.

## Review follow-ups (Requirement 14)

Finding IDs are defined in `docs/DECISIONS.md`. This section describes the new and changed parts.

### Egress guard for fetch and scrape (S1)

```mermaid
flowchart TD
  A["Model calls fetch or scrape"]
  B["Extract URLs from args"]
  C{"Every host allowed?"}
  D["Run the web tool"]
  E["Show approval bar: tool, URLs, reason"]
  F{"Allow once?"}
  G["Error to model: not allowed, no request sent"]
  A --> B
  B --> C
  C -->|"yes: active tab host or typed by user"| D
  C -->|no| E
  E --> F
  F -->|yes| D
  F -->|"deny or 60 s"| G
```

- `shared/web/egress-guard.js`: `urlsFor(toolName, args)` covers `builtin_firecrawl_scrape` (`url`) and `builtin_tinyfish_fetch` (`urls`). `hostsInText(message)` finds `http(s)` URLs and bare domains in the user's current message. `createEgressGuard({ allowedHosts, requestApproval })` returns a `run` that asks when any host is outside the allowed set, using `askWithTimeout`. A denial throws `The user did not allow fetching <host>.` before any request and before the web budget counts.
- The allowed set is the active tab's host plus the message hosts. The agent takes the tab host from the top frame's origin. The reader takes it from the snapshot URL. Hosts from search results are never added, because an injection usually arrives through a result.
- Search tools are not gated.
- Both apps pass their approval bar's `request` to the guard. The bar's `egress` kind shows Tool, the full URLs, a one-line reason, and only Allow once and Deny.

### Shared approval bar (S2)

`shared/ui/approval.js` and `shared/ui/approval.css` replace `agent/approval.js` and its styles. The bar takes a `kind` (`page-tool` or `egress`) and exposes `request` and `cancelAll()`. `shared/approval/ask.js` holds `askWithTimeout` and the 60 s constant, extracted from `agent/guard.js`. The build adds `approval.css` to `dist/theme.css`.

### Built-in reserve (B3)

`capTools(tools, { nameOf, maxTools, maxTotalChars })` takes optional limits that default to the global ones. `buildToolsWithReport` caps page tools to 15 tools and 32,000 characters, caps built-ins to 5 tools and 8,000 characters, and concatenates the two capped lists, page tools first, without capping again so `originalTool` still resolves. It also returns `droppedPageTools` for the chip.

### Abortable turns (B2)

`sendChat` takes an optional `signal`, checks it before each model call and each tool, and passes it to `fetch`. `shared/ui/turn.js` is a turn gate with `begin`, `cancel`, `isCurrent`, and `finish`. `finish` resets Send, the thinking line, and `busy` only when the turn is still current. Both sidebars call `cancel()` from `setTab`.

### Page tool execution (B4)

`createPageRuntime.executeTool` re-reads the tool as before, then runs `entry.raw.execute(args)` when present, otherwise `mc.executeTool(entry.raw, args)`. `frameIdOf` reads `source ?? window`. The playground polyfill gains `executeTool(tool, input)` and `?mode=chrome`.

### Timeouts and URL guard (B1, S4)

`attempt` in `shared/web/http.js` returns `{ response, text }` after reading the body inside the timer. `fetchOnce` and `postJson` in `shared/llm/providers.js` do the same, as does every other `fetch(` under `shared/`. `url-guard.js` strips trailing dots and exports `normalizeHost`.

## Testing Strategy

- Unit tests per module, using `node:test` and mocked `fetch`. Coverage follows docs/PLAN.md section 9.
- `tests/hermetic-e2e.test.mjs` runs the whole skeleton in one process: the chat loop, web tools, the three decision adapters, the reader prompt flow, agent routing, manifest contract, and WebMCP runtime. Any unmatched `fetch` URL fails the suite.
- The `webmcp` tests run against fake `window` and `document` objects. Reader extraction runs against a fake DOM.
- The hermetic test imports from source, not `dist/`, except for the manifest contract check, which only reads `dist/` for file existence.

## Open Decisions (record in docs/DECISIONS.md during implementation)

- Gemini model IDs: `GEMINI_MODELS` needs at least four current IDs. Choose them from the live Gemini model list at implementation time and record the date.
- Theme list: docs/PLAN.md names `aurora` and asks for six themes. Choose the other five names and record them.
- Firecrawl live API: follow the live API if it differs from docs/PLAN.md, and record the change in `docs/DECISIONS.md` and `README.md`.
- OpenAI-compatible `json_schema` fallback: record each use of the `json_object` retry.
- Playground tool count: docs/PLAN.md lists six tools. Keep six.
