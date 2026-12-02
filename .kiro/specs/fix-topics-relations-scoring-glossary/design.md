# Design

## Root causes

1. `shared/ontology/build.js` `buildRelations` creates relations from text position (levels 1 to 4). Text position is a proxy for meaning, and it only gets weaker as the level rises. `reader/ontology/links.js` and the `Links` select expose the proxy instead of fixing it.
2. `reader/ontology/study.js` `runStudy` stops at `parseStudy`. The decision component (`shared/decision/index.js`, `decide`, `decisionReady`) is not used by Topics at all.
3. `buildTopicsPrompt` in `shared/ontology/analyze.js` asks for "the most important topics" without saying what is not one. Boilerplate in the page text (a table of contents) is frequent and, being in the text, is grounded and kept.

## 1. Relations from the model

**Prompt (`analyze.js`).** One call, still small. The reply shape:

```json
{"topics": ["session", "cookie"], "relations": [{"from": "session", "to": "cookie", "type": "uses"}]}
```

The prompt adds: relate topics the way they are related in general, not only where the page says so; use only these types (`is-a`, `part-of`, `causes`, `uses`, `related-to`); use the topic names exactly as listed; at most 45 relations; skip navigation, menus, tables of contents and other page furniture (requirement 2.9, a nudge only).

**Reading (`read.js`).** A new `readRelations(text)` next to `readTopics`. Tolerant like the rest: it accepts a `relations` list of objects with `from`/`to`/`type` (also `source`/`target`, `a`/`b`, `relation`), returns plain strings, never throws, and returns `[]` for anything else.

