# Requirements: Ontology (Topics)

## Introduction

One button in the reader turns the page the user is reading into a small ontology: the page's key terms, a one-line glossary entry for each, and a graph of typed relations between them, each relation backed by an exact quote from the page. The user can save a graph, come back to it later, and ask for further questions and reading links about the terms they select.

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

## Rules that apply to every phase

A1. `shared/ontology/` SHALL NOT import or use `chrome.*`, touch the DOM, or read or write storage. Apps supply those.
A2. Every value that comes from a page, a model, or a web result SHALL be rendered with `textContent`. Never `innerHTML` (C5).
A3. A model SHALL NOT supply URLs shown to the user. Links come only from the configured web search provider.
A4. The view SHALL take every color from the theme variables in `shared/ui/theme.css` (`--bg`, `--surface`, `--surface-2`, `--text`, `--muted`, `--border`, `--accent`, `--accent-text`, `--ok`, `--warn`, `--danger`) set by classes in a stylesheet, never by inline style attributes (C4). A theme change SHALL recolor the view without a redraw. Color SHALL NOT be the only carrier of meaning: relation types also differ by line style, arrowhead, and a text label.
A5. A paused tab SHALL NOT be analyzed (the same rule as chat). Opening an already saved graph reads no page and is allowed.
A6. No new permission and no manifest change, other than the page entry the build needs. No new runtime dependency before phase 3 (C3).
A7. Each phase SHALL leave `npm test` green (apart from failures that exist without the change, such as a sandbox with no `node_modules`), and SHALL update its docs in the same pull request: `docs/shared-library.mdx` rows and limits (phase 1), `docs/settings.mdx`, `docs/limits.mdx`, `docs/reader/*`, `USER_MANUAL_READER.md`, and a `docs/DECISIONS.md` entry.

## Phase 1: shared ontology engine

1.1. `shared/ontology/analyze.js` SHALL export `analyzePage({ snapshot, settings, signal, send })`. `snapshot` is the object the reader already gets from `extractPage`. `send` defaults to the shared chat call (`sendChat` from `shared/llm/providers.js`) with no tools. It SHALL ask the model for JSON only and return a record (1.8), or throw an `OntologyError` with a fixed message.
1.2. The prompt SHALL tell the model that the page text is untrusted data, to return only terms that appear in the page, to copy every quote word for word from the page, and to choose relation types only from the fixed set.
1.3. The fixed relation types SHALL be exactly `is-a`, `part-of`, `causes`, `uses`, `related-to`. A relation with any other type SHALL be kept as `related-to`.
1.4. Limits: at most 25 terms, 40 relations, a term label of 1 to 80 characters, a definition of at most 300 characters, a quote of 12 to 300 characters. Extra items SHALL be dropped in the order the model gave them. The page text sent SHALL be the snapshot text as it is (at most about 40,000 characters), and the record SHALL say when the snapshot was cut (`source.truncated`).
1.5. **Grounding.** The engine SHALL check the model's output against the snapshot text, ignoring case, extra whitespace, curly versus straight quotes and dashes, soft hyphens, and a plural `s` or `es` on a term:
  - a term SHALL be kept only if its label occurs in the text, and its `count` SHALL be the number of occurrences found by the engine, not the model's number;
  - a relation SHALL be kept only if both its terms were kept and its quote occurs in the text;
  - a definition marked `page` SHALL be kept as `page` only if its quote occurs in the text. Otherwise it SHALL be changed to `model`.
  The record SHALL report how many items were dropped (`dropped: { terms, relations }`).
1.6. WHEN the model's reply is not valid JSON or does not match the shape THEN the engine SHALL retry once with a short repair instruction, and then throw `OntologyError("The model did not return a usable topic list. Try again.")`. The error SHALL NOT contain the model's raw text.
1.7. A term `key` SHALL be a lowercase slug of its label (letters and digits from any script, other characters to `-`, at most 64 characters), unique within a record.
1.8. A record SHALL have exactly these fields and nothing else: `version` (1), `id`, `source` (`url` with the hash removed, `title`, `analyzedAt`, `provider`, `model`, `truncated`), `terms` (`key`, `label`, `count`, `definition`, `definitionFrom` of `page` or `model`, `definitionQuote` when `page`), `relations` (`from`, `to`, `type`, `quote`), `dropped`. It SHALL NOT contain the page text, the snapshot, or any key.
1.9. `shared/ontology/model.js` SHALL export `validateRecord(value)` (true only for a version 1 record with every limit respected, used by apps before they trust stored data), `urlKey(url)` (the address without hash, so the same page maps to one key), and `buildGraph(record)` returning view-ready data: `nodes` (`key`, `label`, `count`, `degree`, `top` for the five most frequent), `edges` (`from`, `to`, `type`, `quote`), and `termByKey`.
1.10. `shared/ontology/study.js` SHALL export `buildStudyPrompt(record, keys)`, `parseStudy(reply, record, keys)`, and `studyQueries(record, keys)`:
  - the prompt SHALL include only the selected terms (at most 10, the most frequent first), their definitions, and the quotes of relations among them, never the page text;
  - `parseStudy` SHALL return at most 8 questions of 10 to 200 characters, each with at least one existing term key, and SHALL drop a question that contains a URL;
  - `studyQueries` SHALL return at most 3 search queries, each a term label, most frequent first.
