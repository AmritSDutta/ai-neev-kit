# Requirements: Documentation that matches the code

## Introduction

The documentation was written in stages while the code kept changing. Names, paths, setting keys, tool names, npm scripts, and the navigation all still match the code (checked by script), but behavior details and some statements have drifted. One was reported by the maintainer: `docs/decision-models.mdx` does not describe how the Gemini decision model is called. A spot check of the Gemini section confirms it.

This spec brings every user-facing document in line with the code as it is today:

- the 39 pages of the documentation site under `docs/` (listed in `docs/docs.json`),
- `README.md`,
- `USER_MANUAL_AGENT.md` and `USER_MANUAL_READER.md`,
- the statements in `DISCLOSURE.md`, `KIRO_USAGE.md`, and `SUBMISSION.md` about what was tested and what the software does,
- the "Docs sync" rules in `.kiro/steering/project.md`.

The code is the source of truth. `docs/PLAN.md` is the original plan and `docs/DECISIONS.md` is the record of changes to it. Both are history and are not rewritten. Where the plan and the code differ, the page follows the code.

This spec changes documents and one test. It does not change behavior. If a page and the code disagree and it is not clear which one is right, the difference is recorded as a finding and left for a separate bugfix.

## Requirements

### 0. One home for each fact
0.1 Each fact SHALL be maintained in exactly one place, and every other document SHALL link to it. The homes are: folder layout, `docs/architecture.mdx`; every built-in tool and its availability, `docs/shared-library.mdx`; every limit, `docs/limits.mdx`; debugging and stuck builds, `docs/troubleshooting.mdx`; tests, `docs/testing.mdx`; commands and CI, `docs/build-and-test.mdx`; how to change the code, `docs/contributing.mdx`; project rules, `.kiro/steering/project.md`.
0.2 A document SHALL NOT copy a table or tree from its home. A short summary with a link is allowed.

### 1. The code is the source of truth
1.1 Every statement of behavior, number, name, address, permission, default, setting, button label, or message in a covered document SHALL match the code.
1.2 WHEN a document and the code disagree THEN the document SHALL change, unless the code looks wrong. In that case the difference SHALL be written down in `audit.md` as a finding, the document SHALL describe the code as it is today, and no code SHALL change in this spec.
1.3 Each docs page SHALL name its source in the body as code files (for example `shared/decision/gemini.js`). It MAY also name a plan section or a spec. A page SHALL NOT cite only `docs/PLAN.md`.
1.4 `docs/PLAN.md` and `docs/DECISIONS.md` SHALL keep their content. Only pointers and references SHALL change, for example the reference to `docs/reader.mdx` in `docs/DECISIONS.md`, which no longer exists.

### 2. The reported page: decision models
2.1 `docs/decision-models.mdx` SHALL describe the Gemini decision call as the code makes it (`shared/decision/gemini.js`, `shared/decision/common.js`):
  - which setting holds the model (`decisionGeminiModel`, limited to `GEMINI_DECISION_MODELS`, separate from the chat model `geminiModel`) and which key it uses (`geminiApiKey`);
  - the request: address, `x-goog-api-key` header, the prompt, `responseMimeType: application/json`, `temperature: 0`;
  - the response schema exactly: `value` and `confidence` are required for every question type, and `probabilities` is required for `choice` and lists every option;
  - how the reply is read: text parts that are not thoughts are joined, an empty reply is an error, the JSON is validated, `confidence` and `probabilities` are limited to 0 to 1, and unknown fields are dropped;
  - the errors a user can see and the shared timeout and retry behavior.
2.2 The same facts SHALL agree in every other place that mentions the Gemini decision model: `docs/settings.mdx`, `docs/agent/settings.mdx`, `docs/reader/settings.mdx`, `docs/troubleshooting.mdx`, the README, and both manuals.
2.3 The Jev and OpenAI sections of that page SHALL be re-checked against `shared/decision/jev.js` and `shared/decision/openai.js` in the same way.

### 3. Limits and numbers
3.1 `docs/limits.mdx` says it lists "every size cap, count cap, and timeout". It SHALL do so: every exported limit constant and every numeric cap or timeout in `shared/`, `agent/`, and `reader/` SHALL appear on that page with its value and where it applies. Known gaps are listed in `design.md`.
3.2 A number that appears on another page SHALL equal the value on `docs/limits.mdx`.

