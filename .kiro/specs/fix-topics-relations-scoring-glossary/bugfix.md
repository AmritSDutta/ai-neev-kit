# Bugfix Requirements Document

## Introduction

Three defects in the Topics page, from the user's review of PR #56.

1. **Edges that mean nothing.** The engine draws a relation between any two topics that sit near each other in the text (same paragraph, neighbouring paragraphs, same section). Nearness says where two words appear, not how the concepts relate. Two topics under one heading get an edge even when they have nothing to do with each other. The **Links** control only decides how many of these edges to show. An edge should exist because the concepts are related in the real world, not only because the article puts them close together.
2. **Study questions are not checked.** Study asks the chat model for questions and shows them as they come. Nothing judges whether a question is relevant and clear for the topics.
3. **Page furniture in the glossary.** The glossary sometimes lists entries such as "Table of contents". They are navigation or boilerplate, not subjects of the page.

**Chosen direction (user decisions).**

- Relations come from the model, as a general-knowledge judgment. A relation the page does not support is allowed and is labelled **general**. A relation that one page sentence also supports keeps that sentence as evidence and is labelled **page**. The four nearness levels and the **Links** control go away.
- The decision model (when configured) scores the suggested questions in **one request**: one `score` question per suggested question, all in the same call (the TypeSafe, Gemini and OpenAI decision APIs all accept several questions per request). Questions are never removed: each is shown with its score, best first. If no decision model is configured the step is skipped. If it fails, the step is skipped and the failure is shown.
- The scoring call gets the graph data the engine produced (topics, definitions, relations). It never gets the article.
- The glossary fix is a nudge in the topics prompt, not a filter. No phrase list, no new code path. The result is not guaranteed.
- One spec, one PR. The five relation types stay as they are.

**Assumptions to confirm in review (not stated by the user).**

- The model returns topics and relations in one call, replacing the earlier rule that the model only names topics. Code still checks everything it returns.
- There is no code fallback. When the model's reply cannot be used after the one retry, the analysis fails with an error message. The record has no `source.mode`.
- No backward compatibility: nothing has been released, so there are no old saved graphs to keep. The record has one shape (version 3) and `validateRecord` accepts only it.
- Score tiers are four: `poor`, `fair`, `good`, `excellent`, each question rated for relevance and clarity. The tiers are descriptions of situations, not bare labels, because the model judges each level only by its description.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN two topics occur in the same paragraph, in neighbouring paragraphs, or under the same heading, but no sentence relates them THEN the system adds a `related-to` relation between them, with the two unrelated sentences joined by "…" as evidence.

1.2 WHEN the user wants fewer meaningless edges THEN the system only offers the **Links** control, which hides some nearness edges by distance and cannot tell a related pair from an unrelated one.

1.3 WHEN two topics are related in general knowledge but no single sentence mentions both THEN the system draws no edge unless they happen to be near each other.

1.4 WHEN Study suggests questions THEN the system shows every parsed question with no judgment of relevance or clarity, even when a decision model is configured.

1.6 WHEN the OpenAI decision provider is used THEN the system sends the request to the chat `openaiBaseUrl` (a Settings field, so the OpenAI key can be sent to any host the user types), and when that host has no `/decisions` route (HTTP 404 or 405) it falls back to chat completions with a JSON schema prompt. The Decisions API is OpenAI's own. Another host is not a decision provider, and a chat fallback makes a chat model pose as one. The Settings panel says the base URL is used, and a changed URL needs an optional host permission.

1.7 WHEN the model's reply to the topics call is unusable twice THEN the system silently builds topics from word counts and shows a graph that looks like a model result except for one note, and a poor but usable reply is never given a second chance.

1.5 WHEN a page has a table of contents, a menu, or other boilerplate THEN the system can name it as a topic and the glossary then lists it (for example "Table of contents") with a sentence from the page as its definition.

### Expected Behavior (Correct)

2.1 WHEN the topics call runs THEN the system SHALL ask the model for the topics and for up to 45 relations among them, each as `{ from, to, type }` using the five existing types, listed in the prompt from the `RELATION_TYPES` constant and not typed into the prompt text, so a future configurable list changes the prompt with it, and SHALL ask for relations that hold in general knowledge, not only on this page.

