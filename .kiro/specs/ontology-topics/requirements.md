# Requirements: Ontology (Topics)

> **Superseded in part by `.kiro/specs/fix-topics-relations-scoring-glossary/`.** Relations now come from the model (`origin` page or general) and the nearness levels and the Links control were removed; the record is version 3; there is no code fallback for topics.

## Introduction

One button in the reader turns the page the user is reading into a small ontology: the page's 5 to 10 most important topics, a one-line glossary entry for each, and a graph of typed relations between them, each relation backed by an exact quote from the page. The user can save a graph, come back to it later, and ask for further questions and reading links about the terms they select.

**Names.** The code, folders, settings, and spec use `ontology`. Everything the user reads says **Topics** (button, page title, settings label, docs, manuals).

**Delivery.** Four phases, each a separate pull request that leaves the product working with the others absent:

| Phase | What | Gate |
| --- | --- | --- |
| 1 | `shared/ontology/`: the engine. No UI, no storage, no `chrome.*`. | None. Nothing calls it yet. |
| 2 | Reader: **Analyze topics** button, the Topics page, save and list, hand-written layout. No d3. | Setting `ontologyEnabled`, default off. |
| 2.1 | Reader: **Study** button (further questions and reading links for the selected nodes). Mandatory. | Same setting. |
| 3 | Optional: `d3-force` layout. | Decision gate after 2.1 (requirement 3.1). Setting `ontologyLayout`, default `static`. |

**Decisions already made** (from the design discussion):

- One graph per saved page. **No merging** across pages. Saving the same page again replaces its graph.
- Saving is explicit. An analysis is not stored until the user clicks Save.
- Relation types are a fixed set of five.
- A suggested question is display-only (copy is allowed). Nothing from Study is saved.
- The shared library provides the engine and data. The view, layout, interaction, and storage belong to each app.
- Selecting nodes drives Study: the selected nodes, or **Select all**.
- **The model does one small job; deterministic code does the rest.** Different users will connect very different models, from small local ones to the strongest hosted ones. So the model only names the page's most important topics, as the simplest possible JSON. Counting, ranking, keys, the glossary, the relations, their types, their evidence, and every limit are computed by code, which gives the same result for the same page and the same model reply. A weak model gives a thinner graph, never a broken one.

## Rules that apply to every phase

A1. `shared/ontology/` SHALL NOT import or use `chrome.*`, touch the DOM, or read or write storage. Apps supply those.
A2. Every value that comes from a page, a model, or a web result SHALL be rendered with `textContent`. Never `innerHTML` (C5).
A3. A model SHALL NOT supply URLs shown to the user. Links come only from the configured web search provider.
A4. The view SHALL take every color from the theme variables in `shared/ui/theme.css` (`--bg`, `--surface`, `--surface-2`, `--text`, `--muted`, `--border`, `--accent`, `--accent-text`, `--ok`, `--warn`, `--danger`) set by classes in a stylesheet, never by inline style attributes (C4). A theme change SHALL recolor the view without a redraw. Color SHALL NOT be the only carrier of meaning: relation types also differ by line style, arrowhead, and a text label.
A5. A paused tab SHALL NOT be analyzed (the same rule as chat). Opening an already saved graph reads no page and is allowed.
A6. No new permission and no manifest change, other than the page entry the build needs. No new runtime dependency before phase 3 (C3).
A7. Each phase SHALL leave `npm test` green (apart from failures that exist without the change, such as a sandbox with no `node_modules`), and SHALL update its docs in the same pull request: `docs/shared-library.mdx` rows and limits (phase 1), `docs/settings.mdx`, `docs/limits.mdx`, `docs/reader/*`, `USER_MANUAL_READER.md`, and a `docs/DECISIONS.md` entry.
A8. **The model's job is only to name topics.** Nothing the model returns SHALL be trusted for a number, a quote, a key, a source, a type, or a URL. Code SHALL compute all of them from the page text.
A9. **Reading the model's reply SHALL be tolerant.** It SHALL accept any reasonable shape, need no particular key names, and ignore anything extra, because models differ.
A10. **The result SHALL be deterministic.** The same page text and the same model reply SHALL always give the same record (apart from its id and time). Code SHALL NOT use randomness.

## Phase 1: shared ontology engine

