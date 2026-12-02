# Tasks

- [ ] 1. Engine: relations from the model
  - [ ] 1.1 `read.js`: `readRelations` (tolerant, strings only). Tests with several reply shapes and junk.
  - [ ] 1.2 `build.js`: `resolveProposals`, `sentenceFor`, origin `page`/`general`, code-mode sentence relations, delete levels and `section`. Cap 45.
  - [ ] 1.3 `analyze.js`: new prompt (relations, general knowledge, no page furniture), pass relations through, retry unchanged.
  - [ ] 1.4 `model.js`: version 3, `origin`, v1/v2 reading, `buildGraph` drops v2 level 2 to 4. Tamper tests.
  - [ ] 1.5 `study.js` (shared): relation lines for the Study prompt with `general` lines.
- [ ] 2. Page: drop the Links control
  - [ ] 2.1 Delete `reader/ontology/links.js` and its test. Remove the select, label, level state, handler, `edge-level-*`, `edge-hidden`.
  - [ ] 2.2 `graph.js`, `view.js`, `ontology.css`, legend: `edge-origin-general` lighter, origin text in Details.
- [ ] 3. Scoring in one request
  - [ ] 3.1 `shared/decision`: `decideMany` and the three batch adapters (Jev, Gemini, OpenAI with no chat fallback). Tests with fake `requestJson`: order, missing answer, refusal, 404 on OpenAI, one HTTP request in every case.
  - [ ] 3.2 `shared/ontology/score.js`: tiers, `buildScoreState` (graph data only, with the date line), `buildScoreQuestions`, `rankQuestions`.
  - [ ] 3.3 `reader/ontology/study.js` `runStudy`: injectable decision, one request, outcomes (off, error, partial, ranked), cancel.
  - [ ] 3.4 `view.js` and the Study notice: score badge, ranked order, failure lines, privacy text.
- [ ] 3b. Date line on the three prompts (`analyze.js`, `shared/ontology/study.js`, scoring state). Relation types in the topics prompt come from `RELATION_TYPES`.
- [ ] 4. Tests for 1 to 3 (updated on purpose: build, model-study, store, analyze, study, links removed).
- [ ] 5. Docs: `shared-library`, `reader/topics`, `reader/try-it`, `limits` if needed, `security`, `USER_MANUAL_READER.md`, `DECISIONS.md` (with the fixed-types note), earlier specs.
- [ ] 6. Verify in headless Chromium (2.11), run `npm test` (only the 5 known sandbox failures allowed), commit, push, open the PR with the assumptions listed in `bugfix.md`.
