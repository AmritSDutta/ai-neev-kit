# How Kiro was used

This is a factual account of the workflow. Where something could not be checked, it says so.

## 1. The spec

- `docs/PLAN.md` is the single source of truth. It holds the outcome, the constraints C1 to C13, the repository layout, the contracts for every module, and the acceptance criteria.
- `.kiro/specs/ai-neev-kit/` has `requirements.md` (about a dozen requirements with numbered acceptance criteria), `design.md` (components, the guarded-execution sequence, data models), and `tasks.md` (numbered tasks, one per milestone, each task naming the requirements it covers). They were committed with the project scaffold (commit `729cc86`), before any milestone code was written.
- The exact prompts used to generate the three spec files are not recorded in this repository. If you want them in the submission, add them here.

## 2. How the build ran

Kiro (in the browser, "vibe" mode) implemented one milestone at a time, in the order in `tasks.md`:

| Milestone | Pull request | Result |
| --- | --- | --- |
| 1 Vault and settings | #1 | `shared/data/` |
| 2 LLM layer | #2 | `shared/llm/` |
| 3 Web research | #3 | `shared/web/` |
| 4 Decision models | #4 | `shared/decision/` |
| 5 WebMCP runtime | #5 | `shared/webmcp/` |
| 6 Shared UI | #6 | `shared/ui/` |
| 7 Agent | #7 | `agent/` |
| 8 Reader | #8 | `reader/` |
| 9 Playground | #9 | `public/`, `server.js` |
| 10 Hermetic end-to-end test | #10 | `tests/hermetic-e2e.test.mjs` |
| 11 Kiro artifacts and submission | #11 | hooks, README, submission files |
| 12 Review follow-ups | #13 and later | fixes from a repository review, see section 6 |

Each milestone followed the same loop: read the task, the matching requirements, and the matching `docs/PLAN.md` section; write the code; write tests for the task's listed cases; run `npm test`; update the docs, README, and `docs/DECISIONS.md` in the same pull request; open a pull request for the owner to merge. Milestone 0 (scripts and skeleton) was already in the scaffold commit.

## 3. Steering rules that mattered

`.kiro/steering/project.md` restates the constraints in short form. These rules visibly shaped the code:

