# Requirements: Dictionary tool

## Introduction

Add a shared built-in tool, `builtin_define_word`, that looks up an English word's meaning with the Free Dictionary API (`GET https://api.dictionaryapi.dev/api/v2/entries/en/<word>`, no key). Both apps offer it to the language model. The API's response is large (audio links, per-sound licenses, empty lists), so the tool returns only what the model needs. When a word is not found or the lookup fails, the tool tells the model to use the web search tool instead.

## Requirements

1. The tool SHALL be named `builtin_define_word`, take `{ word }`, and be read-only (no approval). It SHALL be offered in both apps on every turn. It needs no key and no setting.
2. `word` SHALL be 1 to 64 characters after trimming, made of letters, spaces, hyphens, and apostrophes. It SHALL be lowercased and URL-encoded. Anything else SHALL be refused before any request with `Dictionary: give one English word or short phrase (letters, spaces, hyphens, apostrophes; at most 64 characters).`
3. The result SHALL keep only: `word`, `phonetic` (the first non-empty phonetic text), and `meanings`, each with `part_of_speech`, up to 3 `definitions` (`definition`, plus `example` when present), and up to 5 `synonyms` and 5 `antonyms` gathered from the meaning and its definitions, with no empty lists. At most 6 meanings. Plus `source` (the first source URL) and `license` (its name). Audio, per-sound licenses, and source URLs of sounds SHALL be dropped. Several entries for one word SHALL be merged in order.
4. Every text field SHALL be capped (definitions and examples 500 characters, words 64), and the whole result SHALL stay well under the tool-result limit.
5. WHEN the word is not found (HTTP 404, or a response with no meanings) THEN the tool SHALL fail with: `No dictionary entry for "<word>". Use <search tool> to look up its meaning instead.` when a web search tool is active, naming it (for example `builtin_tavily_search`), and otherwise `No dictionary entry for "<word>". Web search is off, so tell the user the word was not found and answer from what you know only if you are sure.`
6. WHEN the lookup fails for another reason (timeout, HTTP error, invalid JSON) THEN the tool SHALL fail with `The dictionary lookup failed (<reason>).` followed by the same web search advice.
7. Each turn SHALL allow at most 10 dictionary lookups. Over that: `Dictionary lookup limit reached for this turn (10).`
8. The request SHALL use the shared HTTP helper: 30 s timeout covering the body, one retry on 429 or 503, no redirects.
9. Both apps' instructions SHALL tell the model to use `builtin_define_word` for word meanings and to fall back to web search when it fails. Tool cards SHALL show `built-in` (agent) or `dictionary` (reader) and `read-only`.
10. Reader: add the host permission `https://api.dictionaryapi.dev/*`. Agent: none needed (`<all_urls>`).
