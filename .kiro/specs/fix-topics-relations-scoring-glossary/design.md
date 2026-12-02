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

The prompt adds: relate topics the way they are related in general, not only where the page says so; use only these types, listed from `RELATION_TYPES` (`RELATION_TYPES.join(", ")`), so no type name is typed into the prompt by hand; use the topic names exactly as listed; at most 45 relations; skip navigation, menus, tables of contents and other page furniture (requirement 2.9, a nudge only).

**Reading (`read.js`).** A new `readRelations(text)` next to `readTopics`. Tolerant like the rest: it accepts a `relations` list of objects with `from`/`to`/`type` (also `source`/`target`, `a`/`b`, `relation`), returns plain strings, never throws, and returns `[]` for anything else.

**Building (`build.js`).** `buildRecord` takes `relations` (the model's proposals, may be empty) next to `candidates`.

- `resolveProposals(proposals, kept, page)`: map each end to a kept topic by normalized label or variant. Drop unresolved ends, self relations, and duplicate pairs (first wins). Unknown type becomes `related-to`.
- For each pair, `sentenceFor(a, b, page)` finds the first page sentence that mentions both. If found: `origin: "page"`, `evidence` is the sentence, type is the cue-word type when `typeFromCue` finds one, otherwise the model's type, `weight` is the number of such sentences. If not found: `origin: "general"`, `evidence: ""`, `weight: 0`.
- Order: `page` before `general`, then weight, then by name. Cap at `ONTOLOGY_LIMITS.maxRelations` (45, unchanged).
- Code mode (no usable model reply): `proposals` is built from every pair that shares a sentence, typed by cue words, all `page`. This reuses the existing level 1 code. Levels 2 to 4 and the `section` counter in `preparePage` are deleted.

`analyzePage` passes `readRelations(reply.text)` through. A model that returns topics but no relations gives a valid graph with no edges (3.4). The retry rule is unchanged: it depends on topics only.

**Record version 3 (`model.js`).** `RECORD_VERSION = 3` and it is the only version `validateRecord` accepts. Nothing is released, so there is no reading of older records and no migration. A relation has `from, to, type, origin, evidence, weight`. `origin` is `page` or `general`. `evidence` is 1 to `maxEvidenceChars` for `page` and `""` for `general`. `RELATION_LEVELS` and `RELATION_KEYS_V2` are deleted. `buildGraph` returns edges with `origin`.

**View.**

- `graph.js`: edge classes become `edge edge-<type> edge-origin-<origin>`. `createGraphView` loses `maxLevel` and `setMaxLevel`. `.edge-origin-general` gets the lighter opacity (the old 0.65, one CSS rule).
- `view.js`: details name the origin ("On this page" with the sentence, or "General knowledge, not stated on this page."). The "hidden by the Links control" notes and messages go. The "no relation found" note stays.
- `ontology.html`/`ontology.css`/`ontology.js`: remove the Links label and select, `links.js`, the level state and handler, `.edge-level-*`, `.edge-hidden`, `.links-label`, `#link-level`. The legend entry becomes "lighter: general knowledge, not on this page".
- `study.js` (shared) `buildStudyPrompt`: relations among the selected topics, `page` first, at most `maxRelationLines`. A `general` line has no evidence, so it reads `- A uses B (general)`.

Tests that change on purpose: `ontology-build` (levels, section, nearness), `ontology-links` (deleted), `ontology-model-study` (v3, tamper cases for `origin`), `ontology-store` (a record of another version is refused), `ontology-analyze` (relations in the reply, none in the reply), `ontology-study` (details, no Links control), `docs-drift` and `docs/limits.mdx` if a limit changes.

## 2. Scoring questions with the decision model: one request

The TypeSafe, Gemini and OpenAI decision APIs all take several questions in one request. Today `shared/decision` wraps that as one question per call (`decide({ settings, state, question })`, with the fixed question id `decision`). That wrapper is why a naive Study change would make 8 calls. The fix is a batch form, not a different design.

**`shared/decision`: a batch form.**

- `index.js`: `decideMany({ settings, state, questions })` where `questions` is an array of the existing question shapes (`validateQuestion` each, at most 24, `validateState` once). It returns an array in the same order: `{ ok: true, value, confidence?, legend? }` or `{ ok: false, error }` per question, plus `{ provider, model, latencyMs }`. `decide` stays as it is and behaves the same (it may call `decideMany` with one question later; not part of this fix).
- `jev.js` and `gemini.js`: `decideManyWith…` sends `questions: { q0: …, q1: … }` (ids chosen by us, never sent to the model as meaning) and reads `answers.q0 …`, reusing the existing `mapQuestion` and `parseAnswer`. A missing or malformed answer for one id is that question's `{ ok: false }`. A failed request throws once for all.
- `openai.js`: `decideManyWithOpenAI` sends `questions: [toDecisionQuestion(q0), …]` to `/decisions` and reads `answers[i]` in order. A `refusal` answer is that question's `{ ok: false }`. There is no chat-completions fallback (see "OpenAI decision provider" below), so a 404 or 405 is an ordinary request error and is shown.
- Score values keep the existing convention: the API's score is counted from 0, the app's `value` is `score + 1` (1 to 4 for four tiers).

**`shared/ontology/score.js`** (pure, no `chrome.*`):

- `SCORE_TIERS`: four descriptive tiers, lowest first, for example `["Off topic, unclear, or not answerable from these topics", "Related to the topics but vague or too broad", "Relevant and clear, a useful question for studying these topics", "Highly relevant, specific, and clear; it would deepen understanding of these topics"]`. `tierName(value)` maps a value to a short name (`poor`, `fair`, `good`, `excellent`) for display.
- `buildScoreState(record, keys, now)`: one string of graph data only (the selected topics with definitions, the relations among them, `A uses B (general)` for general ones), ending with the filled `DATE_LINE`. Cut to `MAX_JEV_STATE_CHARS`. No page text, no source URL.
- `buildScoreQuestions(items)`: for each question, `{ type: "score", instructions: "Rate how relevant and clear this question is for studying the topics in the state: <question>", tiers: SCORE_TIERS }`.
- `rankQuestions(items, results)`: returns the items with `score` (`{ value, tier }` or `null`) and ordered by `value` descending, ties by original index, unscored last in original order.

**`reader/ontology/study.js` `runStudy`** gains `decision = defaultDecision` (`{ isReady: decisionReady, decideMany }`, replaceable in tests). Flow:

1. The questions task finishes as today and the result is shown at once, in model order.
2. If `decision.isReady(settings)` and there is at least one question, ONE `decideMany` request scores them with the same `signal`. When it returns, the view reorders and shows the scores. The page does not wait for scoring to show questions.
3. The final result has `scores: { off: true } | { items: ({value, tier} | null)[], unscored: number } | { error }`.

**`view.js` `renderStudy`:** each question shows a small badge `good (3/4)` with `textContent`. Error: one muted line "Scoring failed: <error>. The questions are shown unscored." Some unscored: "N questions could not be scored." Not configured: one muted line, "Set a decision model in Settings to rank these questions." Cancel resets the section as before and ignores a late result.

**Prompts and the date line (2.12).** `analyze.js` and `shared/ontology/study.js` system instructions end with `DATE_LINE`. `sendChat` already runs `fillDate` over the system instruction. The scoring state ends with `fillDate(DATE_LINE)`.

**Privacy.** The Study notice in `reader/ontology.html` and `docs/security.mdx` say that, with a decision model set, the topics, definitions, relations and the suggested questions go to the decision provider in one request. The page does not.

## OpenAI: fixed address, decisions on the Decisions endpoint only (2.13, 2.14)

- `shared/data/settings.js`: add `OPENAI_BASE_URL = "https://api.openai.com/v1"` (exported), delete `openaiBaseUrl` from the defaults and from any settings list. Nothing has been released, so a stored `openaiBaseUrl` is simply ignored and no migration is written.
- `shared/llm/providers.js`: the OpenAI provider uses `OPENAI_BASE_URL` (no `assertSecureBaseUrl` call for it). The custom provider keeps `assertSecureBaseUrl(settings.customBaseUrl)` and its tests.
- `shared/decision/openai.js`: reduced to the Decisions API path with `OPENAI_BASE_URL` and the model from `decisionOpenaiModel`. Removed: the `try/catch` that turned 404 or 405 into a chat call, `post`, the chat-completions code, the `assertSecureBaseUrl` import, and in `common.js` the helpers used only by that path (`buildAnswerSchema`, `buildPrompt`, `normalizeLlmAnswer`, `parseJsonText`) after a check that nothing else imports them. Tests for the removed path go with them.
- `shared/ui/settings.js`: delete the OpenAI "Base URL" field, `openaiBaseUrl` in `testInputs` (chat and decision), and the line near 479 that validates it. The OpenAI decision panel hint: "Uses the OpenAI key from the language model section. Decisions always go to api.openai.com."
- `reader/permissions.js`: `hostPatternsFor` reads only `customBaseUrl`. `STANDARD_HOSTS` keeps `https://api.openai.com`, which both manifests already list. Comment text and `tests/reader.test.mjs` change accordingly.
- Tests that set `openaiBaseUrl` in a settings object (`date-suffix`, `decision-adapters`, `decision`, `hardening`, `jev-key`, `openai-reasoning-effort`, `preservation`, `providers`, `settings`) drop the field. The Agent app shares `shared/ui/settings.js`, `shared/llm` and `shared/decision`, so its Settings page, its OpenAI chat and its OpenAI decisions change with the Reader's. This is in scope, not a side effect. `agent/*.js` has no `openaiBaseUrl` code of its own (checked by search), so the change is in `shared/`; the checks are the agent tests that build OpenAI settings (`tests/agent*.test.mjs`, `hardening`, `openai-reasoning-effort`), the agent docs and manual, and a browser look at the Agent's Settings page (`agent/options.html`).
- Docs: `decision-models.mdx`, `settings.mdx`, `reader/settings.mdx`, `agent/settings.mdx`, `agent/permissions.mdx` (if it names the base URL), `USER_MANUAL_AGENT.md` lines 74, 78 and 263, `reader/permissions.mdx`, `security.mdx`, `troubleshooting.mdx`, `acceptance.mdx`, `testing.mdx`, `README.md`, both user manuals, `PLAN.md` and `DECISIONS.md` where they mention the OpenAI base URL, the fallback, or the optional host permission for it. `.kiro/steering/project.md` line on defaults.

This also removes the open question about sending a proxy's key to OpenAI: the OpenAI key now has one destination.

## Analysis flow without a code fallback (2.15)

`analyzePage` becomes:

1. `reply1 = send(topics prompt)`; `list1 = readTopics`, `rel1 = readRelations`. `usable = grounded count > 0`.
2. If `!usable(list1)`: `reply2 = send(REMINDER)` (as today), then `usable(list2)` or throw `OntologyError("The model's answer could not be used. Try again.")`. No quality check on a reply that was already a retry.
3. If `usable(list1)` and `decisionReady(settings)`: build `record1`, then `decideMany` once with two score questions over `buildScoreState(record1, allKeys)` (the same graph-data builder as question scoring), tiers from `SCORE_TIERS`. If `min(value) < 3` (below `good`, a constant `RETRY_BELOW`), `reply2 = send(RATED_LOW note, history)`. If `list2` is usable, build and return `record2`; otherwise return `record1`.
4. A decision failure is caught, the first record is returned, and a note `Quality check failed: <error>. The first answer is shown.` is returned with it. `analyzePage` returns `{ record, notes }`; `reader/sidebar.js` shows the notes in the status line.

Deleted: `codeCandidates`, the `mode` argument and field (`source.mode` leaves `SOURCE_KEYS`, `validateRecord`, `buildRecord`), the "fewer than the minimum, add code topics" block in `buildRecord`, the code-mode relation rule, and the view note. A page whose model topics are fewer than 5 is a short graph, as the `short` flag already says. Tests for code mode and `codeCandidates` go; new tests cover: usable first reply, unusable twice (error), poor then better, poor then unusable (first shown), decision off, decision fails, at most two chat calls.

## 3. Glossary

Only prompt text (2.9). The glossary is built from kept topics, so the best place is where topics are named. No filter is added: the user asked not to try hard, and a phrase list would be English-only and would never end. If "Table of contents" still appears in real runs, the next step is a small generic rule (a topic whose only mentions are in a list of short link-like lines), to be decided from a real example.

## Docs note (2.10)

`docs/shared-library.mdx` and `docs/DECISIONS.md` get: "The five relation types are a fixed list for now. As the system is used and a need appears, the list can become configurable so the code stays generic." Reason: the types drive the cue words, the line styles and the legend, so a configurable list would touch all three; there is no evidence yet that five are wrong.

## Risks and what is not verified

- The model may invent relations. They are only labelled and drawn lighter, and the evidence-less ones say so. Code checks ends and types, not truth.
- A model may ignore the "no page furniture" nudge.
- A model may return the relations in an unexpected shape. `readRelations` is tolerant, and a miss gives a graph with no edges, not an error.
- The quality check is one extra decision request per analysis and may add one chat call. Scoring is one extra decision request per Study click, with up to 8 questions in it. A provider may cost money for the tokens of the questions. A failure is shown, not hidden. The Score response carries a probability per level; the app uses only the position (`score`), not the probabilities.
- Gemini's `score` request and response shapes follow the owner's example (`criteria`, `legend`, `probabilities`) and the OpenAI shapes follow its reference (`levels`, `probabilities` array). Neither could be run here.
- The real model, the real decision providers, and the extension in Chrome cannot be run here.
