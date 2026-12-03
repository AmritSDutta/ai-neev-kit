# Tasks

- [x] 1. Pure helpers in `shared/web/http.js`: `providerReason` reads the provider's reason from the body, `httpErrorMessage` maps the code to plain words and builds the sentence, `httpError` keeps `status` and `body`, `unreachableMessage` for a request that cannot be sent (2.1 to 2.4).
- [x] 2. `postJson` (chat) and `requestJson` (web, decision, dictionary, math.js) use them; retry delay 2 seconds in both (2.6, 3.1 to 3.3).
- [x] 3. math.js reads `err.body`; the OpenAI `reasoning_effort` fallback looks in `err.body`; dictionary and math.js repeat the message whole (2.7, 3.3).
- [x] 4. Topics page: no change needed; Annotate and Study already show `err.message` in the top status line in red (2.5).
- [x] 5. Tests: `tests/http-errors.test.mjs` (each code, each body shape, HTML and empty bodies, cutting, no stray space, unreachable); existing message tests updated.
- [x] 6. Docs: limits, decision models, web research, troubleshooting, steering; DECISIONS.
- [x] 7. `npm test`, PR, wait for CI.
