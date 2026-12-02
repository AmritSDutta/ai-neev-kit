# Implementation Plan

Each phase is one pull request. A phase is done when its tasks are checked, `npm test` is green apart from failures that exist without the change, its docs are updated (requirement A7), and the phase leaves the product working with the later phases absent.

## Phase 1: shared ontology engine (`shared/ontology/`)

- [x] 1.1 Fix the contracts and the limits: the record v1 shape, the view data shape, `ONTOLOGY_LIMITS` (5 to 10 topics, 20 relations, 12,000 input characters). Write `model.js` with `validateRecord`, `urlKey`, `buildGraph`. _1.10, 1.11_
- [x] 1.2 `text.js`: `normalizeForMatch`, `splitSentences`, `findOccurrences`, `slugKey`. _1.5, 1.10_
- [x] 1.3 `read.js`: the tolerant reader for topics and questions (fences, prose around JSON, bare arrays, bullet lists, any key names, objects, trailing commas). _1.3, A9_
- [x] 1.4 `build.js`: grounding and counting, variant merging, scoring, selection of 5 to 10 with the top-up and the `short` case, glossary sentences, relations with the cue-word table, and `codeCandidates`. _1.5 to 1.9_
- [x] 1.5 `analyze.js`: the short prompt, the one call through `sendChat` with no tools, the one retry, the fallback rule (no fallback for provider or network errors), and `OntologyError`. _1.1, 1.2, 1.4, 1.9_
- [x] 1.6 `study.js`: `buildStudyPrompt`, `parseStudy` (keys attached by code), `studyQueries`, `normalizeLinks`. _1.12_
- [x] 1.7 Tests (`tests/ontology-*.test.mjs`): the table of replies for models of different strength, the 5 to 10 range, one test per cue type, folding, the fallback, determinism, non-Latin keys, tampered records, and a check that `normalizeForMatch` agrees with the reader's highlight finder on the same strings. Confirm `shared/ontology/` has no `chrome.*`, DOM, storage, clock, or randomness. _1.13, 1.14, A1, A10_
- [ ] 1.8 **Try it on real pages with more than one model.** (Only the code-only path was tried, on four pages from this repository, with no model and no network. See `docs/DECISIONS.md`. The model path is still to be tried with real keys.) Run `analyzePage` on three or four real pages with a strong model and a small one, read the output, and adjust the prompt, the folding, and the cue words. Record what was tried in `docs/DECISIONS.md`. This is the only way to learn how good the rule-based glossary and relations are. _Not verified yet_
- [x] 1.9 Docs: `docs/shared-library.mdx`, `docs/limits.mdx` (and the drift test's `LIMITS` list), `docs/DECISIONS.md`. _1.15, A7_

## Phase 2: reader Topics page

- [x] 2.1 Setting: `ontologyEnabled` default `false` in `READER_DEFAULTS`, a toggle in `reader/options.js`, a row in `docs/settings.mdx`. With it off nothing changes. _2.1_
- [x] 2.2 `reader/ontology/store.js` (IndexedDB behind the interface, replace by `urlKey`, cap of 100, ignore invalid records) and `draft.js` (`chrome.storage.session`). Check that the reader can read session storage from its own pages. _2.10, 2.3_
- [x] 2.3 `layout-static.js` and its determinism test. _2.9, 2.14_
- [x] 2.4 `interact.js`: pan, zoom, selection, node drag as `onNodeMove`, keyboard use, reduced motion. _2.8_
- [x] 2.5 `graph.js` and `view.js`: terms, glossary with search, details, saved list, Save, Delete, Clear all with confirmation, all through `textContent`. _2.6, 2.7, 2.10, 2.11_
- [x] 2.6 `ontology.html`, `ontology.js`, `ontology.css`: theme variables only, theme applied and followed. Add the page to `scripts/build.mjs`. _2.5, A4_
- [x] 2.7 Side panel: the **Analyze topics** button and its states, progress and cancel, the draft, opening the page, and the tab filter for the Topics tab. _2.2 to 2.4, 2.13_
- [x] 2.8 Settings notice about stored page-derived data. _2.12_
- [x] 2.9 Tests as in 2.14, plus updates to the existing tests that list the reader's pages or settings.
- [x] 2.10 **Screenshots.** Done in headless Chromium through Playwright with the real page script and stylesheet and a stand-in for the `chrome` APIs: contrast measured in all six themes, and `aurora`, `paper`, and `forest` (narrow window) looked at. The screenshots are session artifacts, not files in the repository. **Still to do by hand:** the side-panel button and the draft handoff inside Chrome with the extension loaded. _A4_
- [x] 2.11 Docs: `docs/reader/overview.mdx`, `side-panel.mdx`, `answers.mdx` or a new `docs/reader/topics.mdx` (with `docs/docs.json`), `USER_MANUAL_READER.md`, `docs/reader/try-it.mdx`, `docs/limits.mdx`, `docs/security.mdx`, `docs/DECISIONS.md`. _A7_

## Phase 2.1: Study (mandatory)

- [x] S.1 Study button states and the 10-term cap; **Select all** and **Clear selection** reuse the interaction layer. _S1, S2_
- [x] S.2 The model call and the web searches in parallel with `Promise.allSettled`, the budget reset, cancel. _S2, S6, S9_
- [x] S.3 Render questions (terms clickable, Copy) and links (grouped, `noopener noreferrer`, never fetched), web-search-off message, the privacy notice. _S3 to S5, S7_
- [x] S.4 Clear on opening another graph, nothing saved. _S8_
- [x] S.5 Tests as in S10.
- [x] S.6 Docs: the Topics page doc, the user manual, the demo test plan, `docs/limits.mdx`, `docs/DECISIONS.md`. _A7_
- [x] S.7 **Found while building it:** a refusal was accepted as a question (a question must now look like one), and Cancel waited for the searches to finish (it is now immediate). Both fixed with tests. _S3, S9_
- [x] S.8 **Edges.** A real run showed circles without edges: a page whose topics never share a sentence had no relation. Relations now also come from nearness (one paragraph, neighbouring paragraphs), only for topics no sentence links. See `docs/DECISIONS.md`. _1.8_

## Phase 3: `d3-force` layout (conditional)

- [ ] 3.0 **Gate.** Review phase 2 and 2.1 in Chrome on at least three real pages in all six themes. Write the verdict in `docs/DECISIONS.md`. If the static layout is good enough, close this phase as not needed and stop. _3.1_
- [ ] 3.1 Add `d3-force` (a real `npm install`, so the lockfile is correct) and update C3 everywhere named in requirement 3.2. _3.2_
- [ ] 3.2 `layout-force.js`, `layouts.js` with the fallback, and the `ontologyLayout` setting (`ALLOWED`, options control, `docs/settings.mdx`). _3.3, 3.4, 3.6_
- [ ] 3.3 Tests: the layout interface contract for both layouts, determinism, the fallback, the setting, and that only `layout-force.js` imports `d3-force`. _3.7_
- [ ] 3.4 Screenshots again in all six themes, and the docs. _A7_
