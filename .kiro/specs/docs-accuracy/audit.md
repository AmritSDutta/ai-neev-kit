# Documentation audit

One row per covered document. **Done** means every claim on the page was checked against the code and the code file is named. **Partly** means a known fix was made and the rest is not yet audited. **Pending** means not started. The task numbers are those in `tasks.md`.

## Findings

A finding is a place where the code itself looks wrong or where a statement needs the maintainer. The documents describe the code as it is.

| # | Where | Finding | Status |
| --- | --- | --- | --- |
| D1 | `docs/decision-models.mdx` | Gemini section did not match the code | Fixed (task 2) |
| D2 | `docs/limits.mdx` | Claimed to list every limit and missed about 40 | Fixed (task 3). The drift test keeps it in step |
| D3 | `docs/acceptance.mdx` row 2, `README.md` Known limits | Say the extensions were never tried in Chrome | Needs the maintainer's report (task 11) |
| D4 | `docs/DECISIONS.md` | Referred to `docs/reader.mdx`, which no longer exists | Fixed: pointer to `docs/reader/` |
| D5 | `README.md` | Tool table listed only web tools | Fixed: the full table is in `docs/shared-library.mdx` (the one home), and the README links to it. The rest of the README is task 10 |
| D6 | Five docs pages | Source line named only `docs/PLAN.md` | Fixed for `acceptance`, `architecture`, `installation`, `kiro-workflow`, `security`. `index` has no Source line by design |
| D7 | `.kiro/steering/project.md` | "Docs sync" names `validate-mermaid.mjs` and `check-pages.mjs`, which are not in `scripts/` | Pending (task 12) |
| F1 | `shared/decision/jev.js` | `confidence` and `probabilities` from Jev are passed through without being limited to 0 to 1, unlike Gemini and the OpenAI fallback, which clamp them | Open. Documented as it is. A possible small bugfix |
| F2 | `docs/DECISIONS.md` | Line 236 says `agent/approval.js` is gone, which is true. Kept as history. The drift test does not cover history files | No action |

## Pages

### Getting Started

| Page | Status | Changes | Code checked |
| --- | --- | --- | --- |
| `docs/index.mdx` | Pending |  |  |
| `docs/quickstart.mdx` | Pending |  |  |
| `docs/installation.mdx` | Partly | Source line now names code files. Body not yet audited (task 4) | `agent/manifest.json`, `reader/manifest.json`, `scripts/build.mjs`, `package.json` |
| `docs/build-and-test.mdx` | Pending |  |  |
| `docs/troubleshooting.mdx` | Pending |  |  |

### Concepts

| Page | Status | Changes | Code checked |
| --- | --- | --- | --- |
| `docs/concepts.mdx` | Pending |  |  |
| `docs/how-it-works.mdx` | Pending |  |  |

### Agent extension

| Page | Status | Changes | Code checked |
| --- | --- | --- | --- |
| `docs/agent/overview.mdx` | Pending |  |  |
| `docs/agent/permissions.mdx` | Pending |  |  |
| `docs/agent/internals.mdx` | Pending |  |  |
| `docs/agent/side-panel.mdx` | Pending |  |  |
| `docs/agent/approval.mdx` | Pending |  |  |
| `docs/agent/tool-check.mdx` | Done | New page for the Check tools button, written from the code: how the review runs, what it sends, how to read the result, limits. Also updated: `docs/agent/side-panel.mdx` (header buttons, a Check tools section), `docs/agent/internals.mdx` (file tree and table), `docs/agent/try-it.mdx` (two steps), `docs/agent/troubleshooting.mdx` (four rows), `docs/security.mdx` (what leaves your device), `docs/limits.mdx` (a section, covered by the drift test), `USER_MANUAL_AGENT.md`, and `README.md` | `agent/tool-check/*.js`, `agent/sidebar.js`, `agent/sidebar.html` |
| `docs/agent/tools-and-prompt.mdx` | Pending |  |  |
| `docs/agent/settings.mdx` | Pending |  |  |
| `docs/agent/try-it.mdx` | Pending |  |  |
| `docs/agent/troubleshooting.mdx` | Pending |  |  |

### Reader extension

| Page | Status | Changes | Code checked |
| --- | --- | --- | --- |
| `docs/reader/overview.mdx` | Pending |  |  |
| `docs/reader/permissions.mdx` | Pending |  |  |
| `docs/reader/page-extraction.mdx` | Pending |  |  |
| `docs/reader/side-panel.mdx` | Pending |  |  |
| `docs/reader/answers.mdx` | Pending |  |  |
| `docs/reader/notes.mdx` | Pending |  |  |
| `docs/reader/settings.mdx` | Pending |  |  |
| `docs/reader/try-it.mdx` | Pending |  |  |
| `docs/reader/troubleshooting.mdx` | Pending |  |  |