2.2 WHEN the model returns relations THEN the system SHALL keep only those whose two ends are topics that were kept, drop self relations, give an unknown type `related-to`, keep one relation per pair of topics, and keep at most `ONTOLOGY_LIMITS.maxRelations`. Nothing the model returns SHALL be shown without these checks.

2.3 WHEN a kept relation has a page sentence that mentions both topics THEN the system SHALL label it **page**, use that sentence as its evidence, and let the cue-word type from that sentence override the model's type. WHEN there is no such sentence THEN the system SHALL label it **general**, with no evidence text, and SHALL show it as "General knowledge, not stated on this page."

2.4 WHEN the model returns topics but no usable relation THEN the system SHALL show the graph with no edges and the existing note that no relation was found. No relation SHALL be created from nearness or from word counts, in any case.

2.5 WHEN the graph is drawn THEN **general** relations SHALL be drawn lighter than **page** relations, the legend SHALL say so ("lighter: general knowledge, not on this page"), and the Details panel SHALL name the origin of each relation. The **Links** control, `reader/ontology/links.js`, the `edge-level-*` and `edge-hidden` styles, and the `ontologyLinkLevel` storage key SHALL be removed. Layout SHALL still use all relations.

2.6 WHEN the record is built THEN the system SHALL write version 3 and `validateRecord` SHALL accept only version 3. Each relation has `origin` (`page` or `general`) and no `level`; `evidence` is empty only for `general`. The version 1 and 2 reading code, `RELATION_LEVELS`, and `RELATION_KEYS_V2` SHALL be deleted. A stored record of any other version reads as no record, the same way an invalid one does today.

2.7 WHEN Study is run and a decision model is configured (`decisionReady(settings)`) THEN the system SHALL, after the questions are parsed, score all of them in ONE decision request that carries one `score` question per suggested question (at most `STUDY_LIMITS.maxQuestions`), and SHALL show the questions ordered by score, best first, each with its tier name and number. Ties and unscored questions keep their original order, with unscored ones last. The state sent SHALL contain only graph data: the selected topics, their definitions, and the relations among them. Each question text goes in its own score question, not in the state. The page text SHALL NOT be sent.

2.8 WHEN no decision model is configured THEN the system SHALL skip scoring, show the questions as before, and add one muted line: "Set a decision model in Settings to rank these questions." (`textContent`). WHEN the scoring request fails THEN the system SHALL keep every question in its original order, show them unscored, and show one line saying that scoring failed with the error text (set with `textContent`, no secrets). WHEN the request succeeds but some questions come back refused or missing THEN the system SHALL show the others scored and say how many were not scored. The system SHALL NOT make one request per question under any circumstance, Scoring SHALL NOT remove questions or delay showing them, and Cancel SHALL stop it.

2.9 WHEN the topics prompt is written THEN it SHALL tell the model to skip navigation, menus, tables of contents, and other page furniture, and to name only subjects the page is about. This is a prompt nudge only. No phrase list or extra filter SHALL be added for it.

2.12 WHEN any Topics prompt is written (the topics call, the Study questions call, and the scoring request) THEN it SHALL carry the month and year line like the other prompts: `DATE_LINE` ("as of {current_month}, {current_year}") at the end of the system instruction, filled by `fillDate`. The scoring request has no system instruction, so its state SHALL end with the filled line.

2.13 WHEN the OpenAI decision provider is used THEN the system SHALL call only OpenAI's Decisions endpoint (`POST https://api.openai.com/v1/decisions`), and nothing else. The model name stays an editable text setting (`decisionOpenaiModel`, default `gpt-6-luna`). The chat-completions fallback, `buildAnswerSchema`, `buildPrompt`, `normalizeLlmAnswer`, and `parseJsonText` (if no one else uses them) SHALL be deleted. A 404 or 405 from the endpoint SHALL be shown as an error, never retried elsewhere.

