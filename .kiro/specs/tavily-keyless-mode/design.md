# Design Document: Tavily Keyless Mode

## Overview

When Tavily is the selected web search provider and its API key is empty, search still works in Tavily's [keyless mode](https://docs.tavily.com/documentation/keyless). The request goes to the same `POST https://api.tavily.com/search` with the header `X-Tavily-Access-Mode: keyless` and no `Authorization` header. Response schema is identical to the keyed one. Keyless is free and rate-limited.

The change is small: one rule in `shared/web/registry.js`, one header choice in `shared/web/tavily.js`, one hint in the settings UI, and text updates. Firecrawl and TinyFish still require keys. Web search must still be enabled (`webSearchEnabled === true`) and Tavily selected.

Notation: JavaScript (the repo's language).

## Architecture

```mermaid
graph TD
    S["settings: webSearchEnabled, webSearchProvider = tavily"] --> R["activeWebIntegration (registry.js)"]
    R -->|"key set, or Tavily"| T["tavily.execute / search (tavily.js)"]
    T -->|"key set"| B["Authorization: Bearer key"]
    T -->|"key empty"| K["X-Tavily-Access-Mode: keyless"]
    B --> H["requestJson (http.js)"]
    K --> H
    H --> A["api.tavily.com/search"]
```

No new modules, settings keys, permissions, or dependencies. `https://api.tavily.com/*` is already in both manifests.

## Components and Interfaces

### `shared/web/registry.js`: `activeWebIntegration(settings)`

A new optional flag on the integration entry says whether the key is optional.

```javascript
export const WEB_INTEGRATIONS = [
  { id: "tavily", label: "Tavily", apiKeyKey: "tavilyApiKey", keyOptional: true, module: tavily },
  { id: "firecrawl", label: "Firecrawl", apiKeyKey: "firecrawlApiKey", module: firecrawl },
  { id: "tinyfish", label: "TinyFish", apiKeyKey: "tinyfishApiKey", module: tinyfish },
];

export function activeWebIntegration(settings) {
  if (settings?.webSearchEnabled !== true) return null;
  const integration = WEB_INTEGRATIONS.find((i) => i.id === settings.webSearchProvider);
  if (!integration) return null;
  if (integration.keyOptional) return integration;
  return String(settings[integration.apiKeyKey] || "").trim() ? integration : null;
}
```

`getWebTools`, `executeWebTool`, the budget, and the egress guard need no change: they all go through `activeWebIntegration`. Both apps' `buildTools` / `buildReaderTools` also use `getWebTools`, so Tavily's tool is declared in keyless mode with no further edits.

### `shared/web/tavily.js`

```javascript
const KEYLESS_HEADERS = { "X-Tavily-Access-Mode": "keyless" };

function authHeaders(settings) {
  const key = String(settings.tavilyApiKey || "").trim();
  return key ? { Authorization: `Bearer ${key}` } : KEYLESS_HEADERS;
}
```

- `search()` uses `headers: authHeaders(settings)` and `secrets: [key]` (an empty key is ignored by `redact`).
- `module.isConfigured` returns `true`, because Tavily can always run. The "API key is not configured" check in `execute` and the "API key is missing" branch in `testConnection` are removed.
- Rule: a request never carries both headers, and never an empty Bearer.

### Errors and rate limits

No new code. `requestJson` already retries once on 429/503, then throws `Tavily <status> <statusText>: <first 300 chars of body>`. In keyless mode Tavily's rate-limit reply is natural-language text in the body, so it reaches the model inside that error message and the model can tell the user. Nothing is rewritten or hidden. No key exists in keyless mode, so redaction has nothing to remove.

### `shared/ui/settings.js`

- `secretField("tavilyApiKey", "API key")` gets a hint under the Tavily panel: "Optional. Leave empty to use Tavily keyless mode (free, rate-limited)."
- The status badge for a selected optional-key provider shows `keyless` (class `badge ok`) instead of `not configured` when the key is empty. A provider without `keyOptional` is unchanged.
- `webTest` is enabled whenever `activeWebIntegration` returns a provider, so with Tavily selected it is now enabled with no key. "Test connection" then runs one search keyless. The "Choose a provider and enter its key." message stays for Firecrawl and TinyFish.

## Data Models

No changes. `tavilyApiKey` stays an optional encrypted string, default `""`.

## Error Handling

| Condition | Behavior |
| --- | --- |
| Tavily selected, no key | Tool declared; request is keyless |
| Keyless rate limit (429 after one retry) | Error `Tavily 429 ...: <Tavily's instructions>` goes to the model |
| Key set but invalid | Unchanged: `Tavily 401 ...` (no fallback to keyless, so a typo is visible) |
| Web search disabled, or provider `none` | Unchanged: no tools |

## Testing Strategy

A few example tests with the existing mocked `fetch` (`tests/web-helpers.mjs`). No new libraries.

- `tests/registry.test.mjs`: the existing case that expects no tools for Tavily with `tavilyApiKey: ""` (line 35) is replaced. New expectations: Tavily with empty key declares `builtin_tavily_search`; Firecrawl and TinyFish with empty key still declare nothing; Tavily with `webSearchEnabled: false` still declares nothing.
- `tests/tavily.test.mjs`:
  - empty key: request has `X-Tavily-Access-Mode: keyless` and no `Authorization`;
  - key set: request has `Authorization: Bearer <key>` and no keyless header;
  - a 429 reply with a text body surfaces in the error message;
  - `testConnection` with no key makes a request and returns `ok: true` (it used to return "API key is missing.").
- `tests/hermetic-e2e.test.mjs` and `tests/agent.test.mjs` / `tests/reader.test.mjs`: no change expected. Run them to confirm.
- Settings UI (fake DOM in `tests/`): the Tavily hint text exists, and the badge reads `keyless` for an empty Tavily key.

## Correctness Properties

### Property 1: One auth mode per request

*For any* Tavily settings, a request carries exactly one of `Authorization: Bearer <key>` or `X-Tavily-Access-Mode: keyless`, never both, never an empty Bearer.

**Validates: Requirements 2.1, 2.2**

### Property 2: Keyless only for selected Tavily

*For any* settings, `activeWebIntegration` returns Tavily with an empty key only when `webSearchEnabled === true` and `webSearchProvider === "tavily"`.

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 3: Other providers still need keys

*For any* settings, Firecrawl and TinyFish with an empty key are never active.

**Validates: Requirements 1.4**

These are checked by the example tests above, not by generated inputs.

## Security Considerations

- Keyless sends no credential, so there is nothing new to leak. The request still goes over https to the fixed Tavily URL, with the same timeout, retry, and size caps.
- The Tavily data flow is unchanged in kind: the search query goes to Tavily. The disclosure text already says tool data may reach the web service you select.
- Search tools remain ungated by the egress guard, as before.

## Docs and Text to Update

Same change, short edits only:

- `.kiro/steering/*` rule text (project rules, "Web provider rules"): `activeWebIntegration` requires a non-empty key except Tavily, which runs keyless with an empty key.
- `docs/PLAN.md`: the matching rule in the web provider section.
- `docs/DECISIONS.md`: new entry "Tavily keyless mode", with the header-only-one choice, no fallback from an invalid key, and that keyless has not been tried against the live API.
- `docs/web-research.mdx`: Tavily needs no key; keyless is rate-limited.
- `docs/settings.mdx`, `docs/agent/settings.mdx`, `docs/reader/settings.mdx`: the Tavily key is optional, with the hint and the `keyless` badge.
- `README.md`: only if it states that every web provider needs a key.
