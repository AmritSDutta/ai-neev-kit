# Bugfix Requirements Document

## Introduction

Two things are out of step with the intended design.

1. The agent extension's content scripts were scoped too broadly (`<all_urls>`, which also matches `http` and `file` pages). The user has already narrowed both `content_scripts[].matches` in `agent/manifest.json` to `https://*/*`, `http://localhost/*`, and `http://127.0.0.1/*`. The intended list also includes `http://[::1]/*`, which is still missing. Tests and documentation still describe `<all_urls>`.
2. TypeSafe's Jev integration offers three models (`jev-1.13`, `jev-1.14`, `jev-latest`) in `JEV_MODELS` and a model selector, and defaults `jevDecisionModel` to `jev-1.14`. TypeSafe's SDK lists only `jev-latest` (its default); `jev-1.13` and `jev-1.14` are unconfirmed IDs (docs/DECISIONS.md, Jev section). `jev-latest` should be the only Jev model.

Open question: the user supplied the intent ("latest model only") but not the literal ID. This document assumes `jev-latest`, based on the TypeSafe SDK default recorded in docs/DECISIONS.md. Confirm before design. Related question: whether `http://[::1]/*` is wanted, since the target list included it.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the agent manifest's content scripts are matched against a page on the IPv6 loopback host (`http://[::1]:<port>/`) THEN the system does not inject the content scripts, because `http://[::1]/*` is missing from both `content_scripts[].matches`.

1.2 WHEN tests (`tests/agent.test.mjs`, `tests/scripts.test.mjs`) and documentation (`docs/PLAN.md` content-script and E2E-6 sections, `docs/agent/permissions.mdx`, `.kiro/specs/ai-neev-kit/design.md`, `.kiro/specs/code-review-fixes/design.md` rows R2/R3) describe the agent's content script scope THEN they state `<all_urls>`, which disagrees with `agent/manifest.json`. `tests/agent.test.mjs` asserts `matches` equals `["<all_urls>"]` and fails against the current manifest. `docs/DECISIONS.md` has no entry for the change.

1.3 WHEN the user opens the Jev settings panel THEN the system shows a Model select listing `jev-1.13`, `jev-1.14`, and `jev-latest`, so older, unconfirmed IDs can be chosen.

1.4 WHEN settings are created with defaults, or a Jev decision is requested without a stored choice THEN the system uses `jevDecisionModel: "jev-1.14"` and sends that ID to `POST https://api.typesafe.ai/v1/systemone`.

1.5 WHEN a stored `jevDecisionModel` is an older value (for example `jev-1.13` or `jev-1.14`), or any value other than the latest THEN the system keeps it and sends it to TypeSafe, and the settings select adds it as an option so it is not lost.

### Expected Behavior (Correct)

2.1 WHEN a page is on `http://[::1]` (any port) THEN the system SHALL inject both agent content scripts, by adding `http://[::1]/*` to both `content_scripts[].matches` in `agent/manifest.json`, alongside `https://*/*`, `http://localhost/*`, and `http://127.0.0.1/*`.

2.2 WHEN the agent's content script scope is described in tests, `docs/PLAN.md`, `docs/agent/permissions.mdx`, `.kiro/specs/ai-neev-kit/design.md`, and `.kiro/specs/code-review-fixes/design.md` THEN the system SHALL state the same four match patterns as the manifest. `tests/agent.test.mjs` and `tests/scripts.test.mjs` SHALL assert the narrowed list, and `docs/DECISIONS.md` SHALL gain a new dated entry for this change without rewriting earlier entries. The historical spec `.kiro/specs/jev-agent-failed-to-fetch/` SHALL NOT be rewritten.

2.3 WHEN the user opens the Jev settings panel THEN the system SHALL NOT show a Jev model selector. The Jev panel SHALL show the API key field, and the model SHALL be fixed to `jev-latest`.

2.4 WHEN settings are created with defaults, or a Jev decision is requested THEN the system SHALL use `jev-latest` as the only Jev model: `JEV_MODELS` SHALL contain only `jev-latest`, the default `jevDecisionModel` SHALL be `jev-latest`, and the request body SHALL send `model: "jev-latest"`.

2.5 WHEN a stored `jevDecisionModel` holds an older or unknown value THEN the system SHALL send `jev-latest` instead, and SHALL NOT surface the stale value in the UI.

2.6 WHEN the Jev model changes THEN the system SHALL update `docs/decision-models.mdx`, `docs/PLAN.md`, `docs/DECISIONS.md` (new entry; the earlier "Jev model list" entry stays as history), `docs/settings.mdx` and the app settings pages where they mention Jev models, and the tests that use `jev-1.14` (`tests/decision-adapters.test.mjs`, `tests/jev-key.test.mjs`), in the same change.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a page is served over `https` THEN the system SHALL CONTINUE TO inject the agent content scripts in all frames, with `match_about_blank`, `run_at: "document_start"`, and the `MAIN`-world script unchanged.

3.2 WHEN a page is on `http://localhost` or `http://127.0.0.1` (any port) THEN the system SHALL CONTINUE TO receive the content scripts.

3.3 WHEN the agent manifest is read THEN the system SHALL CONTINUE TO declare `host_permissions` as the nine fixed API hosts, and SHALL CONTINUE TO have equal `host_permissions` in the agent and reader manifests (`tests/reader.test.mjs`).

3.4 WHEN the reader manifest is read THEN the system SHALL CONTINUE TO have no `content_scripts`, no `webNavigation`, and no `<all_urls>`.

3.5 WHEN a Jev request is sent THEN the system SHALL CONTINUE TO use `POST https://api.typesafe.ai/v1/systemone` with `Authorization: Bearer <key>`, the same body shape, typed results, the 0-based to 1-based score conversion, and the 100,000 character `state` limit.

3.6 WHEN the Gemini or OpenAI decision providers, `decisionProvider` values (`none`, `jev`, `gemini`, `openai`), or `jevApiKey` encryption are used THEN the system SHALL CONTINUE TO behave as before. Their model selectors and settings are unaffected.

## Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type Event (page load in agent | Jev settings or request)
  OUTPUT: boolean

  RETURN (X.kind = PageLoad AND X.url.origin = "http://[::1]")
      OR (X.kind = JevModelUse AND X.model != "jev-latest")
END FUNCTION

// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  result <- F'(X)
  ASSERT (X.kind = PageLoad  IMPLIES content scripts injected)
     AND (X.kind = JevModelUse IMPLIES result.model = "jev-latest" AND no selector offers another model)
END FOR

// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F(X) = F'(X)
END FOR
```

Unverified: real-browser behavior for frames, `about:blank`, and iframes under the narrowed match list; the code review should confirm the `<all_urls>` to four-pattern change does not drop injection into `about:blank` frames of non-matching parents.