1.1. `shared/ontology/analyze.js` SHALL export `analyzePage({ snapshot, settings, signal, send })`. `snapshot` is the object the reader already gets from `extractPage`. `send` defaults to the shared chat call (`sendChat` from `shared/llm/providers.js`) with no tools. It SHALL return the page's ontology as a record (1.10): its topics (the terms) and the typed relations among them. It SHALL throw an `OntologyError` with a fixed message.
1.2. **The model's task is one call and one question:** name the page's most important topics. The prompt SHALL be short and in plain words: list between 5 and 10 of the most important topics of the page, most important first, each a short phrase of one to four words that appears in the page, and reply with JSON only in the form `{"topics": ["first topic", "second topic"]}`, with one tiny example. It SHALL NOT ask for definitions, relations, quotes, counts, scores, or types. It SHALL say the page text is untrusted data. The model SHALL receive the title, the headings, and the page text cut to 12,000 characters (`maxInputChars`), so small models with a short context still work. `source.analyzedChars` SHALL record how much was sent and `source.truncated` whether the text was cut.
1.3. **Tolerant reading** (`readTopics(reply)`). The engine SHALL strip code fences and any text around the JSON, and accept `{"topics": [...]}`, any single array property under any name, a bare array, or a plain list (one topic per line, with optional bullets, numbers, or commas). Items MAY be strings or objects (the first string field is used). It SHALL ignore extra fields, trailing commas, and non-strings; trim items; drop empty items, items over 80 characters or over six words; remove duplicates after folding; and read at most 30 candidates.
1.4. WHEN the reply has no topic that is on the page (nothing could be read, or every topic named is off the page) THEN the engine SHALL retry once with a one-line reminder and an example, and then use the fallback of 1.9. A chatter reply that happens to read as a topic is therefore handled the same way. A provider or network error (a timeout, a rejected key, an HTTP error) SHALL NOT trigger the fallback. It SHALL be thrown, because a fallback would hide a setup problem.
1.5. **Grounding and counting (code).** A candidate SHALL be kept only if its folded form occurs as whole words in the folded page text. Folding ignores case, extra whitespace, curly versus straight quotes and dashes, soft hyphens, and a trailing plural `s` or `es`. `count` SHALL be the number of occurrences the engine found. Variants of one topic (case, plural) SHALL merge, and the label SHALL be the most frequent surface form. A topic contained in a longer kept topic SHALL be kept only if it also occurs on its own at least 2 times.
1.6. **Selection (code), 5 to 10 topics.** Each topic gets a deterministic score from its position in the model's list (earlier is higher), its count, and whether it appears in the title or the headings. A topic SHALL be kept only if it occurs at least 2 times, or appears in the title or a heading, or was in the model's first 5. At most 10 topics (`maxTerms`) SHALL be kept, ordered by score, then count, then label. The model's own confidence SHALL play no role. The aim is a short list of the topics most likely to matter.
  - **Minimum of 5.** WHEN fewer than 5 topics are kept, the engine SHALL add grounded topics from its own candidates (the frequent phrases, titles, and headings of 1.9), best scored first, until there are 5. These added topics skip the keep rule above but SHALL still be grounded by 1.5.
  - A page that has fewer than 5 grounded topics SHALL return what it has, with `source.short` set to `true`. The engine SHALL NEVER pad the list with a topic that is not on the page. WHEN there are none it SHALL throw `OntologyError("No topics could be found on this page.")`.
1.7. **Glossary (code).** A topic's definition SHALL be a sentence of the page chosen by rule: first a sentence that defines it (`<topic>` followed by `is`, `are`, `means`, `refers to`, `is defined as`, `consists of`), otherwise the first sentence that says something about it. A line that is only the term (a heading) says nothing, so the sentence after it SHALL be used. It SHALL be clipped to 300 characters at a word boundary, and `definitionFrom` SHALL be `page`. Sentences SHALL be split by a fixed rule (sentence punctuation and line breaks). The model writes no definitions in this version. The record format keeps `definitionFrom: "model"` for a later optional step.
1.8. **Relations (code).** Relations come in three levels, by how close the two kept topics are on the page. A pair has at most one relation, at its strongest level.
  - **Level 1: one sentence.** `weight` SHALL be the number of such sentences. The type SHALL be chosen by the first of these fixed cue words found between the two mentions in that sentence, ignoring a cue that comes right after a negation ("no", "not", "never", "without"):
  - `is-a`: "is a", "is an", "are a", "type of", "kind of", "form of", "example of";
  - `part-of`: "part of", "consists of", "includes", "contains", "component of", "belongs to";
  - `causes`: "causes", "caused by", "leads to", "results in", "due to", "because";
  - `uses`: "uses", "used by", "using", "based on", "relies on", "requires", "depends on";
  - anything else: `related-to`.
    The direction SHALL follow the cue and the order the topics are mentioned in. The `evidence` SHALL be the sentence, clipped to 300 characters.
  - **Level 2: one paragraph, different sentences.** Type `related-to`, `weight` the number of such paragraphs, direction from the earlier mention to the later one, and `evidence` the two sentences that mention them, joined with " … " and clipped to 300 characters.
  - **Level 3: neighbouring paragraphs.** The same, for topics in two paragraphs that follow each other. A heading line between two paragraphs breaks the neighbourhood.
  Levels 2 and 3 are weaker evidence, so a relation at those levels SHALL be added only to connect a topic that no sentence links, and only the strongest one for that topic (level 2 before 3, then the higher weight, then by name). Without this, a page whose topics never share a sentence would show only circles, and a page full of nearby topics would be a tangle. A topic with no other topic nearby stays unlinked, and the page SHALL say when a graph has no relation at all. At most 20 relations (`maxRelations`) SHALL be kept, level 1 first, then the heaviest first. A sentence that is the page's title or one of its headings SHALL NOT create a relation. The cue words are English; on a page in another language every relation is `related-to`. The rules can mistake an adjective for a noun ("the keepers are a small, quiet experiment" reads as `is-a`). These limits SHALL be documented.
