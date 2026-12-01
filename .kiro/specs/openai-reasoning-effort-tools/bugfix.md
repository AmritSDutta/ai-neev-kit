# Bugfix: OpenAI 400 on any chat turn that declares tools, for gpt-6-luna

## Reported error

```
OpenAI 400 : {
  "error": {
    "message": "Function tools with reasoning_effort are not supported for gpt-6-luna in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.",
    "type": "invalid_request_error",
    "param": "reasoning_effort",
    "code": null
  }
}
```

## Where this comes from

`shared/llm/providers.js`, `chatOpenAI`, builds the request body as:

```js
const body = { model: provider.model, messages };
if (declared.length) body.tools = toOpenAITools(declared, { nameOf });
```

Neither this codebase nor its request ever sets `reasoning_effort`. `declared.length` is non-zero on essentially every real turn: page tools, the active web search provider, the dictionary, the calculator, and the optional decision tool are all declared whenever they are configured (`shared/llm/schema.js` `TOOL_BUDGETS`), and the **Check tools** review (`agent/tool-check/run.js`) also always declares the web tools it needs. So OpenAI is applying a server-side default `reasoning_effort` to `gpt-6-luna` (the project's shipped default for `openaiModel`, `customModel`, and `decisionOpenaiModel` — `shared/data/settings.js` `DEFAULT_OPENAI_MODEL`) that is incompatible with function tools on `/v1/chat/completions`, and this codebase sends `/v1/chat/completions` unconditionally (`chatOpenAI`'s `url`).

This affects:
- Every chat turn, in both apps, where at least one tool is declared and the active LLM provider is `openai` with a model that behaves like `gpt-6-luna` (reasoning-effort default incompatible with tools on chat/completions).
- The **Check tools** review, which always declares at least the web provider's tools when it runs (and is unusable with 0 tools, since reading the standard needs them).
- It does **not** affect `shared/decision/openai.js`'s `/v1/chat/completions` fallback path, because that path never sends `tools` (it uses a JSON-schema response format instead) — confirmed by reading the file; no `tools:` key is built there.
- It does **not** affect Gemini or any other provider.

## Why "always send `reasoning_effort: 'none'`" is not safe

A fix search turned up that `reasoning_effort` support is inconsistent across OpenAI's own model lineup (for example, a documented case where a different model family rejects `none` specifically with its own 400), and `chatOpenAI` is shared by:
- the real OpenAI endpoint (`provider.id === "openai"`), and
- any OpenAI-*compatible* endpoint the user points at with `customBaseUrl` (`provider.id === "custom"`), which can be a local model server or another vendor that may not recognize `reasoning_effort` at all and could reject an unknown field, or silently ignore it with no benefit.

So the field cannot be sent unconditionally to every request, every model, and every compatible endpoint without risking a new failure elsewhere (rule C8/the project's "no guessing provider behavior" stance — see `docs/DECISIONS.md`'s existing "Not verified live" entries for OpenAI).

## Bug Analysis

### Current Behavior (Defect)
1.1 WHEN the active LLM provider is OpenAI (or an OpenAI-compatible endpoint behaving like it) AND at least one tool is declared for the turn THEN the request to `/chat/completions` omits `reasoning_effort`, and for a model whose server-side default is incompatible with function tools (reported: `gpt-6-luna`) the call fails with `OpenAI 400: ... reasoning_effort ...`, and the user sees that raw error with no actionable next step beyond what the server already says.
1.2 This reproduces on the project's own shipped default model (`DEFAULT_OPENAI_MODEL = "gpt-6-luna"`), so it is not an edge case: any fresh install that picks OpenAI as the provider and asks anything that triggers a tool (web search, the dictionary, the calculator, a page tool, or **Check tools**) hits this.

