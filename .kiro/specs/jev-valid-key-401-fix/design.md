# Jev Valid Key 401 Bugfix Design

## Overview

Settings → Test connection reports `Jev 401` for a key the user says is valid. Code review found no format check anywhere on the Jev key path. `decideWithJev` in `shared/decision/jev.js` puts `settings.jevApiKey` into `Authorization: Bearer ${key}` as is, and the 401 text comes from the Jev server. The only alteration is `trim()` in `toStored` (`shared/ui/settings.js`), which runs on save. The test path may pass form values that were not trimmed.

The fix is small and does not add client-side key rules:

1. `jev.js` trims the key itself, so the sent key always equals `trim(stored key)`, whichever caller supplied the settings.
2. Example tests with a mocked `fetch` pin the contract: any key format reaches Jev unchanged apart from trimming, and nothing rejects it by shape.
3. A short hint is added to the Jev key field, so a user who pasted a masked dashboard key can see the likely cause. This is one string, no logic.

No new dependencies. No property-testing library. Tests use `node --test`.

## Glossary

- **Bug_Condition (C)**: A non-empty Jev key where the key sent in the `Authorization` header differs from `trim(key)`, or where a format check is applied before the request.
- **Property (P)**: The header carries exactly `Bearer <trim(key)>` and the Jev server alone decides validity.
- **Preservation**: Behavior of other providers, redaction, the error format, empty-key handling, retry, timeout and `redirect: "error"`, all unchanged.
- **decideWithJev**: Function in `shared/decision/jev.js` that sends the Jev request and parses `answers.decision`.
- **requestJson**: Helper in `shared/web/http.js` that sends the request, retries once on 429/503, redacts secrets, and formats errors as `<Provider> <status> <statusText>: <first 300 chars>`.
- **decisionReady**: Function in `shared/decision/index.js` that returns false when the provider key is empty.

## Bug Details

### Bug Condition

The bug is that the extension has no guaranteed, tested rule that the key sent to Jev is the key the user entered. The sent key may differ from `trim(key)` (for example, untrimmed whitespace from an unsaved form value), or a format rule could be added later without any test catching it. Key formats change over time (`sk-glm5-`, `sk-jev-`, others), so format rules would be wrong.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type JevRequest   // input.key = key as entered in the form
  OUTPUT: boolean

  RETURN input.key IS non-empty
         AND ( sentAuthorizationKey(input) != trim(input.key)
               OR formatCheckApplied(input.key) )
END FUNCTION
```

### Examples

- Key `sk-jev-abc123` saved, then tested: expected header `Bearer sk-jev-abc123`. Same today, but no test proves it.
- Key `sk-glm5-xyz` or `something-else-123`: expected header carries it unchanged and Jev decides. No local rejection.
- Unsaved form value `"  sk-jev-abc123\n"`: expected header `Bearer sk-jev-abc123`. Today the untrimmed value can reach the header.
- Jev answers 401 with a long message: expected error `Jev 401 <statusText>: <first 300 chars>` with the key shown as `[redacted]`. This is the existing format and stays as is.
- Empty or whitespace key: expected no request, `decisionReady` false.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Gemini, OpenAI, OpenAI-compatible, Tavily, Firecrawl and TinyFish keep their auth headers and endpoints.
- API keys never appear in URLs, errors or logs. They are replaced by `[redacted]`.
- Empty or whitespace Jev key means the decision model is not configured and no request is sent.
- A 200 response with valid `answers.decision` parses as before. The 429/503 single retry, 30 s timeout and `redirect: "error"` stay.
- Error format `Jev <status> <statusText>: <first 300 chars>` stays. The 300-character cut is kept, because the project error format fixes it (see `docs/PLAN.md` and the project rules).

**Scope:**
All inputs where the key already equals its trimmed form and no format check is applied behave the same before and after. This includes:
- Keys with no surrounding whitespace, of any prefix, length or character set
- Every other provider's requests
- Settings save, which already trims in `toStored`

## Hypothesized Root Cause

1. **Wrong or partial key value**: The pasted value is not the full key (the Jev message says the dashboard shows a masked key), or the stored key differs from the one the user believes is saved. This is outside the code and the most likely cause of the 401 itself. The fix cannot change it, so it adds a hint.
2. **Untrimmed value on the test path**: `toStored` trims only on save. If Test connection passes raw form values, a pasted trailing newline or space reaches the header. The trim in `jev.js` closes this regardless of caller.
3. **Missing test coverage**: Nothing asserts byte-for-byte delivery of unusual keys, so a regression or a hidden rewrite would pass unnoticed.
4. **Ruled out**: Format check (none exists), vault round-trip (lossless), decrypt failure (returns `""`, which disables the test rather than sending a bad key).

## Correctness Properties

Property 1: Bug Condition - Jev key is sent as entered, trimmed only

_For any_ non-empty Jev key where the bug condition holds (isBugCondition returns true), the fixed `decideWithJev` SHALL send `Authorization: Bearer <trim(key)>` to `POST https://jev-ai.org/api/v1/systemone/`, with no format check, rewrite or rejection, and SHALL surface a non-2xx response as `Jev <status> <statusText>: <first 300 chars>` with the key replaced by `[redacted]`.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

