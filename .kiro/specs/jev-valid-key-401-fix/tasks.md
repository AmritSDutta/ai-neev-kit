# Implementation Plan

Tests are plain `node --test` example tests with a mocked `fetch`. No property-testing library, no new dependencies, no live keys. On Windows use `npm.cmd`.

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Jev key is sent as entered, trimmed only
  - Create `tests/jev-key.test.mjs`. Mock `globalThis.fetch` to record the request and return a valid `answers.decision`.
  - Bug condition: non-empty key where the sent key differs from `trim(key)`, or a format check is applied.
  - Cases: untrimmed key `"  sk-jev-abc123\n"` expects header `Bearer sk-jev-abc123`. Keys `sk-jev-…`, `sk-glm5-…`, `something-else-123`, and a 200-character key with `.`, `_`, `-`, `=` expect the same key in the header. Each request is `POST https://jev-ai.org/api/v1/systemone/`.
  - Run on UNFIXED code. **EXPECTED OUTCOME**: the untrimmed case FAILS, which confirms the bug. The format cases are expected to pass, which confirms no hidden format check. If a format case fails, stop and re-check the root cause.
  - Do not fix the code or the test at this step. Note the counterexamples.
  - _Requirements: 1.2, 2.1, 2.2_

- [x] 2. Write preservation tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Error format, redaction, empty key
  - Add to `tests/jev-key.test.mjs`. Observe on UNFIXED code first, then assert.
  - A 401 whose body contains the key: error starts with `Jev 401`, contains `[redacted]`, never contains the key, body part is at most 300 characters.
  - Empty and whitespace key: `decisionReady` is false and `decide()` makes no `fetch` call.
  - Test connection: drive `defaultDeps.testDecision` from `shared/ui/settings.js` with an unusual key. Assert exactly one `fetch` call whose header carries the key.
  - Run on UNFIXED code. **EXPECTED OUTCOME**: all PASS.
  - _Requirements: 2.3, 2.4, 3.2, 3.3_

- [ ] 3. Fix: Jev key must be sent exactly as entered, trimmed only

  - [x] 3.1 Trim the key in `decideWithJev`
    - In `shared/decision/jev.js`, set `const key = String(settings.jevApiKey ?? "").trim();`. Use it for the `Authorization` header and for `secrets: [key]`.
    - Add a one-line comment: key formats change, the server decides. No format, prefix or length check.
    - _Bug_Condition: isBugCondition(input) where input.key is non-empty and sentAuthorizationKey(input) != trim(input.key)_
    - _Expected_Behavior: header is exactly `Bearer <trim(key)>`, Jev alone decides validity_
    - _Preservation: other providers, redaction, error format, empty key, 200 parsing, retry, timeout, `redirect: "error"` unchanged_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4_

  - [x] 3.2 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Jev key is sent as entered, trimmed only
    - Re-run the SAME tests from task 1. Do not write new ones.
    - **EXPECTED OUTCOME**: all PASS.
    - _Requirements: 2.1, 2.2_

  - [x] 3.3 Verify preservation tests still pass
    - **Property 2: Preservation** - Error format, redaction, empty key
    - Re-run the SAME tests from task 2. Also run `tests/decision-adapters.test.mjs` and `tests/decision.test.mjs`.
    - **EXPECTED OUTCOME**: all PASS.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 4. Add key hint under the Jev key field (optional, skip if it needs more than a few lines)
  - [x] 4.1 Add the hint in `shared/ui/settings.js`
    - Text: "Paste the full key. A masked key shown on the dashboard will be rejected."
    - Set with `textContent` only. No `innerHTML`, no inline `style=`. Skip if `secretField` has no hint slot and adding one is more than a few lines.
    - _Requirements: 1.1_

  - [x] 4.2 Record the hint (only if 4.1 was done)
    - Add a short entry to `docs/DECISIONS.md`: no client-side Jev key format rules, trim only, hint added.
    - Update the matching page in `docs/` (for example `docs/settings.mdx`) in the same change, and keep it listed in `docs/docs.json`. Wrap placeholders in backticks.
    - _Requirements: 2.2_

- [ ] 5. Checkpoint - Ensure all tests pass
  - Run `npm.cmd run build`, `npm.cmd test`, and `npm.cmd run check`. All must pass. Ask the user if questions arise.