**Building (`build.js`).** `buildRecord` takes `relations` (the model's proposals, may be empty) next to `candidates`.

- `resolveProposals(proposals, kept, page)`: map each end to a kept topic by normalized label or variant. Drop unresolved ends, self relations, and duplicate pairs (first wins). Unknown type becomes `related-to`.
- For each pair, `sentenceFor(a, b, page)` finds the first page sentence that mentions both. If found: `origin: "page"`, `evidence` is the sentence, type is the cue-word type when `typeFromCue` finds one, otherwise the model's type, `weight` is the number of such sentences. If not found: `origin: "general"`, `evidence: ""`, `weight: 0`.
- Order: `page` before `general`, then weight, then by name. Cap at `ONTOLOGY_LIMITS.maxRelations` (45, unchanged).
- Code mode (no usable model reply): `proposals` is built from every pair that shares a sentence, typed by cue words, all `page`. This reuses the existing level 1 code. Levels 2 to 4 and the `section` counter in `preparePage` are deleted.

`analyzePage` passes `readRelations(reply.text)` through. A model that returns topics but no relations gives a valid graph with no edges (3.4). The retry rule is unchanged: it depends on topics only.

**Record version 3 (`model.js`).** `RECORD_VERSION = 3`. A relation has `from, to, type, origin, evidence, weight`. Validation by version:

| Version | Relation keys | Notes |
| --- | --- | --- |
| 1 | `from, to, type, evidence, weight` | reads as `page` |
| 2 | v1 plus `level` (1 to 4) | level 1 reads as `page`, level 2 to 4 is not shown |
| 3 | `from, to, type, origin, evidence, weight` | `origin` is `page` or `general`; `evidence` is 1 to `maxEvidenceChars` for `page`, and `""` for `general` |

`RELATION_LEVELS`, `RELATION_KEYS_V2` stay for reading v2 only. `buildGraph` returns edges with `origin` and drops v2 relations at level 2 to 4. `degree` and `top` are computed from the edges that remain.

Judgment call: a saved v2 graph loses its nearness edges when opened. The alternative is to show them as `page`, which keeps the meaningless edges the user complained about. Saved data on disk is not rewritten; re-analyzing replaces it.

**View.**

- `graph.js`: edge classes become `edge edge-<type> edge-origin-<origin>`. `createGraphView` loses `maxLevel` and `setMaxLevel`. `.edge-origin-general` gets the lighter opacity (the old 0.65, one CSS rule).
- `view.js`: details name the origin ("On this page" with the sentence, or "General knowledge, not stated on this page."). The "hidden by the Links control" notes and messages go. The "no relation found" note stays.
- `ontology.html`/`ontology.css`/`ontology.js`: remove the Links label and select, `links.js`, the level state and handler, `.edge-level-*`, `.edge-hidden`, `.links-label`, `#link-level`. The legend entry becomes "lighter: general knowledge, not on this page".
- `study.js` (shared) `buildStudyPrompt`: relations among the selected topics, `page` first, at most `maxRelationLines`. A `general` line has no evidence, so it reads `- A uses B (general)`.

Tests that change on purpose: `ontology-build` (levels, section, nearness), `ontology-links` (deleted), `ontology-model-study` (v3, tamper cases for `origin`), `ontology-store` (v1 and v2 still open), `ontology-analyze` (relations in the reply, none in the reply), `ontology-study` (details, no Links control), `docs-drift` and `docs/limits.mdx` if a limit changes.

## 2. Scoring questions with the decision model

New `shared/ontology/score.js` (pure, no `chrome.*`):

- `SCORE_TIERS = ["poor", "fair", "good", "excellent"]`.
- `buildScoreState(record, keys, question)`: one string of graph data only: the selected topics with definitions, the relations among them (`A uses B (general)`), and `Question: …`. Cut to `MAX_JEV_STATE_CHARS`. No page text and no source URL.
- `scoreQuestion({ settings, state, decide })` calls `decide({ settings, state, question: { type: "score", instructions, tiers: SCORE_TIERS } })` and returns `{ value, tier }` where `value` is the 1-based number the decision component returns (`normalizeLlmAnswer`). `instructions`: "Rate how relevant and clear this question is for studying these topics."

`reader/ontology/study.js` `runStudy` gains `decision = defaultDecision` (`{ isReady: decisionReady, decide }`, replaceable in tests) and an `onScores` callback. Flow:

1. The questions task finishes as today, and the result is shown at once.
2. If `decision.isReady(settings)`, each question is scored with `Promise.allSettled`, at most 8 calls, with the same `signal`. As each finishes it is reported to the view, so the page does not wait for the slowest.
3. The final result has `scores: { off: true } | { items: (null | {value, tier})[], failed: number, error?: string }`. All failed gives `error` (first message). Some failed gives `failed` count.

`view.js` `renderStudy`: each question shows a small badge `good (3/4)` with `textContent`. All failed: one muted line "Scoring failed: <error>. The questions are shown unscored." Some failed: "N questions could not be scored." Not configured: nothing. Cancel resets the section as before and ignores late scores.

Privacy: `reader/ontology.html` Study notice and `docs/security.mdx` say that, with a decision model set, the topics, definitions, relations and each question go to the decision provider; the page does not.

## 3. Glossary

Only prompt text (2.9). The glossary is built from kept topics, so the best place is where topics are named. No filter is added: the user asked not to try hard, and a phrase list would be English-only and would never end. If "Table of contents" still appears in real runs, the next step is a small generic rule (a topic whose only mentions are in a list of short link-like lines), to be decided from a real example.

## Docs note (2.10)

`docs/shared-library.mdx` and `docs/DECISIONS.md` get: "The five relation types are a fixed list for now. As the system is used and a need appears, the list can become configurable so the code stays generic." Reason: the types drive the cue words, the line styles and the legend, so a configurable list would touch all three; there is no evidence yet that five are wrong.

## Risks and what is not verified

- The model may invent relations. They are only labelled and drawn lighter, and the evidence-less ones say so. Code checks ends and types, not truth.
- A model may ignore the "no page furniture" nudge.
- A model may return the relations in an unexpected shape. `readRelations` is tolerant, and a miss gives a graph with no edges, not an error.
- Scoring makes up to 8 extra decision calls per Study click. The decision provider may cost money or rate-limit. Failures are shown, not hidden.
- The real model, the real decision providers, and the extension in Chrome cannot be run here.
