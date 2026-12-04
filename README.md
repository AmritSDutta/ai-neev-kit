# ai-neev-kit

[![CI](https://github.com/AmritSDutta/ai-neev-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/AmritSDutta/ai-neev-kit/actions/workflows/ci.yml)

One shared AI library and two Chrome extensions built on it.

**About the name.** *Neev* (नीव) is a Sanskrit word for a base or foundation, the part of a building that everything else stands on. `ai-neev-kit` is meant to be that for AI features in the browser: one shared AI library (`shared/`) with two extensions built on it as working examples, so you can build your own on the same base.

| Folder | What it is |
| --- | --- |
| `shared/` | The AI library: language models (Gemini and OpenAI-compatible), web research (Tavily, Firecrawl, TinyFish), decision models (Jev, Gemini, OpenAI), encrypted settings, WebMCP page-tool discovery, and the chat and settings UI. Plain JavaScript. The one runtime dependency is `markdown-it`, which formats replies. |
| `agent/` | Chrome extension. Finds the tools a web page registers (WebMCP), lets a language model use them, and asks you before any tool changes the page. |
| `reader/` | Chrome extension. A side panel that answers questions about the page you are reading, with citations, and can search the web. It never changes the page's content. It overlays a notice bar while it can see the page, and highlights passages when you ask where the page talks about something. |

Both extensions import the same `shared/` code. They differ in permissions, features, and layout. Full requirements are in [`docs/PLAN.md`](docs/PLAN.md). Every choice the plan left open is recorded in [`docs/DECISIONS.md`](docs/DECISIONS.md). The documentation site source is in [`docs/`](docs/).

To build a third app on the same skeleton, follow [Add a third app on the skeleton](docs/contributing.mdx#add-a-third-app-on-the-skeleton).

End-user manuals, with no implementation detail: [`USER_MANUAL_AGENT.md`](USER_MANUAL_AGENT.md) and [`USER_MANUAL_READER.md`](USER_MANUAL_READER.md).

## For AI coding agents

If you are an AI coding agent (Kiro, Claude Code, Copilot, Cursor, or similar), read [`.kiro/`](.kiro/) before you change anything. It holds the project's rules and the written record of why the code looks the way it does. If you read only one file, read `.kiro/steering/project.md`.

| Read | What you get |
| --- | --- |
| [`.kiro/steering/project.md`](.kiro/steering/project.md) | **Start here.** The project rules: constraints C1 to C13 (Manifest V3, plain JavaScript, `textContent` and never `innerHTML`, one runtime dependency, encrypted keys, approval before a page changes), the folder layout, the rules for web providers, decision models, and the WebMCP boundary, and how to keep the docs in step with the code. |
| [`.kiro/specs/`](.kiro/specs/) | One folder per feature or bug fix, each with `requirements.md` (or `bugfix.md`), `design.md`, `tasks.md`, and `.config.kiro` (the spec's id and type). Find the spec for the area you are about to touch. The checkboxes in `tasks.md` show what is done. `ai-neev-kit` is the original spec. Recent ones show the current style, for example `code-review-fixes` (a bug fix) and `markdown-replies` (a feature). |
| [`.kiro/hooks/`](.kiro/hooks/) | `build.json` runs `npm run build` when you save a file in `shared/`. `test.json` runs `npm test` when an agent finishes. |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Every place the code differs from the original plan, and why. [`docs/PLAN.md`](docs/PLAN.md) is that plan and is history. |

The steering file has the rules. In addition:

- The code is the source of truth. Where the plan, a spec, and the code disagree, trust the code, and check `docs/DECISIONS.md`.
- Before you finish, make `npm run build`, `npm run check`, and `npm test` pass. CI runs the same three after `npm ci`.
- Do not edit or commit `agent/dist/`, `reader/dist/`, or `node_modules/`.
- Update the docs page that describes the code you change, in the same change. `tests/docs-drift.test.mjs` catches changed limits, tool names, setting keys, paths, and permissions.
- For larger work, write or update a spec in `.kiro/specs/<short-name>/`. [`docs/contributing.mdx`](docs/contributing.mdx) has the recipes for the common changes.

## Contents

[For AI coding agents](#for-ai-coding-agents) · [Before you start](#before-you-start) · [Set up](#set-up-in-about-five-minutes) · [Developing](#developing) · [Add your keys](#add-your-keys) · [What the model can use](#what-the-model-can-use) · [Try the agent](#try-the-agent) · [Try the reader](#try-the-reader) · [Commands](#commands) · [How it stays safe](#how-it-stays-safe) · [Repository layout](#repository-layout) · [Known limits](#known-limits) · [Learn more](#learn-more)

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

## Developing

The extensions run the bundled copy in `dist/`, so run `npm run build` after a change and reload the extension on `chrome://extensions`. Run one test file with `node --test tests/<name>.test.mjs`.

- [`docs/contributing.mdx`](docs/contributing.mdx): how to add a built-in tool, a setting, or a docs page, and what a pull request needs.
- [`docs/architecture.mdx`](docs/architecture.mdx) and [`docs/how-it-works.mdx`](docs/how-it-works.mdx): how the pieces fit, the folder layout, and how a message reaches a tool and back.
- [`docs/testing.mdx`](docs/testing.mdx) and [`docs/build-and-test.mdx`](docs/build-and-test.mdx): the tests, the fakes they use, the commands, and CI.
- [`docs/troubleshooting.mdx`](docs/troubleshooting.mdx): where to open DevTools, and what to do when a change has no effect.

## Add your keys

Open an extension's side panel (click its toolbar icon) and choose **Settings**. The same settings page exists in both extensions, and each keeps its own copy. Keys are encrypted with AES-GCM-256 before they are stored, and they are sent only to the provider you select.

### Language model (required)

Pick one provider. You can store keys for each of them and switch at any time.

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

Besides the tools a page registers (agent only), the model can search the web, ask a decision model, look up a word, do a calculation, and (agent only) read the page. The dictionary and calculator need no key and have no setting: a word you ask about goes to `api.dictionaryapi.dev`, and a calculation goes to `api.mathjs.org`. Every tool, when it is available, and its budget are listed in [`docs/shared-library.mdx`](docs/shared-library.mdx). Each message allows 8 model steps. See [`docs/limits.mdx`](docs/limits.mdx) for every limit.

## Try the agent

1. With `npm start` running, open `http://127.0.0.1:8000/agent-demo.html`.
2. Click the agent's toolbar icon. The side panel lists the demo's page tools with their origin. The read-only ones are marked.
3. Ask: "Search the catalog for tents." A read-only tool runs straight away.
4. Ask: "Add a note saying hello." You see an approval bar with the tool, the origin, and the arguments. Choose **Deny** and check that the page did not change. Ask again and choose **Allow once**.
5. **Always allow from this origin** skips the prompt for that origin in the current tab only. Switching tabs forgets it.
6. Open `http://127.0.0.1:8000/tool-check-demo.html?set=risky` and choose **🩺** in the panel header. Your language model reviews the page's tools against the current WebMCP standard and marks them Dangerous. Try `?set=good` and `?set=sloppy` for a score and suggestions. See [`docs/agent/tool-check.mdx`](docs/agent/tool-check.mdx).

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
| `npm run package` | Builds, then writes `dist-packages/agent-v1.0.0.zip` and `dist-packages/reader-v1.0.0.zip`. Each zip also carries `LICENSE`, `PRIVACY_AND_TERMS.md` and `THIRD_PARTY_NOTICES.md` at its root. |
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
shared/   llm/  web/  decision/  webmcp/  data/  ui/  and more
agent/    manifest, background, content, injected, sidebar, options, guard and tool logic
reader/   manifest, background, sidebar, options, prompts, notes
public/   demo pages (no build step)    server.js   demo server
scripts/  build.mjs  check.mjs  package.mjs
tests/    node --test suites, including hermetic-e2e.test.mjs
docs/     documentation site source      .kiro/   steering, specs, hooks
```

The full folder layout is maintained in one place, [`docs/architecture.mdx`](docs/architecture.mdx) (the Layout section).

## Known limits

- Provider request formats follow `docs/PLAN.md`. The Firecrawl and TinyFish response fields and the model IDs could not be checked against live documentation. If a provider has changed its API, record the change in `docs/DECISIONS.md`.
- The WebMCP API is young, and how a page tool is invoked is an assumption described in `docs/DECISIONS.md`.
- The reader and agent manifests each add an `action` key that `docs/PLAN.md` does not list, and the reader adds `https://api.typesafe.ai/*` and optional host permissions for custom endpoints. See `docs/DECISIONS.md`.

## Learn more

| You want | Read |
| --- | --- |
| To change the code | [`docs/contributing.mdx`](docs/contributing.mdx) |
| To use an extension, step by step | [`USER_MANUAL_AGENT.md`](USER_MANUAL_AGENT.md) and [`USER_MANUAL_READER.md`](USER_MANUAL_READER.md) |
| How a message moves through the code | [`docs/how-it-works.mdx`](docs/how-it-works.mdx), [`docs/architecture.mdx`](docs/architecture.mdx) |
| Every module and tool in `shared/` | [`docs/shared-library.mdx`](docs/shared-library.mdx) |
| Every size limit and timeout | [`docs/limits.mdx`](docs/limits.mdx) |
| Why something is the way it is | [`docs/DECISIONS.md`](docs/DECISIONS.md), then the spec in [`.kiro/specs/`](.kiro/specs/) |
| What the extensions can read and send | [`docs/security.mdx`](docs/security.mdx), [`DISCLOSURE.md`](DISCLOSURE.md) |
| Something that does not work | [`docs/troubleshooting.mdx`](docs/troubleshooting.mdx) |
| What you agree to by downloading, installing or using the extensions, from a store, a GitHub Release or the source | [`PRIVACY_AND_TERMS.md`](PRIVACY_AND_TERMS.md) |

## License

MIT. See [`LICENSE`](LICENSE). The submission documents are [`SUBMISSION.md`](SUBMISSION.md), [`KIRO_USAGE.md`](KIRO_USAGE.md), and [`DISCLOSURE.md`](DISCLOSURE.md).
