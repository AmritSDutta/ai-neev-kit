# OpenAI reasoning_effort / function tools 400 — Bugfix Design

## Overview

`chatOpenAI` in `shared/llm/providers.js` builds the body `{ model, messages }` and adds `tools` whenever `declared.length > 0`, but never sets `reasoning_effort`. For the project's own default OpenAI model (`gpt-6-luna`, `DEFAULT_OPENAI_MODEL` in `shared/data/settings.js`), OpenAI's `/v1/chat/completions` applies a server-side `reasoning_effort` default that is incompatible with function tools, so any turn that declares at least one tool fails with the reported 400. Almost every real turn declares a tool (page tools, the active web provider, the dictionary, the calculator, the optional decision tool, and **Check tools**'s own review request), so this is not an edge case for OpenAI users on the default model.

The fix is small and matches a pattern already in this codebase (`shared/decision/openai.js`'s existing 400/404/405-triggered one-time fallback retries):

1. When the active provider is the real OpenAI endpoint (`provider.id === "openai"`) and tools are declared, add `reasoning_effort: "none"` to the body, per OpenAI's own error message.
2. If OpenAI still answers 400 naming `reasoning_effort`, retry the same step once with that key removed, so a model that rejects `none` specifically (a documented inconsistency across OpenAI's model lineup) still gets a real answer.
3. Never send `reasoning_effort` for `provider.id === "custom"` (user-supplied OpenAI-*compatible* endpoints), because its acceptance there is unverified and this codebase already treats custom endpoints cautiously (C8).

No new dependency. No client-side model allowlist or reasoning-effort setting is added — the project's existing position is that OpenAI/custom model fields are free text and the server decides validity (`docs/settings.mdx`).

## Glossary

- **Bug_Condition (C)**: An OpenAI request (`provider.id === "openai"`) with `declared.length > 0` whose body omits `reasoning_effort`, sent to a model whose default reasoning effort is incompatible with function tools on `/v1/chat/completions`.
- **Property (P1)**: WHEN tools are declared and the provider is the real OpenAI endpoint, the body SHALL include `reasoning_effort: "none"`.
- **Property (P2)**: WHEN the resulting 400 names `reasoning_effort`, the system SHALL retry that one request once, with `reasoning_effort` absent from the body, and use whichever response comes back (success or a second, final error).
- **Preservation**: No change to the body when there are no declared tools; no change for `provider.id === "custom"` ever; no change to Gemini; no change to `shared/decision/openai.js`; no change to the existing 429/503 retry, timeout, or key redaction; no change to the tool loop.
- **chatOpenAI**: Function in `shared/llm/providers.js` that runs the OpenAI/compatible chat turn and its tool loop.
- **postJson**: Helper in the same file that sends one request with a timeout and the existing 429/503 one-time retry.

## Bug Details

### Bug Condition

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type OpenAiChatRequest   // input.providerId, input.declaredTools, input.body
  OUTPUT: boolean

  RETURN input.providerId == "openai"
         AND input.declaredTools.length > 0
         AND NOT ("reasoning_effort" IN input.body)
END FUNCTION
```

This is exactly today's `chatOpenAI` for `provider.id === "openai"` whenever `declared.length > 0` — true on essentially every real chat turn and on every **Check tools** review.

### Expected Behavior

**Formal Specification:**
```
FUNCTION buildOpenAiBody(providerId, model, messages, declaredTools, nameOf)
  OUTPUT: object

  LET body = { model: model, messages: messages }
  IF declaredTools.length > 0 THEN
    body.tools = toOpenAITools(declaredTools, nameOf)
    IF providerId == "openai" THEN
      body.reasoning_effort = "none"
    END IF
  END IF
  RETURN body
END FUNCTION

FUNCTION sendWithReasoningEffortRetry(requestFn, body)
  // requestFn(body) sends the request and returns the parsed response or throws a labeled HTTP error
  TRY
    RETURN requestFn(body)
  CATCH err
    IF err.status == 400 AND mentionsReasoningEffort(err) AND "reasoning_effort" IN body THEN
      LET retryBody = copy of body WITHOUT key "reasoning_effort"
      RETURN requestFn(retryBody)   // not caught again: a second failure propagates as-is
    END IF
    RETHROW err
  END TRY
END FUNCTION

FUNCTION mentionsReasoningEffort(err)
  RETURN err.param == "reasoning_effort" OR /reasoning_effort/i.test(err.message)
END FUNCTION
```

`sendWithReasoningEffortRetry` wraps only the one `postJson` call already made per tool-loop step inside `chatOpenAI`; it does not add a new outer retry loop and does not interact with the existing 429/503 retry inside `postJson` (that retry is already resolved, successfully or not, before `sendWithReasoningEffortRetry` sees a result or error).

### Preservation Specification

**Critical implementation note:** the implementing agent must open `shared/llm/providers.js` and `shared/decision/openai.js` and re-verify every claim below against the current code before changing anything, exactly as this exploration already did once.

```
FOR ALL requests r:
  IF r.declaredTools.length == 0 THEN
    buildOpenAiBody(...) body SHALL NOT contain "reasoning_effort", for any providerId
  IF r.providerId == "custom" THEN
    buildOpenAiBody(...) body SHALL NOT contain "reasoning_effort", regardless of declaredTools
  IF r.providerId == "gemini" THEN
    this fix SHALL NOT be reachable at all (different function, geminiRequest)
  shared/decision/openai.js's chat-completions fallback SHALL NOT change (it never sets `tools`, so Property P1's condition never triggers there; confirmed by the absence of a `tools:` key in that file)
  the existing 429/503 one-time retry in `postJson` SHALL be unaffected by, and SHALL compose correctly with (not multiply with), the new 400-retry
  key redaction, the 30 s timeout, `redirect: "error"`, and the tool loop's MAX_TOOL_STEPS / MAX_TOOL_CALLS_PER_STEP SHALL be unchanged
```

## Code Changes (sketch; confirm the current file shape before editing)

In `shared/llm/providers.js`, inside `chatOpenAI`'s per-step loop, where `body` is currently built:
```js
const body = { model: provider.model, messages };
if (declared.length) {
  body.tools = toOpenAITools(declared, { nameOf });
  if (provider.id === "openai") body.reasoning_effort = "none";
}
```
and the existing `const data = await postJson({ ... body ... })` call is wrapped so that on a 400 whose parsed error identifies `reasoning_effort` (the error thrown by `postJson`/`requestJson`-style helpers already carries `.status`; whether it carries a structured `.param` or only the formatted message text must be checked against the current `postJson`/error-construction code before deciding which signal to match on), the same request is retried exactly once with `reasoning_effort` deleted from `body`.

## Tests (write first, against unfixed code, per project convention)

1. **Bug reproduction**: fake `fetch` returns the reported 400 body for `provider.id: "openai"`, one declared tool, no `reasoning_effort` in the sent body → on **unfixed** code, confirm the 400 propagates as `OpenAI 400 ...reasoning_effort...` (pins the bug).
2. **P1, tools + openai → reasoning_effort: "none" is sent.**
3. **P1 negative, no tools + openai → no `reasoning_effort` key, body otherwise identical to today.**
4. **P1 negative, tools + custom → no `reasoning_effort` key.**
5. **P2, first response 400 naming reasoning_effort → exactly one retry, body of the retry has `reasoning_effort` removed and is otherwise identical, and the retry's successful response is returned.**
6. **P2 negative, first response 400 on an unrelated param → no retry, original error thrown, unchanged from today.**
7. **P2 negative, first response succeeds → no retry attempted at all (only one fetch call).**
8. **Composition with existing retry**: a 429 then a 400-reasoning_effort (or vice versa, whichever order the implementation can produce) still results in at most the expected number of attempts (2, not 3+), and the final success/failure is correct.
9. **Regression**: existing `tests/providers.test.mjs` OpenAI suite and `tests/decision-adapters.test.mjs` / wherever `shared/decision/openai.js` is tested, run unchanged and pass.
10. **Check tools unaffected in code**: `agent/tool-check/run.js` needs no change; a test confirms its call into `sendChat` still works once the above is fixed (no new test logic specific to tool-check beyond what already exists, since the fix is transparent to callers).