2.14 WHEN the **OpenAI** provider is configured, for chat or for decisions, THEN its address SHALL be fixed in code (`https://api.openai.com/v1`, one constant) and the system SHALL NOT offer a way to change it, as for Gemini. This applies to both apps. The Reader and the Agent share the Settings page, the providers and the decision code, so the change is made once in `shared/` and each app is checked. The `openaiBaseUrl` setting, its Settings field and hint, its entry in the test signatures, its use in `reader/permissions.js` `hostPatternsFor`, and its tests SHALL be removed, and the OpenAI decision panel text SHALL say decisions go to api.openai.com. Another host is configured through the existing **OpenAI-compatible** provider (`customBaseUrl`), which is unchanged. Because the OpenAI key can then only be sent to api.openai.com, the shared chat and decision key cannot reach another party, and no extra readiness rule is needed.

2.15 WHEN a page is analyzed THEN the system SHALL follow this flow, with no fallback built from the page text by code:

1. Ask the model (topics and relations). If no topic it names is on the page, send one reminder and use that reply.
2. If a decision model is configured and the first reply was usable, rate the graph built from it in ONE decision request with two `score` questions (are these the main subjects of the page, and do these relations hold in general knowledge), on the graph data only (topics, their page-sentence definitions, relations). If either score is below `good`, ask the model ONE more time, with a fixed note that the last answer was rated low and why (the same menu and table-of-contents nudge), and show the second answer whatever its quality. If the second answer is unusable, show the first.
3. If no usable reply exists after step 1's retry or step 2, the analysis SHALL FAIL with an `OntologyError` that says the model's answer could not be used and to try again. `codeCandidates`, the code-topics path in `analyzePage`, the "add topics the code finds" step in `buildRecord`, `source.mode`, and the "Built without the model" note SHALL be deleted.
4. If no decision model is configured, step 2 is skipped and nothing is said. If the decision request fails, step 2 is skipped and the failure is shown as a line in the side panel's status ("Quality check failed: <error>. The first answer is shown."). At most two chat calls and one decision request are made per analysis.

2.10 WHEN the work ships THEN the docs SHALL record, with a short note on reasoning, that the five relation types are a fixed set for now and that, as the system is used and the need arises, they may be made a configurable list so the code stays generic. The docs touched are `docs/shared-library.mdx`, `docs/reader/topics.mdx`, `docs/reader/try-it.mdx`, `docs/limits.mdx` (if a limit changes), `USER_MANUAL_READER.md`, `docs/DECISIONS.md`, and the earlier `ontology-topics` and `topics-links-and-study-layout` specs where they now say otherwise. Tests SHALL be updated for the new behavior. No new dependency, no new permission, plain JS, `textContent` only, theme CSS variables only.

2.11 WHEN the work is verified THEN the system SHALL be checked in headless Chromium for the drawn graph with both origins, the legend, the Details origin text, the absence of the Links control, scored and unscored questions, and the three scoring outcomes (not configured, all fail, some fail), and the report SHALL say plainly that no real model, decision provider, or extension run was possible.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a page is analyzed THEN the system SHALL CONTINUE TO keep 5 to 10 topics (fewer is shown as a short graph), ground every topic on the page, and build the glossary from page sentences. An error from the provider or the network SHALL CONTINUE TO be thrown as it is.

3.2 WHEN Study runs without a decision model THEN the system SHALL CONTINUE TO show questions, per-question Copy, Copy all, and web links exactly as in PR #56, in the full-width section.

3.3 WHEN a graph is saved, opened, replaced by URL, or deleted THEN the system SHALL CONTINUE TO behave as before, and a saved version 3 graph SHALL CONTINUE TO open. No older version is supported.

3.4 WHEN the model is the only thing that fails to relate topics (it returns no relations) THEN the system SHALL CONTINUE TO show a valid graph of circles and the existing note that no relation was found.

3.5 WHEN anything is sent to a provider THEN the system SHALL CONTINUE TO send only what the Topics privacy notes say, plus the graph data in 2.7 to the decision provider. The notes SHALL be updated to say so. The manifests and the permission lists SHALL CONTINUE TO be unchanged (both already list `https://api.openai.com/*`). The Agent app has no Topics page and gets no Topics code, but it takes the OpenAI address change in 2.13 and 2.14 through the shared code.
