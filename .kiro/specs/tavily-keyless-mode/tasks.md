# Implementation Plan: Tavily Keyless Mode

## Overview

Tavily runs without a key by sending `X-Tavily-Access-Mode: keyless`. The change touches `shared/web/registry.js`, `shared/web/tavily.js`, the settings UI, and a few docs. Tests are example tests with the existing mocked `fetch`, run with `node --test`. No new dependencies.

## Tasks

- [x] 1. Registry and Tavily client
  - [x] 1.1 Make the Tavily key optional in `shared/web/registry.js`
    - Add `keyOptional: true` to the Tavily entry in `WEB_INTEGRATIONS`.
    - In `activeWebIntegration`, return an integration with `keyOptional` once `webSearchEnabled === true` and it is the selected provider. Other providers still need a non-empty key.
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x] 1.2 Choose the auth header in `shared/web/tavily.js`
    - Add `authHeaders(settings)`: `Authorization: Bearer <key>` when the trimmed key is non-empty, else `X-Tavily-Access-Mode: keyless`. Never send both or an empty Bearer.
    - Use it in `search()`. Make `isConfigured` return `true`. Remove the "API key is not configured" check in `execute` and the "API key is missing" branch in `testConnection`.
    - Leave 401 and 429 handling as is (no fallback to keyless).
    - _Requirements: 2.1, 2.2, 2.3, 3.1, 4.1_

  - [x] 1.3 Update `tests/registry.test.mjs`
    - Replace the case at line 35 that expects no tools for Tavily with an empty key. Tavily with an empty key declares `builtin_tavily_search`.
    - Firecrawl and TinyFish with an empty key declare nothing. Tavily with `webSearchEnabled: false` declares nothing.
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [ ]* 1.4 Add tests to `tests/tavily.test.mjs`
    - Empty key: request has `X-Tavily-Access-Mode: keyless` and no `Authorization`.
    - Key set: request has `Authorization: Bearer <key>` and no keyless header.
    - A 429 reply with a text body gives `Tavily 429 ...: <body>`. A 401 with a key set gives `Tavily 401 ...` and makes no second request in keyless mode.
    - `testConnection` with no key makes one request and returns `ok: true`.
    - _Requirements: 2.1, 2.2, 2.3, 3.1, 4.1_

- [x] 2. Settings UI
  - [x] 2.1 Update `shared/ui/settings.js`
    - Add the hint "Optional. Leave empty to use Tavily keyless mode (free, rate-limited)." under the Tavily key field.
    - Show badge `keyless` (class `badge ok`) for a selected `keyOptional` provider with an empty key. Firecrawl and TinyFish keep `not configured`.
    - Enable `webTest` whenever `activeWebIntegration` returns a provider.
    - _Requirements: 4.2, 5.1, 5.2, 5.3_

  - [ ]* 2.2 Add settings UI tests with the existing fake DOM in `tests/`
    - Hint text exists. Badge reads `keyless` for Tavily with an empty key and `not configured` for Firecrawl with an empty key. Test connection is enabled for Tavily with no key.
    - _Requirements: 4.2, 5.1, 5.2, 5.3_

- [x] 3. Docs and rules
  - [x] 3.1 Sync steering, plan, decisions, and docs
    - `.kiro/steering/*` project rules and `docs/PLAN.md`: `activeWebIntegration` needs a non-empty key for every provider except Tavily.
    - `docs/DECISIONS.md`: add "Tavily keyless mode" (only one auth header, no fallback from an invalid key, not tried against the live API).
    - `docs/web-research.mdx`, `docs/settings.mdx`, `docs/agent/settings.mdx`, `docs/reader/settings.mdx`: the Tavily key is optional, with the hint and the `keyless` badge. Edit `README.md` only if it says every provider needs a key.
    - _Requirements: 6.1, 6.2, 6.3_

- [x] 4. Final checkpoint - Ensure all tests pass
  - Run `npm.cmd run build`, `npm.cmd test`, and `npm.cmd run check`. Ensure all pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP.
- Task 1.3 is not optional because the old test at line 35 fails after task 1.1.
- The design has no Correctness Properties section that needs generated inputs, so there are no property-based test tasks.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "3.1"] },
    { "id": 1, "tasks": ["1.3", "1.4", "2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["4"] }
  ]
}
```