- **C13 and the WebMCP boundary.** All discovery and execution logic lives in `shared/webmcp/` with no `chrome.*`. Every app file that touches `chrome.*` is a thin wrapper, and the logic that needs testing (`agent/guard.js`, `agent/tools.js`, `agent/frames.js`, `reader/tools.js`, `reader/extract.js`) takes chrome-dependent values as arguments. Tests import them in Node.
- **C5 and C4 (`textContent`, no inline script or style).** The UI is built with `createElement`. The tests use a fake DOM that throws if `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `.style` is touched, and source-scanning tests fail on those names.
- **C7 (approval for mutations).** It decided the `confirmToolCalls` question: the setting exists in the defaults, but it cannot turn approval off.
- **One active provider.** The "exactly one web provider, exactly one decision provider" rules became truth-table tests (`registry.test.mjs`, `decision.test.mjs`) and a single `<select>` in the settings UI, so two providers cannot be chosen.
- **C12 (timeouts and caps).** One shared HTTP helper (`shared/web/http.js`) carries the 30 s timeout, the single 429/503 retry, and key redaction, and the decision adapters reuse it.

## 4. Hooks

- `.kiro/hooks/build.json`: on `PostFileSave` for files matching `shared/.*\.(js|css)$`, run `npm run build`.
- `.kiro/hooks/test.json`: on `Stop`, run `npm test`. It exits non-zero with the last 30 lines of output when tests fail, which keeps the agent working.

Both hooks were written in milestone 11, so they did not run during milestones 1 to 10. They were created with Kiro's hook tool and were not exercised afterwards. The hook files were first written outside the repository folder (in the workspace root) and were moved into `.kiro/hooks/` by hand. In Kiro's sandbox at the time, `npm run build` could not run because `esbuild` could not be installed, so the build hook reported a failure there.

## 5. What the agent got wrong, and how it was corrected

- **Model IDs.** Kiro first guessed Gemini model IDs and could not confirm them (the documentation page returned 403). The owner replaced them with a list and defaults (`gemini-3.8-flash`, `gpt-6-luna`), and the change was recorded in `docs/DECISIONS.md`.
- **Missing documentation.** The first pull request changed code and tests only. The owner commented that the docs and README were not updated. From then on every pull request included its docs, README, and `docs/DECISIONS.md` changes.
- **A bug in the settings UI**, found on re-reading the code before the tests ran: `append()` returns nothing, but the code used its return value to add a Test button. It was fixed before commit. Later UI test failures were all wrong test assumptions (key field order, event timing) and one real behavior gap (the web Test button was enabled before a key was entered), which was fixed in the code.
- **A routing weakness found by thinking through an attack**, not by a failing test: routing a page tool by name would let a hostile page register a tool called `builtin_tavily_search` and reach the web executor. Page tools now carry a `source: "page"` marker and are routed first. A test covers it.
- **Plan gaps found and recorded**, not silently patched: the reader manifest lacked the Jev host and had no way to reach custom endpoints, both manifests lacked an `action` key that the badge and the side panel click need, and the plan's `npm test` command fails on Node 22. Each is a documented deviation in `docs/DECISIONS.md`.
- **A permission copied from the plan without checking its cost.** Kiro added `webNavigation` to the agent because `docs/PLAN.md` listed it, and did not check that Chrome shows it as "Read your browsing history". The owner asked why the agent needed it. It did not: frames can be listed with `scripting`. The permission was removed, and the plan, tests, and docs were updated.
- **Things that could not be done in Kiro's sandbox**: installing `esbuild` was blocked there, so Kiro could not build a bundle or load an extension in Chrome. Its pull request descriptions said so each time, and the owner builds and checks the extensions in Chrome.
- **A hermetic-test mistake**: the first mock response had no `json()` method, so three tests failed with a misleading "not valid JSON" error. It was fixed in the mock.

## 6. Review follow-ups (milestone 12)

After milestone 11, the owner reviewed the whole repository and triaged the findings in `docs/DECISIONS.md` ("Review follow-ups"). The spec files were extended first (requirement 14 and task 13), and the new tests were written before the fixes. Kiro then did the tasks in order, with a failing test first for each:

- **B4** The agent called `modelContext.executeTool` with a tool name, but Chrome's interface takes the `Tool` object. Fixed, and the playground polyfill gained a `?mode=chrome` shape to exercise it.
- **S4** `http://localhost./` passed the URL guard. Trailing dots are now stripped.
- **B1** The request timer stopped when the headers arrived, so a server that stalled in the body could hang a turn. One timer now covers the body.
- **S2 and B2** An approval bar could survive a tab switch, and a cancelled turn's `finally` could reset the new tab's Send button. The approval bar moved to `shared/ui` with `cancelAll()`, and turns can be cancelled with a signal and a turn gate. This also fixed the same bug in the reader.
- **B3** Page tools could fill the 20-tool cap and push out web search and the decision tool. Built-ins now have a reserved share.
- **S1** The model could pick any address for a scrape or fetch, so hidden text could send the conversation to another host. Both apps now ask first, unless the host is the page's or one the user typed. This amends constraint C7, and it replaces the reader's "no approval UI" rule, so the plan, steering file, spec, and docs were updated in the same milestone.
- **C1** The settings notices only talked about API keys. They now say that page text, questions, and tool results go to the model provider.

These were problems in code Kiro had written in earlier milestones. Tests written at the time did not catch them because they tested the behavior Kiro had assumed, with fakes that matched the assumption. The review caught them by reading the code against how Chrome and the network behave.

## 7. How it is verified

CI builds both extensions, runs the static checks, and runs the test suite on every pull request (`.github/workflows/ci.yml`). The tests use mocked services and fake pages. The browser behavior (`activeTab`, the side panel, optional host permissions, the approval flow) is checked by hand in Chrome with the try-it steps. A few things rest on assumptions about outside services: the Firecrawl and TinyFish response fields and the WebMCP invocation shape. `docs/acceptance.mdx` lists every acceptance criterion and how it is checked.
