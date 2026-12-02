# Design: Ontology (Topics)

## How the pieces fit

```
reader side panel                    reader Topics page (ontology.html)
─────────────────                    ──────────────────────────────────
Analyze topics ──► extractPage       draft (storage.session) ──► view
      │                │                                           │
      │                ▼                                           ├─ glossary, terms, details
      │        shared/ontology/                                    ├─ graph (layout + interact)
      │        analyze ─► schema ─► record v1                      ├─ Save ──► reader/ontology/store (IndexedDB)
      │                                                            └─ Study ──► shared/ontology/study
      └─ draft ──► open page                                                     ├─ model call (questions)
                                                                                 └─ web search (links)
```

`shared/ontology/` makes and checks data. Everything the user sees or touches is reader code. A phase never changes a contract that an earlier phase fixed; the contracts are listed below.

## Contracts fixed in phase 1

These are the seams between phases. Changing one after phase 1 needs a version bump.

**1. The record (version 1).**

```json
{
  "version": 1,
  "id": "string",
  "source": { "url": "https://example.com/a", "title": "…", "analyzedAt": "2026-12-02T10:00:00Z",
              "provider": "gemini", "model": "…", "truncated": false, "analyzedChars": 11800,
              "mode": "model", "short": false },
  "terms": [
    { "key": "session-timeout", "label": "session timeout", "count": 7,
      "score": 0.82, "inTitle": true, "definition": "…", "definitionFrom": "page" }
  ],
  "relations": [
    { "from": "session-timeout", "to": "idle-connection", "type": "causes", "evidence": "…", "weight": 2 }
  ],
  "dropped": 3
}
```

No page text, no snapshot, no model reply, no keys. A record holds 5 to 10 terms (fewer only when the page has fewer, with `source.short` true) and at most 20 relations.

**2. View data** (`buildGraph(record)`): `nodes[{ key, label, count, degree, top }]`, `edges[{ from, to, type, evidence, weight }]`, `termByKey`. Views read this and never touch a record's raw arrays.

**3. The layout interface.** `layout({ nodes, edges, width, height }) -> Map(key -> { x, y })`. Synchronous, deterministic (same input, same output), no DOM, no randomness. The static layout (phase 2) and the force layout (phase 3) both implement it.

**4. The store interface** (reader-owned, phase 2): `list()`, `get(id)`, `put(record)` (replaces the record with the same `urlKey`), `remove(id)`, `clear()`, `count()`.

**5. Settings keys:** `ontologyEnabled` (phase 2), `ontologyLayout` (phase 3, `"static"` or `"force"`).

**6. Interaction is independent of layout.** `interact.js` owns pan, zoom, and selection. Node drag emits `onNodeMove(key, x, y)` to the layout layer and does nothing else, so a static layout can simply store the new position and a force layout can pin the node and re-settle.

## Phase 1: `shared/ontology/`

The model's only job is to name 5 to 10 topics. Code does everything else, so a weak model gives a thinner graph and never a broken one.

```
page snapshot ─► digest (title + headings + text cut to 12,000 chars) ─► model: {"topics": [...]}
                                                                              │
                                              readTopics (tolerant) ◄─────────┘
                                                     │ candidates (≤ 30)
        no usable reply ─► code candidates ──────────┤
                                                     ▼
          ground & count ─► merge variants ─► score & select (5 to 10) ─► glossary sentence
                                                                          └► relations by sentence co-occurrence
                                                                                     ▼
                                                                                  record v1
```

| File | Exports |
| --- | --- |
| `common.js` | `OntologyError`, `RELATION_TYPES`, `ONTOLOGY_LIMITS`, `KEEP_RULE` (re-exported by `analyze.js`) |
| `analyze.js` | `analyzePage`, `buildDigest`, `buildTopicsPrompt` |
| `read.js` | `readTopics(reply)`, `readQuestions(reply)`: the one tolerant reader both use |
| `text.js` | `normalizeForMatch`, `splitSentences`, `countOccurrences`, `variantsOf`, `slugKey`, `clipText` |
| `build.js` | `buildRecord({ candidates, snapshot, mode, meta })` (grounding, merging, scoring, selection with the top-up to 5, glossary sentences, relations and cue words), `codeCandidates(snapshot)`, `countGrounded`, `CUE_TABLE` |
| `model.js` | `validateRecord`, `urlKey`, `buildGraph` |
| `study.js` | `buildStudyPrompt`, `parseStudy`, `studyQueries`, `normalizeLinks`, `STUDY_LIMITS` |

**Why this split.** A strong model, a small local model, and a model that wraps its answer in prose should all produce a usable result. The prompt asks one easy thing in plain words, with one example and no schema language. The reader accepts a bare list, bullets, objects with any key name, and JSON surrounded by chatter. Everything that needs to be right (counts, keys, ranking, the glossary, relations, types, evidence, limits) is computed by code from the page text, so it is the same every time for the same inputs. Nothing from the model is trusted for a number, a quote, a key, a type, or a URL.

