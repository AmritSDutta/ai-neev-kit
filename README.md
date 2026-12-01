# ai-neev-kit

[![CI](https://github.com/AmritSDutta/ai-neev-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/AmritSDutta/ai-neev-kit/actions/workflows/ci.yml)

One shared AI library and two Chrome extensions built on it.

| Folder | What it is |
| --- | --- |
| `shared/` | The AI library: language models (Gemini and OpenAI-compatible), web research (Tavily, Firecrawl, TinyFish), decision models (Jev, Gemini, OpenAI), encrypted settings, WebMCP page-tool discovery, and the chat and settings UI. Plain JavaScript. The one runtime dependency is `markdown-it`, which formats replies. |
| `agent/` | Chrome extension. Finds the tools a web page registers (WebMCP), lets a language model use them, and asks you before any tool changes the page. |
| `reader/` | Chrome extension. A side panel that answers questions about the page you are reading, with citations, and can search the web. It never changes the page's content, and only overlays a notice bar while it can see the page. |

Both extensions import the same `shared/` code. They differ in permissions, features, and layout. Full requirements are in [`docs/PLAN.md`](docs/PLAN.md). Every choice the plan left open is recorded in [`docs/DECISIONS.md`](docs/DECISIONS.md). The documentation site source is in [`docs/`](docs/).

End-user manuals, with no implementation detail: [`USER_MANUAL_AGENT.md`](USER_MANUAL_AGENT.md) and [`USER_MANUAL_READER.md`](USER_MANUAL_READER.md).

## For AI coding agents

If you are an AI coding agent (Kiro, Claude Code, Copilot, Cursor, or similar), read [`.kiro/`](.kiro/) before you change anything. It holds the project's rules and the written record of why the code looks the way it does. If you read only one file, read `.kiro/steering/project.md`.

| Read | What you get |
| --- | --- |
| [`.kiro/steering/project.md`](.kiro/steering/project.md) | **Start here.** The project rules: constraints C1 to C13 (Manifest V3, plain JavaScript, `textContent` and never `innerHTML`, one runtime dependency, encrypted keys, approval before a page changes), the folder layout, the rules for web providers, decision models, and the WebMCP boundary, and how to keep the docs in step with the code. |
| [`.kiro/specs/`](.kiro/specs/) | One folder per feature or bug fix, each with `requirements.md` (or `bugfix.md`), `design.md`, `tasks.md`, and `.config.kiro` (the spec's id and type). Find the spec for the area you are about to touch. The checkboxes in `tasks.md` show what is done. `ai-neev-kit` is the original spec. Recent ones show the current style, for example `code-review-fixes` (a bug fix) and `markdown-replies` (a feature). |
| [`.kiro/hooks/`](.kiro/hooks/) | `build.json` runs `npm run build` when you save a file in `shared/`. `test.json` runs `npm test` when an agent finishes. |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Every place the code differs from the original plan, and why. [`docs/PLAN.md`](docs/PLAN.md) is that plan and is history. |

Working rules that follow from those files:

- **The code is the source of truth.** Where the plan, a spec, and the code disagree, trust the code and check `docs/DECISIONS.md`.
- **Before you finish**, make `npm run build`, `npm run check`, and `npm test` pass. CI runs the same three commands (after `npm ci`).
- **Do not edit or commit** `agent/dist/`, `reader/dist/`, or `node_modules/`. They are generated or installed.
- **Tests never use the network, a browser, or a real key.** They use fakes for `fetch`, `chrome.*`, and the DOM (`tests/dom-fake.mjs`).
- **Keep the docs in step.** A change to code that a page under `docs/` describes updates that page in the same change. `tests/docs-drift.test.mjs` catches changed limits, tool names, setting keys, paths, and permissions.
- **Do not add a dependency** without the maintainer's agreement (rule C3). Today the only dev dependency is `esbuild` and the only runtime dependency is `markdown-it`.
- **For larger work, write or update a spec** in `.kiro/specs/<short-name>/`, following the layout of an existing one, and keep its `tasks.md` current.

## Contents

[For AI coding agents](#for-ai-coding-agents) · [Before you start](#before-you-start) · [Set up](#set-up-in-about-five-minutes) · [How it fits together](#how-it-fits-together) · [Developing](#developing) · [Add your keys](#add-your-keys) · [What the model can use](#what-the-model-can-use) · [Try the agent](#try-the-agent) · [Try the reader](#try-the-reader) · [Commands](#commands) · [How it stays safe](#how-it-stays-safe) · [Repository layout](#repository-layout) · [Known limits](#known-limits) · [Learn more](#learn-more)

## Before you start

- Google Chrome 116 or later.
- Node.js 21 or later and npm. (The test script uses a glob that Node 21 expands; development used Node 22.)
- An API key for at least one language model: Gemini or any OpenAI-compatible endpoint.

## Set up in about five minutes

```bash
git clone https://github.com/AmritSDutta/ai-neev-kit.git
cd ai-neev-kit
npm install
npm run build
npm test
npm start
```

1. `npm install` installs one dev dependency, `esbuild`, and one runtime dependency, `markdown-it` (formats model replies).
2. `npm run build` bundles each extension into `agent/dist/` and `reader/dist/`. These folders are gitignored, so you must build before loading the extensions or running the tests. Run it again after you change any source file.
3. `npm test` runs every test. It needs no network, browser, or key.
4. `npm start` serves the demo pages at `http://127.0.0.1:8000/`.

Then load both extensions:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and select the `agent` folder.
3. Choose **Load unpacked** again and select the `reader` folder.

## How it fits together

```mermaid
flowchart LR
  A["agent/ source"] --> B["npm run build (esbuild)"]
  R["reader/ source"] --> B
  S["shared/ library"] --> B
  B --> D["agent/dist and reader/dist"]
  D --> C["Chrome loads the unpacked agent and reader folders"]
```

- `shared/` is plain ES modules and never calls `chrome.*`. `npm run check` enforces it. Each app supplies the Chrome parts (storage, messaging, scripting) and imports `shared/` by relative path.
- Each extension has a few entry points, listed in `scripts/build.mjs`. The agent has `background`, `content`, `injected`, `sidebar`, and `options`. The reader has `background`, `sidebar`, and `options`. esbuild bundles each one, with the shared code inside it, into the app's `dist/` folder, and the manifest points at those files.
- A chat turn runs in the side panel. The panel calls `sendChat` (`shared/llm/providers.js`), which sends the conversation and the tool list to the model. When the model asks for a tool, the app's `executeTool` routes the call to a page tool (through the approval guard), a web tool, the decision tool, the dictionary, or the calculator. The result goes back to the model. A turn ends after at most 8 model calls.
- For the full walk-through, read [`docs/how-it-works.mdx`](docs/how-it-works.mdx) and [`docs/architecture.mdx`](docs/architecture.mdx).

## Developing

### The edit loop

1. Edit the source.
2. Run `npm run build`. The extensions load from `dist/`, so a change does nothing until you rebuild.
3. In `chrome://extensions`, choose **Reload** on the extension's card. Then reopen the side panel, and reload the web page if you changed a content script.
4. Run `npm test`.

If you use Kiro, `.kiro/hooks/build.json` does step 2 for you when you save a file in `shared/`.

### Debugging in Chrome

- **Side panel:** right-click inside it and choose **Inspect**.
- **Background service worker:** on `chrome://extensions`, choose the **service worker** link on the extension's card.
- **Settings page:** it is a normal tab. Press F12.
- **Content and injected scripts (agent):** they run in the web page. Use that page's DevTools console.
- **Demo pages:** `npm start`, then open `http://127.0.0.1:8000/`. They give you a page with known tools and an article with known text.

### Tests

- `npm test` runs every file in `tests/` with Node's built-in runner. To run one file: `node --test tests/hardening.test.mjs`.
- Tests use fakes, never the network or a real key: a mocked `fetch`, a fake DOM (`tests/dom-fake.mjs`), and fake `chrome.*` objects. `tests/hermetic-e2e.test.mjs` runs whole flows with them.
- Two tests need more than the source: the build-output check in `hermetic-e2e.test.mjs` needs `dist/`, so run `npm run build` once on a fresh clone, and `tests/scripts.test.mjs` needs `esbuild`, so run `npm install` first.
- `tests/docs-drift.test.mjs` fails when the docs and the code drift apart in numbers, names, or paths.

### Conventions

- Plain JavaScript ES modules. No TypeScript, framework, or CSS framework.
- Show every value from a page, a model, or a web API with `textContent`. Never use `innerHTML`. A test scans the UI code for it.
- `shared/` has no `chrome.*` calls.
- Every network call has a timeout and goes through `shared/web/http.js`: `requestJson` for web, decision, dictionary, and math calls, and `fetchText` for model requests. They also redact keys from errors and refuse redirects.
- Put a size or time limit in a named constant, and add it to [`docs/limits.mdx`](docs/limits.mdx). The drift test checks that table.
- Extension pages may not use inline script or style, or load anything from another site.

### Common changes

**Add a built-in tool.** Use `shared/dictionary/` as the model.
1. Put the tool in `shared/<name>/index.js`. Export the tool definition (`get…Tools`), a name check (`is…Tool`), an executor (`execute…Tool`), and a budget reset (`reset…ToolBudget`). Mark it read-only with `READ_ONLY_ANNOTATIONS`.
2. Declare it and route it in `agent/tools.js` and in `reader/tools.js`. Call the budget reset at the start of a turn in `agent/sidebar.js` and `reader/sidebar.js`.
3. Tell the model when to use it in the app's system prompt (`agent/tools.js` and `reader/prompt.js`).
4. Remember the built-in budget: at most 8 tools and 12,000 characters (`TOOL_BUDGETS` in `shared/llm/schema.js`).
5. Add tests, then add the tool to the tables in this README and in [`docs/shared-library.mdx`](docs/shared-library.mdx), and its limits to `docs/limits.mdx`. The drift test fails until you do.

**Add a setting.** Add its default to `SHARED_DEFAULTS` (or an app's defaults) in `shared/data/settings.js`. A stored value is accepted only if it has the same type as the default. If it is a secret, add it to `SENSITIVE_KEYS` so it is encrypted. Add the control in `shared/ui/settings.js`, and describe it in [`docs/settings.mdx`](docs/settings.mdx).

**Add a docs page.** Create the `.mdx` file under `docs/`, add it to `docs/docs.json`, and start it with a `Source:` line that names the code files it describes.

### Pull requests

Open a pull request against `main` from a branch. CI must pass (`npm ci`, `npm run build`, `npm run check`, `npm test`). Include tests with the change, update the docs it affects, and describe anything you could not check, for example behavior that needs a real Chrome.

## Add your keys

Open an extension's side panel (click its toolbar icon) and choose **Settings**. The same settings page exists in both extensions, and each keeps its own copy. Keys are encrypted with AES-GCM-256 before they are stored, and they are sent only to the provider you select.

### Language model (required)

Pick one provider. You can store keys for all three and switch at any time.

| Provider | What you need |
| --- | --- |
| Google Gemini | A key from [Google AI Studio](https://aistudio.google.com/apikey), and a model from the list. |
| OpenAI | A key from the [OpenAI platform](https://platform.openai.com/api-keys), and a model name. |
| OpenAI-compatible | A key, a model name, and a base URL. The URL must use `https`, except `http` is allowed for `localhost` and `127.0.0.1`. In the reader, Chrome asks for access to a custom host when you save. |

Use **Test connection** to check the selected model. It sends one short message.

### Web search (optional)

Turn on **Enable web search tools**, then choose exactly one provider: Tavily, Firecrawl, or TinyFish. Enter that provider's key. Tavily's key is optional: with no key it runs in keyless mode (free, rate-limited). Keys for the other providers can stay stored, but only the selected provider's tools are ever offered to the model. The model can then search the web or fetch a page, and each result appears as a tool card.

| Provider | Tools the model gets |
| --- | --- |
| Tavily | `builtin_tavily_search` |
| Firecrawl | `builtin_firecrawl_search`, `builtin_firecrawl_scrape` |
| TinyFish | `builtin_tinyfish_search`, `builtin_tinyfish_fetch` |

Scrape and fetch accept only public `http` and `https` addresses. Each turn allows at most 10 web calls and 60,000 returned characters.

### Decision model (optional)

A decision model returns a typed answer (yes or no, a choice, or a score), never free text. Choose one of Jev, Gemini, or OpenAI. Gemini and OpenAI reuse the keys from the language model section. OpenAI decisions call its Decisions API (`POST /v1/decisions`, model `gpt-6-luna`). Jev needs its own key from [console.typesafe.ai](https://console.typesafe.ai) (TypeSafe's console; jev-ai.org is an unofficial host and its keys do not work here).

- **Expose decision model to the LLM as a tool** lets the chat model call `builtin_decide`.
- In the reader, **Route questions with the decision model** first decides whether the answer is on the page, on the web, or both, and passes that as a hint.

## What the model can use

Besides the tools a page registers (agent only), the model can call these built-in tools. All of them are read-only for the page and run without asking, except a scrape or fetch of an address you did not choose, which asks first.

| Tool | Apps | When it is available | Sends to |
| --- | --- | --- | --- |
| `builtin_tavily_search` | Both | Web search on, Tavily selected (the key is optional) | Tavily |
| `builtin_firecrawl_search`, `builtin_firecrawl_scrape` | Both | Web search on, Firecrawl selected, key set | Firecrawl |
| `builtin_tinyfish_search`, `builtin_tinyfish_fetch` | Both | Web search on, TinyFish selected, key set | TinyFish |
| `builtin_decide` | Both | A decision model is ready and **Expose decision model to the LLM as a tool** is on | Your decision provider |
| `builtin_define_word` | Both | Always. No key and no setting | `api.dictionaryapi.dev` (only the word) |
| `builtin_calculate` | Both | Always. No key and no setting | `api.mathjs.org` (only the expressions) |
| `builtin_read_page` | Agent | When the tab answered the tool scan and is not paused. The reader reads the page itself before every answer | Nothing. It reads the page in your browser |

Each message allows 8 model steps, and at most 10 calls for each of web, decision, dictionary, math, and (agent) page reads. The agent also limits page tool calls to 20 a message. See [`docs/limits.mdx`](docs/limits.mdx).

## Try the agent

1. With `npm start` running, open `http://127.0.0.1:8000/agent-demo.html`.
2. Click the agent's toolbar icon. The side panel lists six page tools with their origin. Three are marked read-only.
3. Ask: "Search the catalog for tents." A read-only tool runs straight away.
4. Ask: "Add a note saying hello." You see an approval bar with the tool, the origin, and the arguments. Choose **Deny** and check that the page did not change. Ask again and choose **Allow once**.
5. **Always allow from this origin** skips the prompt for that origin in the current tab only. Switching tabs forgets it.

Tools from other origins (such as a cross-origin frame) are hidden unless you turn on **Include tools from cross-origin frames** in Settings.

## Try the reader

1. Open `http://127.0.0.1:8000/reader-demo.html`.
2. Click the reader's toolbar icon. This grants it access to that tab only. After you switch tabs, click the icon again.
3. Ask a question about the article. Answers cite page sections as `[p1]` and web results as links, and say so when the answer is not available.
4. Select a sentence on the page, then ask about it. Turn off **Include my selection** under **Page context** and ask again to see the difference.
5. Click the ☆ at the right of an answer's footer line to save it as a note. **📝 N** at the top right opens them on the settings page.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Installs `esbuild` (dev) and `markdown-it` (runtime). |
| `npm run build` | Bundles `agent/` and `reader/` into their `dist/` folders. Fails if a manifest points at a file that does not exist. |
| `npm test` | Runs every test with `node --test`. |
| `npm run check` | Checks both manifests, the files they reference, `.kiro/`, `LICENSE`, that no `.env` file exists, and that `shared/` has no `chrome.*` calls. |
| `npm run package` | Builds, then writes `dist-packages/agent-v1.0.0.zip` and `dist-packages/reader-v1.0.0.zip`. |
| `npm start` | Starts the demo server on `127.0.0.1:8000`. Set `PORT` or `HOST` to change it. |
| `npm run dev` | Same as `npm start`. |

GitHub Actions runs `npm ci`, `npm run build`, `npm run check`, and `npm test` on every pull request to `main` and on every push to `main`. The workflow is [`.github/workflows/ci.yml`](.github/workflows/ci.yml). To reproduce a failure, run the same four commands locally.

## How it stays safe

- A tool that changes a page needs your approval every time, unless you chose "Always allow" for that origin in the current tab. The reader has no such tools and cannot change a page.
- When the model chooses to scrape or fetch a web address, you are asked first, unless the address is on the page you are reading or was in your message. You can Allow once or Deny, and no answer within 60 seconds counts as Deny. Addresses that only appeared in search results do not count as safe.
- Page text, your questions, and tool results are sent to the model provider you select. They can also reach the web or decision service you select, when a tool needs them. Two free services need no key and have no setting: a word you ask about goes to `api.dictionaryapi.dev`, and a calculation goes to `api.mathjs.org` (only the word or the expressions).
- Tool names, descriptions, page text, and web results are shown as plain text and are treated as untrusted data by the model.
- Keys are encrypted at rest and are never written to a URL, a log, or an error message.
- Every request has a timeout. Every tool result and every tool list is size-limited. See [`docs/limits.mdx`](docs/limits.mdx).
- Extension pages use no inline script or style and load nothing from other sites.

## Repository layout

```text
agent/       Chrome extension: WebMCP Explorer. manifest.json, background, content, injected, sidebar, options,
             guard.js (approval), tools.js (what the model may call), frames.js, budget.js, rescan.js
reader/      Chrome extension: the page reader. manifest.json, background, sidebar, options,
             prompt.js, tools.js, context-panel.js, notes*.js
shared/      The library both use (plain ES modules, no chrome.*)
  llm/         providers.js (chat and the tool loop), schema.js (tool declarations and caps), prompt.js
  web/         Tavily, Firecrawl, TinyFish, http.js (timeouts, retries, redaction), egress and URL guards
  decision/    Jev, Gemini, and OpenAI decision models, and builtin_decide
  dictionary/  builtin_define_word          math/  builtin_calculate
  webmcp/      page tool discovery and execution
  page/        page text extraction          approval/  the approval time limit
  data/        settings store and the key vault (crypto.js)
  ui/          chat, settings, themes, approval bar, Markdown formatting
public/      Demo pages (no build step) and server.js, the demo server
scripts/     build.mjs  check.mjs  package.mjs
tests/       node --test suites and their fakes
docs/        Documentation site source, plus PLAN.md and DECISIONS.md
.kiro/       Steering, specs, and hooks (see "For AI coding agents")
.github/     CI workflow
```

## Known limits

- The extensions have not been tested in a real Chrome by the author of this change set. The code was exercised with Node tests and fake pages only. Load them and run the steps above before relying on them.
- Provider request formats follow `docs/PLAN.md`. The Firecrawl and TinyFish response fields and the model IDs could not be checked against live documentation. If a provider has changed its API, record the change in `docs/DECISIONS.md`.
- The WebMCP API is young, and how a page tool is invoked is an assumption described in `docs/DECISIONS.md`.
- The reader and agent manifests each add an `action` key that `docs/PLAN.md` does not list, and the reader adds `https://api.typesafe.ai/*` and optional host permissions for custom endpoints. See `docs/DECISIONS.md`.

## Learn more

| You want | Read |
| --- | --- |
| To use an extension, step by step | [`USER_MANUAL_AGENT.md`](USER_MANUAL_AGENT.md) and [`USER_MANUAL_READER.md`](USER_MANUAL_READER.md) |
| How a message moves through the code | [`docs/how-it-works.mdx`](docs/how-it-works.mdx), [`docs/architecture.mdx`](docs/architecture.mdx) |
| Every module and tool in `shared/` | [`docs/shared-library.mdx`](docs/shared-library.mdx) |
| Every size limit and timeout | [`docs/limits.mdx`](docs/limits.mdx) |
| Why something is the way it is | [`docs/DECISIONS.md`](docs/DECISIONS.md), then the spec in [`.kiro/specs/`](.kiro/specs/) |
| What the extensions can read and send | [`docs/security.mdx`](docs/security.mdx), [`DISCLOSURE.md`](DISCLOSURE.md) |
| Something that does not work | [`docs/troubleshooting.mdx`](docs/troubleshooting.mdx) |

## License

MIT. See [`LICENSE`](LICENSE). The submission documents are [`SUBMISSION.md`](SUBMISSION.md), [`KIRO_USAGE.md`](KIRO_USAGE.md), and [`DISCLOSURE.md`](DISCLOSURE.md).
