# Narrow Agent URLs and Jev Latest Model Bugfix Design

## Overview

Two settings are out of step with the intended design.

1. The agent extension's content scripts must match four patterns: `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*`, and `http://[::1]/*`. `agent/manifest.json` already has the first three in both `content_scripts[].matches`. `http://[::1]/*` is missing. Tests and docs still say `<all_urls>`.
2. Jev offers three models (`jev-1.13`, `jev-1.14`, `jev-latest`) through `JEV_MODELS` and a Model select, and defaults to `jev-1.14`. Only `jev-latest` is confirmed by TypeSafe's SDK. The fix makes `jev-latest` the only Jev model, removes the selector, and ignores stale stored values.

The fix is small: one manifest edit, a Jev constant and default change, a request-time model pin, a UI removal, and test and doc updates. Open assumptions from `bugfix.md`: the literal ID is `jev-latest`, and `http://[::1]/*` is wanted.

## Glossary

- **Bug_Condition (C)**: Either a page load on `http://[::1]` in the agent, or a Jev model use where the model is not `jev-latest`.
- **Property (P)**: For C inputs, the content scripts are injected on `[::1]`, and Jev always uses `jev-latest` with no selector offering another model.
- **Preservation**: Behavior for all other inputs stays the same (https, localhost, 127.0.0.1, host permissions, reader manifest, Jev request shape, other decision providers).
- **`content_scripts[].matches`**: The URL pattern lists in `agent/manifest.json` for `dist/content.js` and `dist/injected.js`.
- **`JEV_MODELS`**: The exported model list in `shared/data/settings.js`.
- **`jevDecisionModel`**: The stored setting naming the Jev model. Default in `shared/data/settings.js`.
- **`decideJev`**: The function in `shared/decision/jev.js` that builds and sends the `POST https://api.typesafe.ai/v1/systemone` request. It reads `settings.jevDecisionModel`.
- **Jev settings panel**: The `panel("Jev")` block in `shared/ui/settings.js`, which builds the Model select and API key field.

## Bug Details

### Bug Condition

Part A manifests when a page on the IPv6 loopback host loads in the agent. Neither `content_scripts` entry lists `http://[::1]/*`, so Chrome does not inject.

Part B manifests whenever a Jev model other than `jev-latest` is shown, defaulted, stored, or sent. `shared/data/settings.js` lists three IDs and defaults to `jev-1.14`. `shared/ui/settings.js` renders them in a select. `shared/decision/jev.js` sends `settings.jevDecisionModel` unchanged.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type Event (PageLoad in agent | JevModelUse)
  OUTPUT: boolean

  RETURN (X.kind = PageLoad AND X.url.origin = "http://[::1]")
      OR (X.kind = JevModelUse AND X.model != "jev-latest")
END FUNCTION
```

### Examples

- Page at `http://[::1]:8080/` with the agent open. Expected: content scripts inject and page tools are discovered. Actual: no injection.
- Fresh install, open the Jev panel. Expected: API key field only. Actual: a Model select with three IDs, default `jev-1.14`.
- Stored `jevDecisionModel: "jev-1.13"`, a Jev decision is requested. Expected: body has `model: "jev-latest"`. Actual: sends `jev-1.13`.
- Stored `jevDecisionModel: "old-unknown"`. Expected: sends `jev-latest`, and the UI never shows the stale value. Actual: sends it, and the select adds it as an option.
- Edge: `https://example.com/` and `http://localhost:3000/`. Expected and actual: injected, unchanged.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- `https` pages receive both content scripts in all frames, with `match_about_blank`, `run_at: "document_start"`, and the `MAIN`-world script as before.
- `http://localhost` and `http://127.0.0.1` (any port) keep receiving the scripts.
- `host_permissions` stays the nine fixed API hosts, equal in the agent and reader manifests.
- The reader manifest keeps no `content_scripts`, no `webNavigation`, no `<all_urls>`.
- Jev requests keep `POST https://api.typesafe.ai/v1/systemone`, the Bearer header, body shape, typed results, 0-based to 1-based score conversion, and the 100,000 character `state` limit.
- Gemini and OpenAI decision providers, `decisionProvider` values, and `jevApiKey` encryption are unchanged.

