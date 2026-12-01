# Design

## Method

One page at a time, in this order: read the page, list each claim it makes, find the line of code that proves or disproves it, fix the page, and write the result in `audit.md`. A claim is a number, name, address, permission, default, label, message, or any statement of what the software does. A page is done when every claim is checked, not when it reads well.

`audit.md` is created in this spec folder. It has one row per page: the claims checked, the changes made, the code file for each change, and any finding (a place where the code itself looks wrong). It is the record that the review was done, and the list of findings that may need a bugfix.

Order of work: the reported page first, then the pages with the most numbers (limits), then the rest by group, then the README and manuals last, because they summarize the pages.

## Source of truth

| Topic | Read these files |
| --- | --- |
| Chat providers, tool loop, budgets | `shared/llm/providers.js`, `schema.js`, `prompt.js` |
| Web search and fetch | `shared/web/*.js` |
| Decision models | `shared/decision/*.js` |
| Dictionary and math | `shared/dictionary/index.js`, `shared/math/index.js` |
| WebMCP | `shared/webmcp/*.js`, `agent/*.js` |
| Reader | `reader/*.js`, `shared/page/extract.js` |
| Settings and keys | `shared/data/settings.js`, `crypto.js`, `shared/ui/settings.js`, `agent/store.js`, `reader/store.js` |
| Side panel UI and labels | `shared/ui/*.js`, `agent/sidebar.js`, `reader/sidebar.js`, `*.html` |
| Permissions | `agent/manifest.json`, `reader/manifest.json` |
| Commands and CI | `package.json`, `scripts/*.mjs`, `.github/workflows/ci.yml` |
| Demo | `server.js`, `public/*` |

## Known discrepancies

Found while preparing this spec. Each must be fixed; the audit will find more.

| # | Where | What is wrong | Evidence |
| --- | --- | --- | --- |
| D1 | `docs/decision-models.mdx`, Gemini bullet | Says the schema gives `value`, `confidence`, and "optional `probabilities`". In the code `confidence` is required for all three types, and `probabilities` is required for `choice` and lists every option. It omits `temperature: 0`, does not say the model comes from `decisionGeminiModel` (only `gemini-decision-1`, separate from the chat model), and omits how the reply is read (thought parts ignored, empty reply is an error, values clamped, unknown fields dropped) | `shared/decision/gemini.js`, `shared/decision/common.js` (`buildAnswerSchema`, `normalizeLlmAnswer`), `shared/data/settings.js` |
| D2 | `docs/limits.mdx` | Claims to list every cap and timeout. It leaves out: frame scan limits (50 frames, 100 tools per frame), the timeouts for listing frames (10 s), reading frame origins (3 s), running a tool in a frame (25 s) and the badge scan (5 s), the conversation memory (30 entries), saved notes (100), selection (10,000 characters), headings (50), the page scan (1,000,000 characters), a reader section (1,200 characters), a page read step (12,000 characters), math limits (500 characters per expression, 2,000 per result, precision 64), decision field limits (instructions 2,000, option value 100, option description 500, tier 200), routing (3,000 message, 20,000 page), tool cards (20,000 characters shown), and Markdown nesting (50) | `agent/frames.js`, `agent/background.js`, `agent/tab-session.js`, `reader/notes.js`, `shared/page/extract.js`, `reader/prompt.js`, `agent/page-read.js`, `shared/math/index.js`, `shared/decision/common.js`, `reader/tools.js`, `shared/ui/chat.js`, `shared/ui/markdown.js` |
| D3 | `docs/acceptance.mdx` row 2, README "Known limits" | Say nobody has loaded the extensions in Chrome and the code was only run with fakes. The maintainer has run them in Chrome | Maintainer's report. Needs the maintainer's words and date (task 11) |
| D4 | `docs/DECISIONS.md` line about host permissions | Refers to `docs/reader.mdx`, which does not exist (the page is `docs/reader/overview.mdx`) | `git ls-files docs` |
| D5 | `README.md` | Its tool table lists only the web tools. It does not list `builtin_decide`, `builtin_define_word`, `builtin_calculate`, or the agent's `builtin_read_page`, and says nothing about formatted replies, the pause button, themes, or the page banner | `shared/web/registry.js`, `shared/decision/tool.js`, `shared/dictionary/index.js`, `shared/math/index.js`, `agent/tools.js` |
| D6 | Six docs pages | Their "Source:" line names only sections of `docs/PLAN.md`, which is history. `docs/index.mdx` has none | Search for `^Source:` |
| D7 | `.kiro/steering/project.md`, "Docs sync" | Names `validate-mermaid.mjs` and `check-pages.mjs`, which are not in `scripts/`. It also tells writers to source pages from `docs/PLAN.md`, a section, or a spec, not from the code | `ls scripts` |

Checked and found correct (no action): every backticked file path, every `builtin_*` name, every setting key in `docs/settings.mdx`, every `npm run` script, the page list in `docs/docs.json`, both manifests' permissions and hosts against their permissions pages, and the Gemini chat model list.

