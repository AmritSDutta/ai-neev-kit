# Bugfix Requirements Document

## Introduction

Settings → Test connection reports `Jev (decision model): Failed · 5475 ms · Jev 401 : {"error":{"message":"Invalid API key provided. Use the full key that starts with "sk-jev-" ...`, although the user says the key is valid. Jev key formats change over time (`sk-glm5-`, `sk-jev-`, and later ones), so the extension must not judge a key by its shape. It must send the stored key as the user entered it and let the Jev server decide.

Code review findings (no code changed in this spec):

- There is no static format check on the Jev key. `shared/decision/jev.js:52-66` passes `settings.jevApiKey` straight into `Authorization: Bearer ${key}`. `decisionReady` (`shared/decision/index.js:15-18`) only tests for non-empty. Save validation (`shared/ui/settings.js:~340-360`) checks only base URLs and `maxWebResults`.
- The 401 text comes from the Jev server (the request took 5475 ms), so a request was sent and the server rejected the value it received.
- The only alteration on the path is `trim()` in `toStored` (`shared/ui/settings.js:~365`). The vault round-trip (`shared/data/crypto.js:78-104`) is lossless, and the key field is a plain `<input type="password">` with no masking.
- Hypothesis: a decrypt failure returns `""` (`crypto.js:101`), which would disable the test rather than send a bad key, so it does not explain this 401. The remaining causes are outside the code read so far: the pasted value is not the full key (the server message says the dashboard shows a masked key), or the stored key differs from the one the user believes is saved. The fix must prove what is sent and must not add client-side format rules.
- Gap: no test asserts that an unusual key (any prefix, length, characters) reaches Jev byte-for-byte, and the 401 message is cut at 300 characters, which hides the part of the server message that says how to send the key.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a Jev key is tested in Settings and Jev answers 401 THEN the system shows a truncated server message (cut at 300 characters, with an empty status text: `Jev 401 :`) that does not tell the user whether the key sent was the one they entered.

1.2 WHEN the Jev key has a format the user did not expect to be wrong (new or changed prefix) THEN the system has no guaranteed, tested rule that the key is sent unchanged, so a format-based check or rewrite could be added or already be hiding in the path without any test catching it.

### Expected Behavior (Correct)

2.1 WHEN a Jev request is made THEN the system SHALL send the saved key as `Authorization: Bearer <key>` to `POST https://jev-ai.org/api/v1/systemone/`, changed only by trimming surrounding whitespace, and SHALL let the Jev server decide whether it is valid.

2.2 WHEN the Jev key has any prefix, length, or character set (including `sk-jev-`, `sk-glm5-`, or a future format) THEN the system SHALL NOT reject, warn about, or rewrite it based on its format, at save time, test time, or send time.

2.3 WHEN Test connection runs for Jev THEN the system SHALL use the key currently in the form field (saved or not) and SHALL send a real request to Jev for the check, with no local pre-check deciding the result.

2.4 WHEN Jev returns a non-2xx response THEN the system SHALL show the server's own message using the existing error format `Jev <status> <statusText>: <first 300 chars>` with the key replaced by `[redacted]`.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN Gemini, OpenAI, OpenAI-compatible, Tavily, Firecrawl, or TinyFish requests are made THEN the system SHALL CONTINUE TO use their current auth headers and endpoints unchanged.

3.2 WHEN any error, log, or result is produced THEN the system SHALL CONTINUE TO keep API keys out of URLs, errors, and logs, replacing them with `[redacted]`.

3.3 WHEN the Jev key is empty or whitespace THEN the system SHALL CONTINUE TO treat the decision model as not configured (`decisionReady` false) and send no request.

3.4 WHEN Jev answers 200 with a valid `answers.decision` THEN the system SHALL CONTINUE TO parse the typed result, and the 429/503 single retry, 30 s timeout, and `redirect: "error"` behavior SHALL stay as they are.

## Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type JevRequest  // X.key = key as entered in the form
  OUTPUT: boolean

  RETURN X.key IS non-empty
         AND sentAuthorizationKey(X) != trim(X.key)   // key altered or format-checked before reaching Jev
END FUNCTION

// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  result ← decideWithJev'(X)
  ASSERT sentAuthorizationKey(result) = trim(X.key) AND no_format_check_applied(result)
END FOR

// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F(X) = F'(X)
END FOR
```