**Scope:**
All inputs that are not an `[::1]` page load and not a Jev model use with a non-latest model are unaffected. This includes:
- Page loads on any other origin.
- Gemini and OpenAI model selectors and settings.
- Jev API key entry, storage, and the Jev request wire format apart from the `model` value.

## Hypothesized Root Cause

1. **Incomplete manifest edit**: The user narrowed `<all_urls>` by hand and listed three patterns. The fourth, `http://[::1]/*`, was left out. Tests and docs were not updated, so they disagree with the manifest.
2. **Speculative model list**: `JEV_MODELS` was seeded with unconfirmed IDs (`docs/DECISIONS.md`, Jev section) and a selector was built around them.
3. **Default tied to an unconfirmed ID**: `DEFAULTS.jevDecisionModel` is `jev-1.14`, not the confirmed default.
4. **No normalization at use time**: `decideJev` trusts the stored value, and the settings UI adds unknown stored values as select options, so stale IDs persist and are sent.

## Correctness Properties

Property 1: Bug Condition - Loopback injection and Jev latest-only

_For any_ input where the bug condition holds (isBugCondition returns true), the fixed code SHALL inject both agent content scripts for a page on `http://[::1]` (any port), and SHALL use `jev-latest` for every Jev request regardless of the stored `jevDecisionModel`, with `JEV_MODELS` containing only `jev-latest`, the default being `jev-latest`, and no Jev model selector or stale value shown in the UI.

**Validates: Requirements 2.1, 2.3, 2.4, 2.5**

Property 2: Preservation - Unaffected pages, providers, and wire format

_For any_ input where the bug condition does NOT hold (isBugCondition returns false), the fixed code SHALL produce the same result as the original code, preserving injection on `https`, `localhost`, and `127.0.0.1` pages, `host_permissions`, the reader manifest, the Jev request shape and limits, and the Gemini and OpenAI decision providers.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

Property 3: Consistency - Tests and docs match the code

_For any_ description of the agent's content script scope or the Jev model in tests and docs, the updated text SHALL state the four match patterns and `jev-latest` as the only model, and SHALL add new dated `docs/DECISIONS.md` entries without rewriting earlier ones.

**Validates: Requirements 2.2, 2.6**

## Fix Implementation

### Changes Required

Assuming the root cause analysis is correct:

**File**: `agent/manifest.json`

**Specific Changes**:
1. **Add loopback pattern**: Add `"http://[::1]/*"` to `matches` in both `content_scripts` entries. Nothing else in the manifest changes.

**File**: `shared/data/settings.js`

**Specific Changes**:
2. **Single model**: `JEV_MODELS = ["jev-latest"]`. Consider a named `JEV_MODEL` constant used by the default and by `decideJev`.
3. **Default**: `jevDecisionModel: "jev-latest"`.

**File**: `shared/decision/jev.js`

**Function**: `decideJev`

**Specific Changes**:
4. **Pin the model**: Send `model: "jev-latest"` and ignore `settings.jevDecisionModel`, so any stored value is replaced at use time. The request URL, headers, and rest of the body are unchanged.

**File**: `shared/ui/settings.js`

**Specific Changes**:
5. **Remove selector**: In the Jev panel, drop the Model field and keep the API key field. Remove `JEV_MODELS` from the import if unused. Remove `jevDecisionModel` from the `set.jev` list in the dirty-tracking function (around line 441), so the stale value cannot appear or affect change detection.

**Tests** (`tests/agent.test.mjs`, `tests/scripts.test.mjs`, `tests/decision-adapters.test.mjs`, `tests/jev-key.test.mjs`):

6. **Update assertions**: Assert the four-pattern `matches` list on both entries, `jev-latest` as default and in the request body, and that a stored `jev-1.13` or unknown value is sent as `jev-latest`.

**Docs**:

7. **Update pages**: `docs/PLAN.md`: the agent manifest sample at lines 657-665 (`host_permissions` becomes the nine fixed API hosts, and both `content_scripts` `matches` become the four patterns), E2E-6 at line 879 (agent has content scripts matching the four patterns, not `<all_urls>`), and the Jev model list. Also update `docs/agent/permissions.mdx`, `docs/decision-models.mdx`, `docs/settings.mdx`, the app settings pages that mention Jev models, `.kiro/specs/ai-neev-kit/design.md`, and `.kiro/specs/code-review-fixes/design.md` rows R2/R3.
8. **Decisions log**: Add new dated entries to `docs/DECISIONS.md` for the narrowed match list and the single Jev model. Keep the earlier "Jev model list" entry as history. Do not rewrite `.kiro/specs/jev-agent-failed-to-fetch/`.
9. **Project rules**: `jevDecisionModel: "jev-1.14"` appears in the project rules' settings defaults. Update it to `jev-latest` in the same change.

## Testing Strategy

### Validation Approach

First surface counterexamples on unfixed code, then verify the fix and check that unrelated behavior is unchanged. Tests use `node --test` with mocked `fetch` and no live keys.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples before the fix and confirm the root cause.

**Test Plan**: Read `agent/manifest.json` and assert the match list. Call `decideJev` with a mocked `fetch` and different stored models and assert the request body. Run on unfixed code.

**Test Cases**:
1. **Loopback match test**: Both `content_scripts[].matches` contain `http://[::1]/*` (fails on unfixed code).
2. **Default model test**: Default settings have `jevDecisionModel === "jev-latest"` (fails on unfixed code).
3. **Stale model test**: With `jevDecisionModel: "jev-1.13"`, the request body has `model: "jev-latest"` (fails on unfixed code).
4. **Model list test**: `JEV_MODELS` deep-equals `["jev-latest"]` (fails on unfixed code).
5. **Existing scope test**: `tests/agent.test.mjs` asserting `["<all_urls>"]` already fails against the current manifest.

**Expected Counterexamples**:
- `matches` lacks `http://[::1]/*`.
- The request body contains `jev-1.13` or `jev-1.14`.
- Possible causes: incomplete manifest edit, unnormalized stored value, stale default.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed code produces the expected behavior.

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  result := fixed(X)
  ASSERT (X.kind = PageLoad IMPLIES contentScriptsMatch(manifest, X.url))
     AND (X.kind = JevModelUse IMPLIES result.requestModel = "jev-latest" AND noModelSelectorRendered())
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed code produces the same result as the original.

**Pseudocode:**
```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT original(X) = fixed(X)
END FOR
```

**Testing Approach**: Property-based style checks are useful here: generate many URLs and stored model values and compare against the expected rule. The repo has no property-testing dependency (C3), so use table-driven loops with generated inputs inside `node --test`.

**Test Plan**: Observe behavior on unfixed code first for non-`[::1]` URLs and non-Jev providers, then assert it is the same after the fix.

**Test Cases**:
1. **Manifest preservation**: `host_permissions` is the nine hosts and equal between agent and reader; reader has no `content_scripts`, `webNavigation`, or `<all_urls>`.
2. **Injection preservation**: `https`, `localhost`, and `127.0.0.1` URLs still match; `all_frames`, `match_about_blank`, `run_at`, and the `MAIN` world entry are unchanged.
3. **Jev wire preservation**: Endpoint, Bearer header, body shape, score conversion, and 100,000 character limit unchanged apart from `model`.
4. **Other providers preservation**: Gemini and OpenAI decision selectors, defaults, and `jevApiKey` encryption unchanged.

### Unit Tests

- Manifest `matches` equals the four patterns on both entries.
- `JEV_MODELS`, default, and `decideJev` request body model.
- Stored `jev-1.13`, `jev-1.14`, empty, and unknown values all send `jev-latest`.
- Jev settings panel has the API key field and no Model select, and shows no stale value.

### Property-Based Tests

- For generated stored model strings, the request model is always `jev-latest`.
- For generated URLs, a match-pattern check against the four patterns accepts exactly the https, localhost, 127.0.0.1, and `[::1]` origins.
- For generated non-Jev decision settings, behavior equals the original.

### Integration Tests

- `npm run check` and the full `node --test` suite pass, including `tests/reader.test.mjs` host permission equality.
- Settings round trip: save the Jev key, reload, and confirm `jev-latest` is used.
- Docs check: `docs/` pages reference only the four patterns and `jev-latest`, and the docs checks from the project rules pass.
- Manual: load the unpacked agent and open a page on `http://[::1]:<port>/`. Also check `about:blank` frames of non-matching parents, which `bugfix.md` flags as unverified.
