# ai-neev-kit

One shared AI library and two Chrome MV3 extensions (`agent` and `reader`). See `PLAN.md` for the full build requirements and `docs/` for the documentation site.

## Status

| Milestone | State |
| --- | --- |
| 0. Repository skeleton and build tooling | Done |
| 1. Encrypted vault and settings store | Done: `shared/data/crypto.js`, `shared/data/settings.js` |
| 2 to 11 | Not started |

## Milestone 1 notes

- API keys are encrypted with AES-GCM-256 (non-extractable key in IndexedDB) before they reach `chrome.storage.local`.
- Default Gemini model: `gemini-3.8-flash`. Default OpenAI and OpenAI-compatible model: `gpt-6-luna`. Model lists and other open choices are in `DECISIONS.md`.

## Commands

```text
npm install
npm run build
npm test
npm run check
```

## License

MIT