**Folding.** `normalizeForMatch` lowercases, collapses whitespace, folds curly quotes and dashes to plain ones, and drops soft hyphens and zero-width spaces. A topic matches when its folded label, or the label with a trailing `s` or `es` added or removed, occurs as whole words in the folded page text. This is the same kind of folding the reader's highlight finder does, on a plain string. It is a separate implementation because that finder runs inside the page and must be self-contained. A test compares the two on the same strings.

**Selection and the 5 to 10 range.** Score is a fixed formula of model rank, count, and title or heading presence. Rule 1.6 keeps a topic if it occurs twice, is in the title or a heading, or is in the model's first five. At most 10 are kept. If fewer than 5 survive, grounded candidates from `codeCandidates` fill up to 5. A page that has fewer than 5 returns fewer, marked `short`. Nothing ungrounded is ever added.

**Glossary.** One sentence from the page per topic. A sentence where the topic is the subject of a definition pattern ("X is", "X means", "X refers to", "X consists of") wins. Otherwise the first sentence that says something about it; a heading that is only the term uses the sentence after it. Clipped at a word boundary. No model-written definitions in this version.

**Relations.** By how close two kept topics are: one sentence (typed by English cue words found between the two mentions, ignoring a cue right after a negation; `weight` is the number of such sentences; the evidence is the sentence), one paragraph in different sentences, or neighbouring paragraphs (both `related-to`, evidence the two sentences joined with "…"). A pair gets one relation at its strongest level. The weaker two only connect a topic that no sentence links, one link each, so a sparse page still has a graph and a dense page is not a tangle. Titles and headings never create a relation, and a heading line breaks the neighbourhood of two paragraphs. The cue table lives in `build.js`, with one test per type. These rules are coarse by design: they never invent a relation from nothing, and every relation shows the passage it comes from, but they miss relations that span several sentences, they type only English cues, and a nearness link can join two topics that are only near each other.

**Fallback.** If no topic in the reply is on the page after one retry, `codeCandidates` supplies the candidates (frequent one-to-three-word phrases, then the title and headings when they are one to three words long) and the same steps run, with `source.mode` set to `code`. A provider or network error is never turned into a fallback, because that would hide a setup problem.

**Errors** are `OntologyError` with fixed messages. They never include the reply or any key. Network and provider errors pass through the shared chat error path, which already redacts secrets.

**Study.** `buildStudyPrompt` sends the selected topics, their definitions, and the evidence sentences among them, not the page. The reply is read by the same tolerant reader. The code, not the model, attaches term keys to each question by finding which selected labels occur in it. `studyQueries` returns the topic labels. The web calls themselves are made by the reader through `executeWebTool`, so `shared/ontology/` stays free of provider logic.

