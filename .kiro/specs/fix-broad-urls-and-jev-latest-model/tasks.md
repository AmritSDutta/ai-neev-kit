# Implementation Plan

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Loopback Injection and Jev Latest-Only
  - **CRITICAL**: This test MUST FAIL on unfixed code. Failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behavior and validates the fix when it passes after implementation
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: The bug is deterministic, so scope the property to concrete cases: the `http://[::1]/*` pattern, and any stored `jevDecisionModel` string
  - isBugCondition: `(PageLoad AND url.origin = "http://[::1]") OR (JevModelUse AND model != "jev-latest")`
  - Assert both `content_scripts[].matches` in `agent/manifest.json` equal `["https://*/*", "http://localhost/*", "http://127.0.0.1/*", "http://[::1]/*"]`
  - Assert `JEV_MODELS` deep-equals `["jev-latest"]` and the default `jevDecisionModel` is `jev-latest`
  - Assert `decideJev` with mocked `fetch` sends `model: "jev-latest"` for generated stored values (`jev-1.13`, `jev-1.14`, empty, random strings)
  - Assert the Jev settings panel renders no Model select and no stale value
  - Use `node --test` with mocked `fetch`, no live keys. Put tests in `tests/agent.test.mjs`, `tests/decision-adapters.test.mjs`, and `tests/jev-key.test.mjs`
  - Run on UNFIXED code
  - **EXPECTED OUTCOME**: Test FAILS (this is correct and proves the bug exists)
  - Document counterexamples (for example "`matches` lacks `http://[::1]/*`", "request body has `jev-1.13`", "default is `jev-1.14`")
  - Mark task complete when the test is written, run, and the failure is documented
  - _Requirements: 1.1, 1.3, 1.4, 1.5_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Unaffected Pages, Providers, and Wire Format
  - **IMPORTANT**: Follow observation-first methodology
  - Observe on UNFIXED code: `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*` stay in `matches`; `all_frames`, `match_about_blank`, `run_at: "document_start"`, and the `MAIN`-world entry are unchanged
  - Observe: `host_permissions` is the nine fixed API hosts and equal in agent and reader manifests; reader has no `content_scripts`, `webNavigation`, or `<all_urls>`
  - Observe: Jev request uses `POST https://api.typesafe.ai/v1/systemone`, Bearer header, same body shape apart from `model`, score conversion 0-based to 1-based, 100,000 character `state` limit
  - Observe: Gemini and OpenAI decision providers, `decisionProvider` values, and `jevApiKey` encryption
  - Write table-driven property tests (no property-testing dependency, per C3) with generated URLs and non-Jev settings asserting the observed behavior
  - Run tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (this confirms the baseline behavior to preserve)
  - Mark task complete when tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 3. Fix for missing `[::1]` match and non-latest Jev models

  - [x] 3.1 Implement the fix
    - `agent/manifest.json`: add `"http://[::1]/*"` to `matches` in both `content_scripts` entries
    - `shared/data/settings.js`: set `JEV_MODELS = ["jev-latest"]` and default `jevDecisionModel: "jev-latest"`
    - `shared/decision/jev.js`: `decideJev` always sends `model: "jev-latest"` and ignores the stored value
    - `shared/ui/settings.js`: remove the Jev Model field, drop the unused `JEV_MODELS` import, and remove `jevDecisionModel` from the `set.jev` list (around line 441)
    - Update existing assertions in `tests/agent.test.mjs`, `tests/scripts.test.mjs`, `tests/decision-adapters.test.mjs`, and `tests/jev-key.test.mjs` from `<all_urls>` and `jev-1.14` to the four patterns and `jev-latest`
    - Update docs: `docs/PLAN.md` (manifest sample at lines 657-665 with nine `host_permissions` and four-pattern `matches`; E2E-6 at line 879; Jev model list), `docs/agent/permissions.mdx`, `docs/decision-models.mdx`, `docs/settings.mdx`, app settings pages that mention Jev models, `.kiro/specs/ai-neev-kit/design.md`, and `.kiro/specs/code-review-fixes/design.md` rows R2/R3
    - Add new dated entries to `docs/DECISIONS.md` for the narrowed match list and the single Jev model. Keep earlier entries as history
    - Update `jevDecisionModel: "jev-1.14"` to `jev-latest` in the project rules settings defaults
    - Do not rewrite `.kiro/specs/jev-agent-failed-to-fetch/`
    - _Bug_Condition: isBugCondition(input) where PageLoad on `http://[::1]` OR JevModelUse with model != "jev-latest"_
    - _Expected_Behavior: content scripts inject on `[::1]`; every Jev request uses `jev-latest`; no model selector; no stale value shown_
    - _Preservation: https, localhost, 127.0.0.1 injection; host_permissions; reader manifest; Jev wire format; Gemini and OpenAI providers_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

  - [x] 3.2 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Loopback Injection and Jev Latest-Only
    - **IMPORTANT**: Re-run the SAME test from task 1. Do NOT write a new test
    - The test from task 1 encodes the expected behavior
    - **EXPECTED OUTCOME**: Test PASSES (confirms the bug is fixed)
    - _Requirements: 2.1, 2.3, 2.4, 2.5_

  - [x] 3.3 Verify preservation tests still pass
    - **Property 2: Preservation** - Unaffected Pages, Providers, and Wire Format
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - Run `npm run check` and the full `node --test` suite, including the `tests/reader.test.mjs` host permission equality
    - Run the docs checks from the project rules (`validate-mermaid.mjs`, `check-pages.mjs`)
    - Manual: load the unpacked agent, open `http://[::1]:<port>/`, and check `about:blank` frames of non-matching parents
    - _Requirements: 2.2, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