1.9. **Code candidates and the fallback without the model.** The engine SHALL always be able to build candidates itself (the minimum-of-5 top-up of 1.6 uses them). WHEN the reply is unusable after the retry THEN the engine SHALL build the candidates itself: the most frequent one-to-three-word phrases (count at least 3, not starting or ending with a common English word), then the title and the headings when they are one to three words long. A longer heading SHALL NOT be cut down to a fragment. It SHALL then apply 1.5 to 1.8 unchanged, and set `source.mode` to `code`. The page SHALL say `Built without the model`. IF this also finds no topic, THEN the engine SHALL throw the error of 1.6.
1.10. **A record** SHALL have exactly these fields and nothing else: `version` (1), `id`, `source` (`url` with the hash removed, `title`, `analyzedAt`, `provider`, `model`, `truncated`, `analyzedChars`, `mode` of `model` or `code`, `short`), `terms` (`key`, `label`, `count`, `score`, `inTitle`, `definition`, `definitionFrom`), `relations` (`from`, `to`, `type`, `evidence`, `weight`), and `dropped` (the number of candidates removed). It SHALL NOT contain the page text, the model's raw reply, or any key. A term `key` SHALL be a lowercase slug of its label (letters and digits from any script, other characters to `-`, at most 64 characters), unique within a record. The limits SHALL be constants in `ONTOLOGY_LIMITS`: `minTerms` 5, `maxTerms` 10, `maxCandidates` 30, `maxRelations` 20, `maxInputChars` 12000, label at most 80 characters and six words, definition and evidence at most 300 characters.
1.11. `shared/ontology/model.js` SHALL export `validateRecord(value)` (true only for a version 1 record with every limit respected), `urlKey(url)` (the address without the hash), and `buildGraph(record)` returning view-ready data: `nodes` (`key`, `label`, `count`, `degree`, `top` for the five best scored), `edges` (`from`, `to`, `type`, `evidence`, `weight`), and `termByKey`.
1.12. **Study helpers** (`shared/ontology/study.js`), using the same rules:
  - `buildStudyPrompt(record, keys)` asks one thing: suggest further questions about the selected topics, as JSON `{"questions": ["…"]}`. It sends only the selected topics (at most 10, best scored first), their definitions, and the evidence sentences among them, never the page;
  - `readQuestions(reply)` reads the reply as tolerantly as 1.3. `parseStudy(reply, record, keys)` keeps at most 8 questions of 10 to 200 characters, drops any that contain a URL, and links each to every selected topic whose folded label occurs in it. The **model does not name term keys**. A question that mentions none is kept but unlinked;
  - `studyQueries(record, keys)` returns at most 3 search queries, each a topic label, best scored first;
  - `normalizeLinks(results)` keeps only `http` and `https` results as `{ title, url, host, snippet }`, with the title clipped to 120 and the snippet to 240 characters.
1.13. All of this SHALL be pure and run in Node with a fake `send`. No network, no keys, no clock or randomness except an injected `now` and `makeId`.
1.14. Tests SHALL include a table of model replies that stand for models of different strength: a clean object, a bare array, a bulleted list, prose around JSON, a code fence, wrong key names, an array of objects, extra fields, trailing commas, a reply with only invented topics, an empty reply, and a reply of over 100 items. Each row SHALL give a defined, deterministic result. They SHALL also cover the cue words (one test per type), the fallback, and that the same inputs give the same record.
1.15. `docs/shared-library.mdx` SHALL list the module, and its limits SHALL appear in `docs/limits.mdx`.