### Expected Behavior (Correct)
2.1 WHEN the request to the real OpenAI endpoint (`provider.id === "openai"`) includes `tools` THEN the system SHALL send `reasoning_effort: "none"` in the same request, so the model does not fall back to a tools-incompatible default.
2.2 WHEN the request has no declared tools THEN the system SHALL NOT send `reasoning_effort`, so a model with no opinion on it is unaffected and existing non-tool turns are byte-for-byte unchanged.
2.3 WHEN the active provider is `custom` (an OpenAI-*compatible* endpoint, not `api.openai.com`) THEN the system SHALL NOT send `reasoning_effort`, because the field's acceptance on arbitrary compatible servers is unverified and C8-style caution applies; the user can still hit a similar 400 from their own endpoint, and that is on them to configure, not something this fix should guess at.
2.4 WHEN OpenAI still answers 400 with `param: "reasoning_effort"` (for example a model that rejects `none` specifically, per the search finding above) THEN the system SHALL retry the same request once with `reasoning_effort` omitted entirely, so a model on either side of this inconsistency gets one real chance to answer. If the retry also fails, the system SHALL surface that second error as today (no infinite retry, no silent swallow).
2.5 The fix SHALL be visible in one place, close to where `body.tools` is already conditionally set, so a future reader sees both decisions together.

### Unchanged Behavior (Regression Prevention)
3.1 WHEN a turn has no declared tools THEN the request body SHALL CONTINUE TO be exactly `{ model, messages }` with no `reasoning_effort` key, for every provider.
3.2 WHEN the provider is `custom` THEN the request body SHALL CONTINUE TO never include `reasoning_effort`, with or without tools.
3.3 Gemini and the OpenAI-compatible-as-custom path SHALL CONTINUE TO be fully unaffected; nothing in `shared/decision/openai.js`'s chat-completions fallback (which never sends `tools`) SHALL change.
3.4 The 429/503 retry-once behavior, the timeout, key redaction, and the tool loop (`MAX_TOOL_STEPS`, `MAX_TOOL_CALLS_PER_STEP`) SHALL be unaffected and SHALL compose correctly with the new 400-retry (for example, a 429 that happens to also need the reasoning_effort retry is still just one extra attempt, not a cross-product of retries — the 400-retry only ever fires once per step, same as the 429/503 retry).
3.5 **Check tools** (`agent/tool-check/run.js`) SHALL CONTINUE to work unchanged from this fix's point of view: it already calls `sendChat`, so it benefits from the same fix with no code change in `agent/tool-check/`.

## Fix sketch (confirmed against the code, implementation is the next step)
In `chatOpenAI`, where `body` is built per step:
```js
const body = { model: provider.model, messages };
if (declared.length) {
  body.tools = toOpenAITools(declared, { nameOf });
  if (provider.id === "openai") body.reasoning_effort = "none";
}
```
And around the existing `postJson` call for this one request, catch a 400 whose body's `error.param === "reasoning_effort"` (or whose message matches `/reasoning_effort/i`, since some error bodies may omit `param`), and retry exactly once with that key stripped from `body`. This mirrors the existing shape of the OpenAI decision adapter's own 400-triggered one-time fallback retry in `shared/decision/openai.js` (`decideWithOpenAI`'s `/decisions` → chat-completions fallback on 404/405, and its json_schema → json_object fallback on 400), so the pattern is already established in this codebase rather than invented fresh.

## Tests to write first (exploration), per the project's bugfix convention
- A fake `fetch` that returns the reported 400 body for a `gpt-6-luna`-style request with `tools` and no `reasoning_effort`, run against the **unfixed** code: confirms the bug reproduces exactly as reported.
- `provider.id === "openai"` with declared tools → request body includes `reasoning_effort: "none"`.
- `provider.id === "openai"` with no declared tools → request body has no `reasoning_effort` key (byte-for-byte unchanged from today).
- `provider.id === "custom"` with declared tools → request body has no `reasoning_effort` key.
- A 400 with `error.param === "reasoning_effort"` → the call retries once with the key stripped, and succeeds on the retry with that model's actual response.
- A 400 with an unrelated `param` (or no reasoning_effort mention) → no retry; the original error is thrown as today.
- The retry happens at most once per tool-loop step (not once per whole turn), and composes with the existing 429/503 retry without multiplying attempts unexpectedly.
- Gemini and `shared/decision/openai.js` tests are unaffected (regression check, no change expected).