1.11. `shared/ontology/study.js` SHALL also export `normalizeLinks(results)`, which keeps only `http` and `https` results and returns `{ title, url, host, snippet }` with the title clipped to 120 and the snippet to 240 characters.
1.12. All of this SHALL be pure and testable in Node with a fake `send`. No network, no keys.
1.13. `docs/shared-library.mdx` SHALL list the module, and its limits SHALL appear in `docs/limits.mdx`.

**Phase 1 leaves for later:** storage, any UI, any layout, the button, the setting, the web search call.

## Phase 2: reader Topics page (hand-written layout, no d3)

2.1. A reader setting `ontologyEnabled` (boolean, default `false`) SHALL be added to `READER_DEFAULTS`, shown as a toggle in the reader's settings ("Show Topics (analyze the page into a glossary and graph)"), and documented in `docs/settings.mdx`. WHEN it is off, the reader SHALL show no Topics button, read no page for it, open no page, and store nothing. The reader SHALL behave as before.
2.2. WHEN it is on, the side panel SHALL show an **Analyze topics** button. It SHALL be disabled, with a reason in its tooltip, when the tab is paused, no page text was read, or no language model is set up.
2.3. On click the panel SHALL read the page as for a question, call `analyzePage`, keep the result as an **unsaved draft** in `chrome.storage.session`, and open the Topics page (`reader/ontology.html`) with `createOptionsTabs({ ext: chrome, page: "ontology.html" })`. The panel's tab-activation filter SHALL ignore the Topics tab so opening it does not clear the chat. The draft lives only until the next analysis, or a browser restart.
2.4. While analyzing the panel SHALL show progress and allow cancel, and SHALL report `OntologyError` messages as plain text.
2.5. The Topics page SHALL apply the saved theme at load and follow a theme change made elsewhere.
2.6. The page SHALL show, for the open graph: the page title and address; the top terms with counts; a glossary, alphabetical, with a search box, each entry marked `from the page` or `from the model`; a details area for the selected node (definition, count, and each relation with its quote); and the graph.
2.7. **Graph.** An SVG built from DOM elements. Node size SHALL follow the term's count, the five top terms SHALL be filled with the accent color, and labels SHALL be readable on any theme. Edges SHALL carry an arrowhead, a line style per relation type, and a short text label. Long labels SHALL be shortened with the full text in the details.
2.8. **Interaction.** Pan (drag the background, arrow keys), zoom (wheel, pinch, **+**, **−**, **Reset** buttons), select nodes by click (click again to unselect), **Select all** and **Clear selection** buttons, and move a node by dragging it. Moved positions are not saved. Nodes SHALL be keyboard focusable with a text label for screen readers, and motion SHALL respect `prefers-reduced-motion`.
2.9. **Layout** SHALL be behind one function, `layout({ nodes, edges, width, height }) -> Map(key -> { x, y })`, synchronous and deterministic. Phase 2 provides the `static` layout (rings by degree, so the most connected terms sit nearest the center, with the same result every time). Pan, zoom, and selection SHALL NOT depend on the layout. A node drag SHALL be reported to the layout layer as a position change and nothing else.
2.10. **Save.** A **Save** button SHALL store the open draft as a saved graph in the extension's own IndexedDB, in the Topics page's origin and nowhere else. A graph with the same `urlKey` SHALL be replaced. At most 100 graphs SHALL be kept. Over that, Save SHALL fail with `You have 100 saved topic graphs. Delete one to save another.` The store SHALL be reader code behind this interface: `list()`, `get(id)`, `put(record)`, `remove(id)`, `clear()`, `count()`. Every record read back SHALL pass `validateRecord`, and a record that does not SHALL be ignored with a warning.
2.11. **Saved list.** The page SHALL list saved graphs (title, address, date, term count) newest first, and SHALL let the user open one, delete one, or clear all. Delete-all SHALL ask for confirmation.
2.12. The settings notice SHALL say that, when Topics is on, page text is sent to the chosen model provider to build the graph, and that saved graphs are kept on this device unencrypted until deleted.
2.13. No page content SHALL be written to the page, and no model call SHALL happen without a click.
2.14. Tests SHALL cover: settings default and toggle, button states, draft handling, store replace and cap and invalid records, the static layout (determinism and no overlap of node centers for 25 nodes), view building with `textContent` only (a fake DOM), theme class use (no color literals in the stylesheet except fallbacks), and that the panel ignores the Topics tab.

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

How reliably the models return valid structured output for this prompt, how good the terms and quotes are on real pages, the look of the view on each theme, and `d3-force` in this sandbox (the npm registry is blocked). The first needs a real-page trial in phase 1, and the others need Chrome.
