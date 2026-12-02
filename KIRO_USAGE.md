# How Kiro was used

This is a factual account of the workflow. Where something could not be checked, it says so.

## Kiro features at a glance

| Feature | How it was used here |
| --- | --- |
| Kiro apps | **Kiro Web**, in vibe mode, for the milestones (section 2) and the later features and bug fixes (section 8), and **Kiro CLI**. Every change went out as a pull request that the owner reviewed and merged. |
| Specs | About 30 specs in `.kiro/specs/`: the original build spec, then one per later feature (requirements-first) or bug fix (bug analysis first). See sections 1 and 8. |
| Steering | One file, `.kiro/steering/project.md`. It started as the plan's constraints and grew a rule each time the owner corrected the same kind of mistake twice. See sections 3 and 8. |
| Hooks | `build.json` (rebuild when `shared/` changes) and `test.json` (run the tests when the agent stops). See section 4. |
| Powers and MCP | The **Playwright** power (an MCP server) drove a real Chromium page with the extension's own page scripts and stylesheets, so layout and interaction were checked on the real DOM. The **GitHub CLI** power opened and updated the pull requests and read the CI runs. See section 8. |
| Property-style tests | The bug-fix specs name two properties: the bug condition (fails before the fix) and preservation (passes before and after). Their tests run each property over many generated inputs from a seeded generator, for example `tests/preservation.test.mjs`. No property-testing library is used, because the project keeps one runtime dependency (C3). |
| Learnings | Owner feedback that applies beyond this repository was saved as Kiro learnings, for example "check the CI run before reporting a pull request as done" and "no exact counts in docs". Rules for this repository went into steering. |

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

## 8. After the milestones: one spec per change, and the owner in the loop

Once the skeleton and both apps worked, the owner used them in Chrome and every request after that started from what they saw. Each request became a spec first, in the same Kiro Web chat, and code came only after the owner agreed with it.

- **Feature specs** (requirements-first): `requirements.md` with numbered requirements, `design.md`, and `tasks.md`. Examples: the Topics feature in phases (`ontology-topics`, `topics-links-and-study-layout`, `topics-side-tabs`), the dictionary and math tools, Check tools.
- **Bug-fix specs**: `bugfix.md` with *Current behavior*, *Expected behavior*, and *Unchanged behavior* (regression prevention), then `design.md` and `tasks.md`. When the cause was not certain, the spec said so and put a **confirmation step** before the fix, for example `fix-agent-tab-scan-active-tab` (a console check that proves the missing host access) and `fix-app-prefixed-storage-keys` (a two-tab check for lost settings).
- **Deliberate, then ask.** For larger changes Kiro wrote the options with trade-offs and asked before building. In `fix-topics-relations-scoring-glossary` the owner rejected the first design (one decision call per question) in favor of one batched request, removed a code fallback in favor of a decision-model quality check with one retry, and extended a URL fix to both apps. Each answer went into the spec before any code.
- **Steering from feedback.** When the owner corrected a kind of mistake, the rule went into `.kiro/steering/project.md` so later work followed it: every stored value has an app prefix (`reader_`, `explorer_`), the docs say how each check is done instead of who did or did not run it, and the docs use approximate counts instead of exact totals that go stale.
- **Checks in a real page.** With the Playwright power, Kiro loaded the extension pages (the Topics page, the options pages) in Chromium with the real page script and stylesheet, a stand-in for the `chrome` APIs, and canned network replies. That caught layout problems the Node tests could not see, such as a toolbar control that wrapped to its own line. The owner then checked the extensions in Chrome.
- **Pull requests and CI.** The GitHub CLI power opened about 60 pull requests from this repository's branches, with a description that says what was checked and what was not. After a change once reached `main` with a failing CI step, the rule became: read the CI run for the branch before reporting a pull request as done.
- **What the owner caught.** Sparse graph edges and then edges with no meaning (which led to relations proposed by the model and labelled *page* or *general*), OpenAI settings that seemed to get lost (which led to app-prefixed storage names), Windows line endings that broke two tests, a comment that failed the `shared/` check in CI, and docs that claimed nothing had been tested in Chrome. Each became a spec or a fix with a test.