## The drift test: `tests/docs-drift.test.mjs`

Reads the repository's own files with Node and fails on mechanical drift. Each check prints which file and which name is out of date.

1. **Limits.** Imports the exported constants (`MAX_TOOL_STEPS`, `MAX_TOOL_CALLS_PER_STEP`, `WEB_BUDGET`, `DICTIONARY_BUDGET`, `MATH_BUDGET`, `MATH_LIMITS`, `DECISION_BUDGET`, `PAGE_READ_BUDGET`, `PAGE_TOOL_BUDGET`, `PAGE_READ_CHUNK`, `MAX_FRAMES`, `MAX_TOOLS_PER_FRAME`, `MAX_STORED_NOTES`, and the rest) and checks that each value appears in `docs/limits.mdx` next to a row that names it. Where a constant is not exported (`MAX_TEXT` inside `extractPage`), the code exports it first, which is the only code change this spec allows (requirement 9.1).
2. **Tools.** Every `builtin_*` name in the code appears in `README.md` and `docs/shared-library.mdx`.
3. **Settings.** Every key in `SHARED_DEFAULTS` and in each app's defaults appears in `docs/settings.mdx`.
4. **References.** Every backticked repository path, every `npm run <name>`, and every `docs/...mdx` path named in a covered document exists.
5. **Permissions.** Every permission and host in each manifest appears in that app's permissions page.
6. **Navigation.** Every `.mdx` page is in `docs/docs.json`, and every listed page exists.
7. **Sources.** Every docs page except `index` has a `Source:` line that names at least one code file. (`index` is allowed to have none.)

It cannot check meaning. The page-by-page audit does that. The test only keeps names, numbers, and paths from drifting again, and runs in CI with the other tests.

## One home per fact

The first version of the README rewrite copied the folder layout, the tool table, and the debugging and test notes, all of which the docs already own. That would mean updating two places for every change. The rule is one home per fact, and every other document links to it:

| Fact | Home | The README does |
| --- | --- | --- |
| Folder layout | `docs/architecture.mdx` (Layout) | Keeps the short block it always had, and links |
| Built-in tools and when they are available | `docs/shared-library.mdx` (Built-in tools) | One paragraph and a link. The drift test checks the tool names on that page |
| Limits | `docs/limits.mdx` | Links |
| Debugging, stuck builds | `docs/troubleshooting.mdx` | Links |
| Tests and fakes | `docs/testing.mdx` | One command for a single file, and a link |
| Commands and CI | `docs/build-and-test.mdx` | The command table it always had |
| How to add a tool, a setting, or a page | `docs/contributing.mdx` (new) | Links |
| Project rules | `.kiro/steering/project.md` | Points an agent at it |

The recipes had no home, so `docs/contributing.mdx` is new. It is in the navigation, names code files as its source, and every path and command in it is covered by the drift test.

## README

Keep it as one page a person reads in five minutes. Sections: what it is; a section for AI coding agents that points at `.kiro/`; setup; keys; what the model can use (a paragraph and a link); try the demos; commands including CI; how it stays safe; the layout block and a link; known limits; a Learn more table. It does not repeat any table or tree owned by a page above. The two sections a test reads (`How it stays safe`, then `Repository layout`) keep their order and the tested sentence.

Content that was in the README before this spec (the per-provider web tools table, the commands table, the demo walk-throughs) stays for now. Task 10 decides, section by section, whether it should link instead.

## Manuals

Check by extracting each **bold** control name and quoted message from the manuals and searching for it in the source (labels are set in `shared/ui/*.js`, `agent/sidebar.js`, `reader/sidebar.js`, the HTML files, and the manifests). A name with no match is reviewed by hand: either the manual is wrong, or the label is built from parts. The result goes into `audit.md`.

## Docs steering rule

Rewrite "Docs sync" in `.kiro/steering/project.md` to say: the code is the source of truth; each page names code files as its source; a change to code that a page describes updates that page in the same change; the drift test must pass. Keep the formatting rules (use `<Tree>`, wrap placeholders in backticks, strict-mode Mermaid). Either add small `scripts/validate-mermaid.mjs` and `scripts/check-pages.mjs` or remove the sentence naming them. Decide in task 12.

## Risks

- **Size.** 39 pages, two manuals, and a README is a lot of text. The work is split into tasks by page group so each pull request stays reviewable.
- **A finding that is a bug.** Some mismatches will be code defects. They go into `audit.md` and a separate bugfix spec; the page describes the code as it is.
- **Statements only the maintainer can make.** What was tested in Chrome and against live APIs, and when (D3). They are marked in `audit.md` and not guessed.
- **Docs site build.** `docs7` cannot be run from the authoring sandbox. The mechanical rules (every page in `docs.json`, placeholder backticks, strict Mermaid) are checked by the drift test and by eye; the owner runs `npx @upstash/docs7 dev` from `docs/` before merging the last pull request.
- **Staleness.** Any document describing code goes stale again. The drift test and the steering rule are the guard, not a one-time fix.