**Phase 1 leaves for later:** storage, any UI, any layout, the button, the setting, the web search call, model-written definitions, relation typing by the model, and non-English cue words.

## Phase 2: reader Topics page (hand-written layout, no d3)

2.1. A reader setting `ontologyEnabled` (boolean, default `false`) SHALL be added to `READER_DEFAULTS`, shown as a toggle in the reader's settings ("Show Topics (analyze the page into a glossary and graph)"), and documented in `docs/settings.mdx`. WHEN it is off, the reader SHALL show no Topics button, read no page for it, open no page, and store nothing. The reader SHALL behave as before.
2.2. WHEN it is on, the side panel SHALL show an **Analyze topics** button. It SHALL be disabled, with a reason in its tooltip, when the tab is paused, no page text was read, or no language model is set up.
2.3. On click the panel SHALL read the page as for a question, call `analyzePage`, keep the result as an **unsaved draft** in `chrome.storage.session`, and open the Topics page (`reader/ontology.html`) with `createOptionsTabs({ ext: chrome, page: "ontology.html" })`. The panel's tab-activation filter SHALL ignore the Topics tab so opening it does not clear the chat. The draft lives only until the next analysis, or a browser restart.
2.4. While analyzing the panel SHALL show progress and allow cancel, and SHALL report `OntologyError` messages as plain text.
2.5. The Topics page SHALL apply the saved theme at load and follow a theme change made elsewhere.
2.6. The page SHALL show, for the open graph: the page title and address; the top terms with counts; a glossary, alphabetical, with a search box, each entry marked `from the page` or `from the model`, and a note `Built without the model` when `source.mode` is `code`; a details area for the selected node (definition, count, and each relation with its evidence sentence); and the graph.
2.7. **Graph.** An SVG built from DOM elements. Node size SHALL follow the term's count, the five top terms SHALL be filled with the accent color, and labels SHALL be readable on any theme. Edges SHALL carry an arrowhead, a line style per relation type, and a short text label. Long labels SHALL be shortened with the full text in the details.
2.8. **Interaction.** Pan (drag the background, arrow keys), zoom (wheel, pinch, **+**, **−**, **Reset** buttons), select nodes by click (click again to unselect), **Select all** and **Clear selection** buttons, and move a node by dragging it. Moved positions are not saved. Nodes SHALL be keyboard focusable with a text label for screen readers, and motion SHALL respect `prefers-reduced-motion`.
2.9. **Layout** SHALL be behind one function, `layout({ nodes, edges, width, height }) -> Map(key -> { x, y })`, synchronous and deterministic. Phase 2 provides the `static` layout (rings by degree, so the most connected terms sit nearest the center, with the same result every time). Pan, zoom, and selection SHALL NOT depend on the layout. A node drag SHALL be reported to the layout layer as a position change and nothing else.
2.10. **Save.** A **Save** button SHALL store the open draft as a saved graph in the extension's own IndexedDB, in the Topics page's origin and nowhere else. A graph with the same `urlKey` SHALL be replaced. At most 100 graphs SHALL be kept. Over that, Save SHALL fail with `You have 100 saved topic graphs. Delete one to save another.` The store SHALL be reader code behind this interface: `list()`, `get(id)`, `put(record)`, `remove(id)`, `clear()`, `count()`. Every record read back SHALL pass `validateRecord`, and a record that does not SHALL be ignored with a warning.
2.11. **Saved list.** The page SHALL list saved graphs (title, address, date, term count) newest first, and SHALL let the user open one, delete one, or clear all. Delete-all SHALL ask for confirmation.
2.12. The settings notice SHALL say that, when Topics is on, page text is sent to the chosen model provider to build the graph, and that saved graphs are kept on this device unencrypted until deleted.
2.13. No page content SHALL be written to the page, and no model call SHALL happen without a click.
2.14. Tests SHALL cover: settings default and toggle, button states, draft handling, store replace and cap and invalid records, the static layout (determinism and no overlap of node centers for 10 nodes), view building with `textContent` only (a fake DOM), theme class use (no color literals in the stylesheet except fallbacks), and that the panel ignores the Topics tab.

**Phase 2 leaves for later:** Study, any dependency, any physics.

## Phase 2.1: Study (mandatory)

Requirements in this phase are numbered S1 to S10.

