# Gemini Decision Model 404 Fix Design

## Overview

`gemini-decision-1` only answers through Google's dedicated Decisions API (`POST /v1beta/decisions`), not `:generateContent`. `shared/decision/gemini.js` is rewritten to call that endpoint, with a request/response shape modeled directly on `shared/decision/jev.js`'s existing `noul`/`choice`/`score` convention, since TypeSafe's Jev API already solves the same "questions map in, answers map out" problem for the same three question types.

## What is confirmed, and what is modeled on an existing pattern instead

Sourcing for a brand-new API (announced 2026-11-11) was harder than usual: most third-party writeups return snippets describing the API in prose, but full-page fetches of the primary docs and most secondary sources returned HTTP 403 during this investigation. Two pieces are independently confirmed:

- **Request shape** (from a documented third-party client's contract, and the owner's own working curl example): `{ model, input, questions: { <key>: <typed question> } }`, where `questions` can hold 1 to 1,000 entries, each keyed `[A-Za-z0-9_-]{1,64}`.
- **`noul` (yes/no) response shape** (from a live example response the owner provided): `{ "answers": { "<key>": { "type": "noul", "noul": 0.99, "confidence": 0.99 } }, "usage": {...} }`.

Not independently confirmed: the exact field names for `choice` and `score` answers. For those two, this fix follows this project's own already-established convention for the identical concept — TypeSafe's Jev adapter (`shared/decision/jev.js`) and OpenAI's own Decisions API adapter (`shared/decision/openai.js`) both already use `choice`/`score`/`probabilities` as the answer field names for these same three question types, so the Gemini adapter mirrors that rather than inventing a different, unverified guess. If Gemini's real `choice`/`score` response turns out to use different field names, only `shared/decision/gemini.js`'s `parseAnswer` function for those two branches needs correcting — the request shape and the `yes_no`/`noul` branch are confirmed and should not need to change.

## Implementation

`shared/decision/gemini.js`, in full, now mirrors `shared/decision/jev.js`'s structure:

- `DECISIONS_URL = "https://generativelanguage.googleapis.com/v1beta/decisions"` (fixed; there is no reader-style custom-base-URL concept for Gemini).
- `mapQuestion(question)`: `yes_no` → `{ type: "noul", instructions? }`; `choice` → `{ type: "choice", instructions?, criteria: { value: description } }`; `score` → `{ type: "score", instructions?, criteria: tiers }`.
- `parseAnswer(question, answer)`: `noul` → `value = noul >= 0.5` (same 0.5 cutoff Jev and OpenAI's predicate type both already use); `choice` → `value = answer.choice`, validated against the options, with `probabilities` passed through for recognized option values; `score` → 0-indexed `answer.score` plus 1 (this app counts tiers from 1), with a `legend` built the same way Jev's does.
- `decideWithGemini({ settings, state, question })`: validates `state` against `MAX_JEV_STATE_CHARS` (unchanged limit, now actually enforced the same way Jev enforces it, since both share the same request/response shape), builds the body, sends it with the `x-goog-api-key` header (unchanged — this part of the old adapter was already correct and is kept), and returns `{ model, ...parseAnswer(...) }`.

`toGeminiSchema` (from `shared/llm/schema.js`) is no longer imported by this file — it is still used by Gemini **chat** (a separate function, `chatGemini` in `shared/llm/providers.js`), which is unaffected by this fix and still calls `:generateContent` correctly, since chat models are not retired from that endpoint.

## What this does not change

- Jev and OpenAI's decision adapters: unchanged, already correct, used as the pattern this fix follows.
- Gemini **chat** (`chatGemini`): unaffected. Confirmed by reading `shared/llm/providers.js` — a separate function, separate model list (`GEMINI_MODELS`, not `GEMINI_DECISION_MODELS`), separate endpoint call, no shared code path with `decideWithGemini`.
- `GEMINI_DECISION_MODELS`'s value (`["gemini-decision-1"]`): unchanged. The model ID itself was correct; only the endpoint and request/response shape used to call it were wrong.

## Tests

`tests/decision-adapters.test.mjs`'s three Gemini tests were rewritten from the old `:generateContent`/JSON-schema mock shape to the new Decisions API shape, following the same structure as the adjacent Jev tests in the same file (request mapping, threshold, choice/score, malformed-answer rejection). `tests/decision.test.mjs`'s shared `gemini()` mock helper and its call sites were updated to the new answer shape. `tests/jev-key.test.mjs`'s "Test connection asks every decision provider the same yes/no sky question" test (which already used `decisionGeminiModel: "gemini-decision-1"`, the exact reported bug scenario) had its mocked Gemini reply updated to match. `tests/hermetic-e2e.test.mjs`'s E2E-3 decision-models test had its Gemini URL constant and mocked route body updated the same way. Full suite: 728/730 pass; the 2 failures are the same pre-existing, sandbox-only ones as before this change (`esbuild`/`dist/` unavailable here), no regressions.