Property 2: Preservation - Everything else is unchanged

_For any_ input where the bug condition does NOT hold (isBugCondition returns false), the fixed code SHALL produce the same result as the original code, preserving other providers' requests, key redaction, empty-key handling, response parsing, retry, timeout and redirect behavior.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

## Fix Implementation

### Changes Required

**File**: `shared/decision/jev.js`

**Function**: `decideWithJev`

**Specific Changes**:
1. **Defensive trim**: `const key = String(settings.jevApiKey ?? "").trim();`. The trimmed value is used for the header and for `secrets: [key]`, so redaction matches what was sent.
2. No format check, no prefix check, no length check. Add a one-line comment saying key formats change and the server decides.

**File**: `shared/ui/settings.js`

**Specific Changes**:
3. **Key hint (optional, cheap)**: Under the Jev key field, add the text "Paste the full key. A masked key shown on the dashboard will be rejected." Set through `textContent`, no inline style. Skip if `secretField` has no existing hint slot and adding one needs more than a few lines; the hint is not required for the fix.

Test connection already goes through `decide()` and `decideWithJev` with the form's settings, so it sends a real request. No change needed there. The tests prove it.

**File**: `tests/jev-key.test.mjs` (new)

4. Example tests, described in the next section.

## Testing Strategy

### Validation Approach

Surface the gap on unfixed code first, then confirm the fix and preservation. Tests mock `globalThis.fetch` and never use live keys. Run with `npm.cmd test` on Windows (or `node --test tests/jev-key.test.mjs`).

### Exploratory Bug Condition Checking

**Goal**: Confirm that only the untrimmed case fails today, and that format-varied keys already pass. This confirms or refutes the root cause list above.

**Test Plan**: Call `decideWithJev` with a mocked `fetch` that records the request and returns a valid `answers.decision`. Run on the UNFIXED code.

**Test Cases**:
1. **Untrimmed key**: `"  sk-jev-abc123\n"` should produce `Bearer sk-jev-abc123` (will fail on unfixed code)
2. **Prefix variety**: `sk-jev-…`, `sk-glm5-…`, `something-else-123` each arrive unchanged (expected to pass already, confirms there is no format check)
3. **Odd characters**: a key with `.`, `_`, `-`, `=` and 200 characters arrives unchanged (expected to pass already)

**Expected Counterexamples**:
- Case 1 sends the whitespace in the header (or `fetch` rejects the header value).
- If cases 2 and 3 fail, there is a hidden rewrite and the root cause must be re-hypothesized.

### Fix Checking

**Goal**: For all keys where the bug condition holds, the fixed function sends the trimmed key.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := decideWithJev_fixed(input)
  ASSERT recordedHeader(result) = "Bearer " + trim(input.key)
END FOR
```

### Preservation Checking

**Goal**: For all inputs where the bug condition does not hold, behavior matches the original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT originalFunction(input) = fixedFunction(input)
END FOR
```

**Testing Approach**: Existing suites (`tests/decision-adapters.test.mjs`, `tests/decision.test.mjs`) already cover the unchanged paths. They must still pass. Add only the cases below.

**Test Cases**:
1. **Redaction**: a 401 whose body contains the key yields an error with `[redacted]` and not the key.
2. **Error format**: a 401 yields `Jev 401 <statusText>: ` followed by at most 300 characters of body.
3. **Empty key**: `decisionReady` is false for `""` and `"   "`, and no `fetch` call happens through `decide()`.

### Unit Tests

- Header equals `Bearer <trim(key)>` for the three prefix styles and the odd-character key (URL is `https://jev-ai.org/api/v1/systemone/`, method POST).
- Whitespace around the key is removed from the header.
- 401 with the key in the body: error contains `[redacted]`, not the key.
- Empty and whitespace key: not ready, no request.

### Property-Based Tests

None. The user prefers a small design, and a handful of example keys covers the contract. No property-testing library is added.

### Integration Tests

- Drive `defaultDeps.testDecision` from `shared/ui/settings.js` with a mocked `fetch` and an unusual key. Assert one real request was made and the header carries the key, which proves no local pre-check decides the Test connection result (Requirement 2.3).