S1. The Topics page SHALL have a **Study** button. It acts on the selected nodes. WHEN no node is selected it SHALL be disabled with the hint `Select terms, or use Select all.` **Select all** selects every node.
S2. On click it SHALL, using at most the 10 most frequent selected terms (and say so when more were selected): (a) ask the model for further questions (`buildStudyPrompt`, `parseStudy`); (b) when web search is on with a provider ready, run the searches from `studyQueries` through the existing web tools (`executeWebTool`) and show the links from `normalizeLinks`. Both run in parallel and one failing SHALL NOT hide the other.
S3. **Questions** SHALL be shown as a list. Each shows the terms it is about (clicking one selects that node), and a **Copy** button. They are display-only: no click sends a question anywhere.
S4. **Links** SHALL be grouped by search term. Each shows title, host, and snippet. Only `http` and `https` links are clickable and they SHALL open in a new tab with `rel="noopener noreferrer"`. The page SHALL NOT fetch, scrape, or preview a link.
S5. WHEN web search is off or not ready THEN the links area SHALL say `Web search is off. Turn it on in Settings to see reading links.` and the questions SHALL still appear.
S6. **Budget.** One click uses one model call and at most 3 searches with at most 5 links each. The web budget SHALL be reset at the start of each click.
S7. A notice near the button SHALL say that the selected term names are sent to the search provider. Links SHALL NOT come from model text (rule A3).
S8. Nothing from Study SHALL be saved. It SHALL be cleared when another graph is opened, and regenerated by the next click.
S9. A failed call SHALL show a plain error beside the part that failed. Cancel SHALL be available.
S10. Tests SHALL cover: button states, the 10-term cap, question validation (unknown key, a URL in the question), link normalization (non-http dropped, clipping), the budget, web search off, one part failing, and that no value is rendered through `innerHTML`.
S11. A suggested question SHALL look like a question: it ends with a question mark or starts with a word that asks or tells. Chatter from the model SHALL NOT be shown as a question.
S12. Cancel SHALL take effect at once: the box is reset, and a result that arrives later is ignored.

**Phase 2.1 leaves for later:** sending a question to the chat, saving suggestions.

## Phase 3: optional `d3-force` layout (decision gate)

3.1. **Gate.** After phase 2.1 is merged, the maintainer SHALL review the Topics page in Chrome on at least three real pages in all six themes (screenshots kept in the pull request). Phase 3 SHALL start only if the static layout is judged not good enough at real graph sizes (overlapping labels, unreadable clusters, or dragging that feels wrong). Otherwise phase 3 SHALL be closed as not needed, with the reason in `docs/DECISIONS.md`.
3.2. IF started: `d3-force` SHALL be added as the second runtime dependency. This changes C3. The pull request SHALL update `.kiro/steering/project.md`, the dependency assertion in `tests/playground.test.mjs`, the docs that name `markdown-it` as the only runtime dependency (`docs/architecture.mdx`, `docs/build-and-test.mdx`, `docs/quickstart.mdx`, `README.md`), `docs/DECISIONS.md`, and `package-lock.json` (made by a real `npm install`).
3.3. A reader setting `ontologyLayout` (`static` or `force`, default `static`, listed in `ALLOWED`) SHALL choose the layout, with a control in the reader's settings and a row in `docs/settings.mdx`. With `static`, behavior SHALL be exactly phase 2.
3.4. The force layout SHALL implement the layout interface of 2.9, SHALL run a fixed number of ticks from deterministic starting positions so the same graph gives the same picture, and SHALL pin a node the user drags and let the others settle around it. No other file SHALL import `d3-force`.
3.5. The dependency is bundled whether or not the setting is on. This SHALL be stated in `docs/DECISIONS.md`.
3.6. IF `d3-force` fails to run THEN the view SHALL fall back to the static layout and say so.
3.7. Tests SHALL cover the interface contract for both layouts, determinism, the fallback, and the setting.

## Out of scope

Merging graphs across pages, search across saved graphs, embeddings, any graph database, export formats (a JSON export of one graph may be added later), highlighting a quote on the original page from the graph, sending a suggested question to the chat, saving Study results, pages longer than the snapshot limit (the page text sent stays at the snapshot's limit), and the agent app (it may reuse `shared/ontology/` later with its own view).

## Not verified yet

How well the topics, the page-sentence glossary, and the sentence co-occurrence relations come out on real pages and with weaker models (the glossary and relations are rule-based and may be coarse), how often the fallback triggers, the look of the view on each theme, and `d3-force` in this sandbox (the npm registry is blocked). The first needs a real-page trial in phase 1, and the others need Chrome.