**Limits** live in `ONTOLOGY_LIMITS` and `STUDY_LIMITS` and are documented in `docs/limits.mdx` (and added to the drift test's `LIMITS` list, which then enforces that every constant has a row).

**Tests** (`tests/ontology-*.test.mjs`): a table of replies standing for models of different strength (clean object, bare array, bullets, prose around JSON, code fence, wrong key names, array of objects, extra fields, trailing commas, only invented topics, empty, over 100 items) with a fixed expected result for each; the 5 to 10 range (top-up, a short page, the cap); one test per cue-word type; folding and plural merging; the fallback; keys for non-Latin labels; tampered records; and a check that two runs with the same input give the same record.

## Phase 2: reader

**New files**

| File | Role |
| --- | --- |
| `reader/ontology.html`, `ontology.js`, `ontology.css` | The page. The stylesheet uses theme variables only. |
| `reader/ontology/view.js` | Builds the terms, glossary, details, and saved list, all with `textContent`. |
| `reader/ontology/graph.js` | Builds the SVG from `buildGraph` data and a layout result. |
| `reader/ontology/layout-static.js` | The `static` layout. |
| `reader/ontology/interact.js` | Pan, zoom, selection, and node drag. |
| `reader/ontology/store.js` | The IndexedDB store behind the interface above. |
| `reader/ontology/draft.js` | The unsaved draft in `chrome.storage.session`. |

**Changed files (small):** `reader/store.js` (default), `reader/options.js` (toggle), `reader/sidebar.html` and `sidebar.js` (button, handler, tab filter), `scripts/build.mjs` (page entry), `docs/settings.mdx` and the other docs of requirement A7, and the few tests that list the reader's pages or assert its settings.

**Static layout.** Sort nodes by degree, then count, then key. Put the highest-degree node at the center and the rest on concentric rings, spacing ring radius by label width, with angles spread evenly. It is simple and gives the same picture every time. It will not be pretty for dense graphs, which is what the phase 3 gate checks.

**Draft.** `chrome.storage.session` is memory only and is cleared when the browser restarts. The panel writes the draft there and the page reads it, so the unsaved analysis never touches disk. The reader's storage-access setting for session storage is checked at implementation time, since the agent restricts it.

**Store.** One IndexedDB database in the page's own origin, one object store keyed by `urlKey`. `put` replaces by key, so there is one graph per page by construction. The cap of 100 is checked on `put` for a new key.

**Theme.** `ontology.css` defines every rule with `var(--…)` from `shared/ui/theme.css`. SVG parts get classes (`node`, `node-top`, `node-selected`, `edge-is-a`, `edge-part-of`, and so on), and the code sets only geometry (`cx`, `cy`, `r`, `x1`, `y1`, `d`) as attributes. A label gets a halo with `paint-order: stroke` and the background color so it stays readable over lines. Relation types differ by `stroke-dasharray` and marker shape as well as color. The page loads `shared/ui/theme.css`, calls `applyTheme`, and listens for the setting changing, as the settings page does.

**Accessibility.** Nodes are focusable groups with a text label; the selected state is exposed with `aria-pressed`. Everything the graph shows is also in the glossary and details, so the graph is never the only way to read it.

**Tests:** as listed in requirement 2.14. Screenshots in all six themes are taken in headless Chromium from a static preview page that renders the view from sample data, and attached to the pull request. They are for review and are not an automated check.

## Phase 2.1: Study

**New file:** `reader/ontology/study.js` (the page's side: collects the selected keys, calls the model and the web tools, renders the result). The pure parts are already in `shared/ontology/study.js`.

**Flow.** Selected keys from the interaction layer, capped to the 10 most frequent. Reset the web budget. Start the model call and the searches together with `Promise.allSettled` so one failure doesn't hide the other. Render questions and links into separate areas.

**Web search.** The page checks `activeWebIntegration(settings)`. When it returns a provider, it runs that provider's search tool through `executeWebTool` with `{ query }`, once per query from `studyQueries`. It uses `normalizeLinks` on the result. The search tools are read-only and are not subject to the fetch approval bar, because the page only shows the links and never fetches them.

**Settings and keys.** The page reads settings through `createReaderStore()`, which uses the same IndexedDB vault as the panel, so provider keys decrypt in this page as they do in the options page.

**Tests:** as listed in S10, with a fake `send` and fake web tools.

## Phase 3: `d3-force` (conditional)

**Gate.** Described in requirement 3.1. The evidence is screenshots on at least three real pages across the six themes, and a short written verdict in the pull request that closes phase 2.1.

**If started.**
- `reader/ontology/layout-force.js` implements the layout interface with `forceSimulation`, `forceLink`, `forceManyBody`, `forceCenter`, and `forceCollide`, started from positions derived from each key's hash, run for a fixed number of ticks (about 300), and then read. `onNodeMove` sets `fx` and `fy`, runs a few more ticks, and returns the new positions.
- `ontologyLayout` chooses between `layout-static.js` and `layout-force.js` in one place (`reader/ontology/layouts.js`), with the fallback on any error.
- Only `layout-force.js` imports `d3-force`. A test checks this.
- The dependency decision (C3), the lockfile, and the docs listed in requirement 3.2 go in the same pull request.

**Why it stays optional.** The force layout helps most on dense graphs. With one graph per page and at most 10 topics, the static layout may be enough, and a second runtime dependency, bundled whether or not the setting is on, is a cost to justify.

## Risks and how each phase handles them

| Risk | Handling |
| --- | --- |
| Models differ a lot in what they return | The model names topics only. The reader of its reply is tolerant, everything else is computed by code, and a code-only fallback exists. Phase 1 is tried on real pages and with more than one model before the format is final. |
| A good topic is dropped because the page words differ ("sessions" versus "session") | Plural folding, case and punctuation folding, the top-up to 5 from code candidates, and the dropped count, so the effect is visible. More folding can be added without changing the record. |
| The rule-based glossary and relations are coarse | They only use what is on the page, never invent, and show the evidence sentence. The trial in phase 1 judges them, and a later optional model step can be added behind the same record. |
| Page-derived data stored on disk | Explicit Save only, one graph per page, a cap of 100, Delete and Clear all, a notice that it is stored unencrypted. Encrypting saved graphs with the vault is a possible later change. |
| The graph looks poor in some themes | Colors come only from theme variables, meaning never relies on color alone, and screenshots in all six themes are reviewed in phase 2. |
| The force layout makes the picture change run to run | Fixed ticks and hash-based starting positions, with a determinism test. |
| Study links point to bad pages | Links come only from the search provider, are shown with their host, are never fetched, and open in a new tab with `noopener noreferrer`. |
| A hostile page steers the analysis | The prompt marks the text as untrusted. Output is only data, validated and grounded. Nothing in it is executed, and nothing is rendered as HTML. |
