# ai-neev-kit

One shared AI library and two Chrome MV3 extensions (`agent` and `reader`). See `PLAN.md` for the full build requirements and `docs/` for the documentation site.

## Status

| Milestone | State |
| --- | --- |
| 0. Repository skeleton and build tooling | Done |
| 1. Encrypted vault and settings store | Done: `shared/data/crypto.js`, `shared/data/settings.js` |
| 2. Shared LLM layer | Done: `shared/llm/schema.js`, `prompt.js`, `providers.js` |
| 3 to 11 | Not started |

## Milestone 1 notes

- API keys are encrypted with AES-GCM-256 (non-extractable key in IndexedDB) before they reach `chrome.storage.local`.
- Default Gemini model: `gemini-3.8-flash`. Default OpenAI and OpenAI-compatible model: `gpt-6-luna`. Model lists and other open choices are in `DECISIONS.md`.

## Milestone 2 notes

- `sendChat` supports Gemini and OpenAI-compatible endpoints, with a tool loop of at most 8 steps, 32,000-character tool results, a 30 s timeout and one retry on 429 or 503.
- At most 20 tools and 40,000 characters of declarations are sent to a model.

## Commands

```text
npm install
npm run build
npm test
npm run check
```

## License

MIT
