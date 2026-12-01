# Requirements Document

## Introduction

When Tavily is the selected web search provider and its API key is empty, web search runs in Tavily keyless mode instead of being disabled. Keyless requests use the same endpoint and response schema as keyed requests, and are free and rate-limited. Firecrawl and TinyFish keep requiring a key.

## Glossary

- **Registry**: The module `shared/web/registry.js`, which decides which web search provider is active.
- **Tavily_Client**: The module `shared/web/tavily.js`, which sends requests to the Tavily search API.
- **Settings_UI**: The settings page in `shared/ui/settings.js`.
- **Keyless_Mode**: Sending a Tavily request with the header `X-Tavily-Access-Mode: keyless` and no `Authorization` header.
- **Web_Search_Enabled**: The setting `webSearchEnabled` being `true`.
- **Tavily_Key**: The setting `tavilyApiKey`, trimmed of whitespace.

## Requirements

### Requirement 1: Activate Tavily without a key

**User Story:** As a user, I want Tavily search to work when I have not entered a key, so that I can use web search without signing up.

#### Acceptance Criteria

1. WHILE Web_Search_Enabled and `webSearchProvider` is `tavily`, THE Registry SHALL return Tavily as the active web integration regardless of whether the Tavily_Key is empty.
2. WHILE Web_Search_Enabled and `webSearchProvider` is `tavily` and the Tavily_Key is empty, THE Registry SHALL declare the tool `builtin_tavily_search`.
3. IF Web_Search_Enabled is not `true`, THEN THE Registry SHALL return no active web integration for Tavily.
4. IF the Firecrawl or TinyFish key is empty, THEN THE Registry SHALL return no active web integration for that provider.

### Requirement 2: Choose the auth header

**User Story:** As a user, I want Tavily to use my key when I have one, so that I get my keyed limits.

#### Acceptance Criteria

1. WHEN the Tavily_Key is empty, THE Tavily_Client SHALL send the header `X-Tavily-Access-Mode: keyless` and no `Authorization` header.
2. WHEN the Tavily_Key is not empty, THE Tavily_Client SHALL send the header `Authorization: Bearer <Tavily_Key>` and no `X-Tavily-Access-Mode` header.
3. IF Tavily rejects a non-empty Tavily_Key with status 401, THEN THE Tavily_Client SHALL report the error `Tavily 401 ...` without retrying in Keyless_Mode.

### Requirement 3: Report rate limits

**User Story:** As a user, I want to see Tavily's rate-limit message, so that I know why a keyless search failed.

#### Acceptance Criteria

1. IF a keyless request still returns status 429 after the existing single retry, THEN THE Tavily_Client SHALL throw an error in the format `Tavily 429 <statusText>: <first 300 characters of the response body>`.

### Requirement 4: Test connection without a key

**User Story:** As a user, I want "Test connection" to work for Tavily without a key, so that I can check keyless mode.

#### Acceptance Criteria

1. WHEN a connection test runs for Tavily with an empty Tavily_Key, THE Tavily_Client SHALL send one keyless search request and return `ok: true` on a successful response.
2. WHILE Tavily is selected, THE Settings_UI SHALL enable the "Test connection" button regardless of whether the Tavily_Key is empty.

### Requirement 5: Show keyless status in settings

**User Story:** As a user, I want the settings page to say that the key is optional, so that I know keyless mode is in use.

#### Acceptance Criteria

1. THE Settings_UI SHALL show the hint "Optional. Leave empty to use Tavily keyless mode (free, rate-limited)." under the Tavily key field.
2. WHILE Tavily is selected and the Tavily_Key is empty, THE Settings_UI SHALL show the status badge `keyless` with class `badge ok`.
3. WHILE Firecrawl or TinyFish is selected and its key is empty, THE Settings_UI SHALL show the status badge `not configured`.

### Requirement 6: Keep project docs in sync

**User Story:** As a maintainer, I want the docs to match the behavior, so that readers are not told a key is required.

#### Acceptance Criteria

1. THE project SHALL state in the steering rules and `docs/PLAN.md` that `activeWebIntegration` requires a non-empty key for every provider except Tavily.
2. THE project SHALL record a "Tavily keyless mode" entry in `docs/DECISIONS.md`.
3. THE project SHALL state in `docs/web-research.mdx`, `docs/settings.mdx`, `docs/agent/settings.mdx`, and `docs/reader/settings.mdx` that the Tavily key is optional.
