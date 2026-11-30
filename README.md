# ai-neev-kit

One shared AI library and two Chrome MV3 extensions (`agent` and `reader`). See `PLAN.md` for the full build requirements and `docs/` for the documentation site.

## Status

| Milestone | State |
| --- | --- |
| 0. Repository skeleton and build tooling | Done |
| 1. Encrypted vault and settings store | Done: `shared/data/crypto.js`, `shared/data/settings.js` |
| 2. Shared LLM layer | Done: `shared/llm/schema.js`, `prompt.js`, `providers.js` |
| 3. Web research integrations | Done: `shared/web/` (Tavily, Firecrawl, TinyFish, registry) |
| 4. Decision models | Done: `shared/decision/` (Jev, Gemini, OpenAI, `builtin_decide`) |
| 5. WebMCP shared runtime | Done: `shared/webmcp/` |
| 6. Shared UI | Done: `shared/ui/` (theme, chat, settings, stylesheets) |
| 7. Agent extension | Source done: `agent/`. `agent/dist/` still has to be built and committed (see below). |
| 8. Reader extension | Source done: `reader/`. `reader/dist/` still has to be built and committed. |
| 9. Playground | Done: `server.js` and `public/` |
| 10. Hermetic end-to-end test | Done: `tests/hermetic-e2e.test.mjs` |
| 11 | Not started |

## Milestone 1 notes

- API keys are encrypted with AES-GCM-256 (non-extractable key in IndexedDB) before they reach `chrome.storage.local`.
- Default Gemini model: `gemini-3.8-flash`. Default OpenAI and OpenAI-compatible model: `gpt-6-luna`. Model lists and other open choices are in `DECISIONS.md`.

## Milestone 2 notes

- `sendChat` supports Gemini and OpenAI-compatible endpoints, with a tool loop of at most 8 steps, 32,000-character tool results, a 30 s timeout and one retry on 429 or 503.
- At most 20 tools and 40,000 characters of declarations are sent to a model.

## Milestone 3 notes

- One web provider is active at a time (`webSearchProvider`). Only its `builtin_*` tools are declared, and calls to any other provider's tool are rejected.
- Per turn: at most 10 built-in calls and 60,000 returned characters. Call `resetWebToolBudget()` at the start of each user prompt.
- Firecrawl and TinyFish request formats follow `PLAN.md`. I could not open the live API docs from the sandbox, so they are unverified. No live API drift has been found yet. See `DECISIONS.md`.

## Milestone 4 notes

- One decision provider is active at a time (`decisionProvider`). Results are typed (`yes_no`, `choice`, `score`) and never contain free text.
- `builtin_decide` is declared only when a decision provider is ready and `decisionAsTool` is on. The app should call `resetDecisionToolBudget()` at the start of each prompt.
- Gemini and OpenAI score answers are tier positions from 1 to N. See `DECISIONS.md`.

## Milestone 5 notes

- `shared/webmcp/` finds page tools on `document.modelContext`, normalizes them, and runs them through a page runtime and a content client. It never touches extension APIs. The app supplies the transport.
- Tools with names outside `[A-Za-z0-9_.-]` (1 to 64 characters) are skipped. The agent app will need to map dots when it builds LLM tool names.

## Milestone 6 notes

- `mountChat` and `mountSettings` work in both extensions. They build the page with `createElement` and `textContent`, use no inline style, and load no remote resource.
- The settings panel selects one LLM, one web provider, and one decision provider. It keeps the keys of the others, validates base URLs before saving, and can test each connection.
- The UI is tested against a small fake DOM, not a real browser. Check the look in Chrome once the extensions exist.

## Milestone 7 notes

- The agent is in `agent/`. Load it in Chrome 116 or later after `npm install && npm run build`, then use "Load unpacked" on the `agent/` folder.
- `agent/dist/` is not committed yet. The sandbox that wrote this code could not install `esbuild`, so the bundles were never built. Run `npm run build` and commit `agent/dist/`.
- The agent could not be loaded in a browser here. Treat the extension as untested in Chrome until you load it.
- Page tools that change a page need your approval each time, unless you choose "Always allow from this origin" for the current tab.

## Milestone 8 notes

- The reader is in `reader/`. It has no content scripts. It reads the page you open it on through `activeTab` (click the toolbar icon) and never changes it.
- Like the agent, `reader/dist/` is not built yet and the extension has never been loaded in Chrome. Run `npm run build`, commit `reader/dist/`, then load `reader/` unpacked.
- Two additions to the plan's manifest: an `action` key, and `https://jev-ai.org/*`. Custom endpoints use optional host permissions. See `DECISIONS.md`.

## Milestone 9 notes

- `npm start` serves `public/` at `http://127.0.0.1:8000/` with Node's built-in modules only. Open `index.html` for install steps and links to the agent and reader demos.
- The demo pages have no build step. They were not opened in a browser here, so check them once in Chrome with both extensions loaded.

## Milestone 10 notes

- `tests/hermetic-e2e.test.mjs` covers E2E-1 to E2E-7 in about 0.1 seconds, with `fetch` replaced by a route table. It also passes with the network turned off (checked with `unshare -rn`).
- Its `dist/` check shows as a to-do until `agent/dist` or `reader/dist` exists. After you run `npm run build` it becomes a real check, so a missing file then fails `npm test`.

## Commands

```text
npm install
npm run build
npm test
npm run check
```

## License

MIT