### Shared library

| Page | Status | Changes | Code checked |
| --- | --- | --- | --- |
| `docs/architecture.mdx` | Partly | Source line now names code files. Body not yet audited (task 5) | `shared/`, `agent/`, `reader/`, `scripts/build.mjs` |
| `docs/shared-library.mdx` | Partly | Added a Built-in tools table with availability and budgets. The module table and key functions are not yet audited (task 8) | `shared/web/*.js`, `shared/decision/tool.js`, `shared/dictionary/index.js`, `shared/math/index.js`, `agent/page-read.js`, `agent/tools.js` |
| `docs/web-research.mdx` | Pending |  |  |
| `docs/dictionary.mdx` | Pending |  |  |
| `docs/math.mdx` | Pending |  |  |
| `docs/decision-models.mdx` | Done | Source line now names code files. Added a Models and keys table (`jevDecisionModel`, `decisionGeminiModel`, `decisionOpenaiModel`). Rewrote the Gemini contract: required `value` and `confidence`, required `probabilities` for `choice`, `temperature: 0`, model from `decisionGeminiModel`, how the reply is read, error texts. Added the fallback's `temperature: 0` and base URL rule, confidence ranges for OpenAI and Jev, three error kinds, redirects refused | `shared/decision/gemini.js`, `common.js`, `jev.js`, `openai.js`, `tool.js`, `index.js`, `shared/llm/schema.js` (`toGeminiSchema`), `shared/web/http.js` |
| `docs/webmcp.mdx` | Pending |  |  |
| `docs/settings.mdx` | Partly | The Decision model paragraph now says Gemini has a select and OpenAI a text field, both separate from the chat model. The rest is task 8 | `shared/ui/settings.js` (`decisionGeminiModel`, `decisionOpenaiModel`) |

### Demo site

| Page | Status | Changes | Code checked |
| --- | --- | --- | --- |
| `docs/playground.mdx` | Pending |  |  |

### Safety and Limits

| Page | Status | Changes | Code checked |
| --- | --- | --- | --- |
| `docs/security.mdx` | Partly | Source line now names code files. Body was updated for the code review fixes. Full audit is task 9 | `agent/guard.js`, `shared/web/egress-guard.js`, `shared/data/crypto.js` |
| `docs/limits.mdx` | Done | Rewritten with a Constant column. Added about 40 limits that were missing (frames, history, notes, selection, dictionary, math, decision fields, display, banner, the new budgets). "Jev state" is now "state for any decision provider", because `decide()` checks it for all providers | the constants named in the page, checked by `tests/docs-drift.test.mjs` |

### Quality and Process

| Page | Status | Changes | Code checked |
| --- | --- | --- | --- |
| `docs/contributing.mdx` | Done | New page: the recipes for adding a built-in tool, a setting, and a docs page, and what a pull request needs. Each step traced through the code (found that the reader labels an unlisted tool card "decision") | `shared/dictionary/index.js`, `agent/tools.js`, `reader/tools.js`, `agent/sidebar.js`, `reader/sidebar.js`, `shared/data/settings.js`, `shared/ui/settings.js` |
| `docs/testing.mdx` | Pending |  |  |
| `docs/acceptance.mdx` | Partly | Source line now names the tests. Row 2 still needs the maintainer's report (task 11) | `tests/hermetic-e2e.test.mjs` |
| `docs/kiro-workflow.mdx` | Partly | Source line now names `.kiro/` files. Body not yet audited (task 9) | `.kiro/steering/project.md`, `.kiro/specs/`, `.kiro/hooks/` |

### Other documents

| Document | Status | Changes | Task |
| --- | --- | --- | --- |
| `README.md` | Partly | Added a section for AI coding agents pointing at `.kiro/`, a contents line, Developing pointers, a one-paragraph tools summary that links to `docs/shared-library.mdx`, the original short layout block with a link to `docs/architecture.mdx`, and a Learn more table. Nothing is copied from a page that owns it. The per-extension feature list and Known limits are still pending | 10 |
| `USER_MANUAL_AGENT.md` | Pending | | 12.1 |
| `USER_MANUAL_READER.md` | Pending | | 12.1 |
| `DISCLOSURE.md` | Partly | Names the dictionary and math services (code review fixes). Testing statements need the maintainer | 11, 12.2 |
| `KIRO_USAGE.md` | Pending | | 12.2 |
| `SUBMISSION.md` | Pending | | 12.2 |
| `.kiro/steering/project.md` | Pending | | 12.3 |
