# Bugfix Requirements Document

## Introduction

When a provider answers with an HTTP error, the user sees the raw response body. For example, a busy Gemini model shows this in the chat:

```
Gemini 503 : {
  "error": {
    "code": 503,
    "message": "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
    "status": "UNAVAILABLE"
  }
}
```

The message is built in two places: `postJson` in `shared/llm/providers.js` (chat for both apps, Topics, Study, Annotate) and `requestJson` in `shared/web/http.js` (decision models, Tavily, Firecrawl, TinyFish, dictionary, math.js). Both use `` `${label} ${status} ${statusText}: ${first 300 chars of the body}` ``. Over HTTP/2 the status text is empty, which gives `Gemini 503 :`. The errors the apps write themselves, such as "Set up a language model first…", already read well.

User decisions: any clear style is fine as long as every case is handled; the Topics page keeps its status line at the top, with the formatted text (no layout change); the 1-second retry delay is too aggressive, so it becomes 2 seconds; one PR for both apps.

On the Topics page, an Annotate error (and a Study error that stops the whole run) is shown in the status line at the top of the page, next to the "Topics" heading, far from the button that was clicked.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a provider returns an HTTP error with a JSON body THEN the message shows the raw JSON, cut at 300 characters, possibly mid-word.

1.2 WHEN the response has no status text (HTTP/2) THEN the message reads `<Provider> <code> :`, with a stray space.

1.3 WHEN the error is 401, 403, 404, 429, or 5xx THEN the message does not say in plain words what happened or what to do (check the key, check the model name, wait and try again).

1.4 WHEN the body is an HTML error page (a proxy or gateway) THEN up to 300 characters of markup are shown.

1.5 WHEN Annotate or Study fails on the Topics page THEN the raw text above is shown in the status line at the top of the page.

1.6 WHEN a provider returns 429 or 503 THEN the one retry comes after 1 second, too soon for a model under high demand.

### Expected Behavior (Correct)

2.1 WHEN a provider returns an HTTP error THEN the message SHALL be one plain sentence: the provider name, what happened in plain words, and the code, followed by the provider's own message when the body has one. Example: `Gemini is busy or unavailable right now (HTTP 503). This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.`

2.2 The provider's message SHALL be read from the usual JSON shapes (`error.message`, `error` as text, `message`, `detail`, `title`), with whitespace collapsed and cut at a word boundary to about 200 characters. A body that is not JSON SHALL be used as text when it is short plain text, and SHALL be left out when it is HTML.

2.3 The plain words SHALL follow the code: 400 rejected the request; 401 rejected the API key, check it in Settings; 403 refused access, check the key and its permissions; 404 could not find the model or address, check the model name in Settings; 408 and 504 timed out; 413 the request is too large; 429 rate limit or quota reached, wait and try again; 500 and 502 had an error on its side, try again; 503 is busy or unavailable, try again in a moment; any other code: returned an error.

2.4 WHEN the request cannot be sent (network failure, refused redirect) THEN the message SHALL say so in the same style, for example `Could not reach Gemini: Failed to fetch. Check the connection and try again.` The timeout message (`<Provider> request timed out after N s.`) already reads well and stays.

2.5 WHEN Annotate or Study fails on the Topics page THEN the status line at the top SHALL show the plain message from 2.1 to 2.4, in red as today. Its place does not change.

2.6 WHEN a provider returns 429 or 503 THEN the one retry SHALL come after 2 seconds, for chat (`http.retryDelayMs`) and for web and decision calls (`webHttp.retryDelayMs`).

2.7 The tool messages that wrap these errors (dictionary, math.js) SHALL repeat the plain message whole, instead of stripping the provider name from the old format.

### Unchanged Behavior (Regression Prevention)

3.1 Every secret is still replaced by `[redacted]` before any text of the response is used.

3.2 There is still one retry, only on 429 and 503; only its delay changes (2.6).

3.3 The error still carries `status`, so the dictionary's 404 ("no definition") and math.js's 400 (its own evaluation message) still work. The OpenAI `reasoning_effort` fallback still detects that complaint in the response body.

3.4 Cancelling still gives the cancelled error, which is not shown.

3.5 Errors the apps write themselves, and the chat's red error box, are unchanged.

3.6 Tool errors go to the model in the same cleaner text. No new dependency or permission, plain JS, `textContent` only, theme CSS variables only, no `chrome.*` in `shared/`.
