# Bugfix: Gemini decision model 404s on `gemini-decision-1`, in both apps

## Reported problem

Settings → Test connection for the Gemini decision model reports:

```
Gemini (decision model): Failed · 204 ms · Gemini 404 : { "error": { "code": 404, "message": "models/gemini-decision-1 is not found for API version v1beta, or is not supported for generateContent. Call ModelService.ListModels to see the list of available models and their supported methods.", "status": "NOT_FOUND" } }
```

The owner reports this fails for both the agent and the reader, which is expected: the decision-model code is shared between them (`shared/decision/gemini.js`), with no app-specific branch.

## What was checked, and what it rules out

`decideWithGemini` (`shared/decision/gemini.js`, before this fix) always called `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`, where `<model>` is `settings.decisionGeminiModel`. `GEMINI_DECISION_MODELS` (`shared/data/settings.js`) has exactly one entry, `gemini-decision-1`, and it is the default — so every install with Gemini selected as the decision provider sends this exact request on the first Test connection. This is not app-specific (both apps call the same shared adapter) and not a key or quota problem (the error is `404 NOT_FOUND` naming the model/method combination itself, not `401`/`403`/`429`).

`GEMINI_DECISION_MODELS`'s own comment in `shared/data/settings.js` already flagged this as unverified: *"Supplied by the maintainer and tested by hand by the maintainer (reported 2026-12-01); not checked against provider documentation."* `docs/DECISIONS.md`'s original "Gemini decision model is `gemini-decision-1`" entry says the same: *"The request goes to `.../models/gemini-decision-1:generateContent`, so Test connection will show whether Google accepts it."* Test connection did show that, and the answer is no.

## Root cause

`gemini-decision-1` (Google, released 2026-11-11) is a real model, but it does not support `:generateContent` at all. It only answers through a separate, dedicated endpoint, Google's own Decisions API: `POST https://generativelanguage.googleapis.com/v1beta/decisions`, with a request/response shape unrelated to chat completion (zero output tokens, typed yes/no, choice, and rubric-score questions). Source: [Google's Decisions API announcement](https://blog.google/innovation-and-ai/technology/developers-tools/gemini-decisions-api/).

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN Test connection is run for the Gemini decision model, from either app, with any valid Gemini API key THEN the request fails with `Gemini 404 ... is not supported for generateContent`, instead of returning an answer.

### Expected Behavior (Correct)

2.1 WHEN Test connection is run for the Gemini decision model, with a valid key THEN the request SHALL reach Google's Decisions API and return a real answer (success or a server-reported error), not a 404 caused by calling the wrong endpoint.
2.2 The agent and the reader SHALL behave identically, since the underlying code path is shared and has no app-specific branch.

### Fix

3.1 `shared/decision/gemini.js` now sends `POST https://generativelanguage.googleapis.com/v1beta/decisions` with body `{ model, input, questions: { decision } }`, reading the answer from `{ answers: { decision }, usage }`. The question-type mapping (`yes_no`→`noul`, `choice`→`choice` with a `criteria` map, `score`→`score` with `criteria` as the tiers) mirrors `shared/decision/jev.js` exactly, since TypeSafe's Jev API already uses this same questions/answers shape and convention.
3.2 The `noul` (yes/no) request and response shapes are independently confirmed against a live example response the owner provided (`{ answers: { <key>: { type: "noul", noul: 0.99, confidence: 0.99 } }, usage: {...} }`) and a third-party client's documented request contract. `choice` and `score` are not independently confirmed against Gemini's own docs; see `design.md` for the full reasoning and what would need correcting if they turn out to differ.

### Unchanged Behavior (Regression Prevention)

4.1 WHEN this bug is fixed THEN Jev's and OpenAI's decision-model behavior, the agent's and reader's other features, and every other network call SHALL CONTINUE to work exactly as before.
4.2 Gemini **chat** (`shared/llm/providers.js`, `chatGemini`) is unaffected: it is a separate function that already calls `:generateContent` for chat models (`GEMINI_MODELS`), not the decision model (`GEMINI_DECISION_MODELS`), and this fix does not touch it.