### 4. Pages
Every page in the groups below SHALL be checked claim by claim against the code, fixed, and recorded in `audit.md` with the code file that proves each fix:
4.1 Getting started: `index`, `quickstart`, `installation`, `build-and-test`, `troubleshooting`.
4.2 Concepts and architecture: `concepts`, `how-it-works`, `architecture`, `shared-library`.
4.3 Agent: the nine pages under `docs/agent/`.
4.4 Reader: the nine pages under `docs/reader/`.
4.5 Shared reference: `web-research`, `dictionary`, `math`, `decision-models`, `webmcp`, `settings`.
4.6 Demo, safety, and quality: `playground`, `security`, `limits`, `testing`, `acceptance`, `kiro-workflow`.
4.7 Page features added after the plan SHALL be described where a reader would look for them: the pause button and paused notice, the on-page access banner, themes, saved notes, formatted (Markdown) replies, `builtin_read_page`, `builtin_define_word`, `builtin_calculate`, the call and read budgets, the "Always allow" rule for the `null` origin, the unlock notice for keys that cannot be read, continuous integration, and the `docs/` location of `PLAN.md` and `DECISIONS.md`.
4.8 Mermaid diagrams and tables SHALL be checked against the code they describe, not only for syntax.

### 5. README
5.1 `README.md` SHALL describe the project as it is: what it is, a section for AI coding agents that points at `.kiro/`, setup, adding keys, what each extension does, the commands including CI, how it stays safe, and known limits. For everything the docs site already owns (the folder layout, every built-in tool, every limit, how to debug, how to run tests, how to make a change) it SHALL link to that page and SHALL NOT repeat it.
5.2 The "Known limits" section SHALL say only what is still true. The statements that the extensions were never tried in Chrome and that model IDs are unchecked SHALL be updated from the maintainer's report (see task 11).
5.3 The README SHALL stay short and link to the docs site and manuals for detail. The sentence that a test checks SHALL be unchanged.

### 6. User manuals
6.1 Each step, button name, heading, message, default, and limit in `USER_MANUAL_AGENT.md` and `USER_MANUAL_READER.md` SHALL match the code. Bold text that names a control SHALL appear in the source as a label or message.
6.2 The manuals SHALL stay free of implementation detail, as they are today.

### 7. Statements about testing and disclosure
7.1 `docs/acceptance.mdx`, `README.md`, `DISCLOSURE.md`, `KIRO_USAGE.md`, and `SUBMISSION.md` SHALL say only what was done. Claims about manual testing in Chrome, live APIs, and model IDs SHALL come from the maintainer, with the date, and SHALL NOT be written by guess.
7.2 `DISCLOSURE.md` SHALL list every service the software can call, including the two that need no key.

### 8. Keeping it correct
8.1 The "Docs sync" section of `.kiro/steering/project.md` SHALL say that the code is the source of truth, that each page names code files as its source, and that a change to code which a page describes SHALL update that page in the same change. It SHALL refer only to checks that exist in the repository: `validate-mermaid.mjs` and `check-pages.mjs` are named there but are not in `scripts/`, so they SHALL be added or the sentence reworded.
8.2 A test SHALL fail when the documents and the code drift in these mechanical ways: a limit constant whose value is missing from `docs/limits.mdx`; a `builtin_*` tool name in the code that is missing from `docs/shared-library.mdx`; a setting key missing from `docs/settings.mdx`; a path, npm script, or `docs/` page named in a document that does not exist; a manifest permission or host missing from the matching permissions page; a docs page missing from `docs/docs.json`.
8.3 The test SHALL use only the repository's own files and Node, with no network and no new dependency.

### 9. Nothing else changes
9.1 No code under `shared/`, `agent/`, `reader/`, or `scripts/` SHALL change, except where a test needs to import an existing constant.
9.2 `npm run build`, `npm run check`, `npm test`, and the CI run SHALL pass.
9.3 The documentation site SHALL still build: every page is in `docs/docs.json`, backtick rules for placeholders and braces hold, and Mermaid blocks stay strict-mode safe.
