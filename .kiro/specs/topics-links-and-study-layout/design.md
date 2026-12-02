# Design: Topics, denser graph and a full-width Study section

## The idea

Keep every relation the engine can find, say how near each one is, and let the page decide how many to draw. A fixed density cannot suit a three-paragraph note and a long article. The engine stays deterministic and complete; the reader chooses.

```
page text ─► sentences (each knows its paragraph and its section)
                │
                ▼
   level 1  one sentence            typed, weight = sentences
   level 2  one paragraph           related-to, evidence "A … B"
   level 3  neighbouring paragraphs related-to
   level 4  same section            related-to
                │   strongest level per pair, ordered by level, then weight; at most 45
                ▼
   record v2 ──► buildGraph ──► layout from ALL edges ──► draw all edges
                                       │                      │
                                       └── Links control: show edges with level ≤ N (class toggle, no redraw)
```

## `shared/ontology/`

**`build.js`.** `preparePage` gives each sentence `block` (its line), and now `section` (a counter that goes up at each heading line). `buildRelations` keeps the existing level 1, 2, and 3 logic and adds level 4: for each section, every pair of kept topics present in it, counting sections. A pair's relation is the strongest level it has. The "connect only isolated topics" step of phase 2 is removed: all pairs are kept, up to `maxRelations`. The sort is level, then weight (heavier first), then name.

**`model.js`.** `RECORD_VERSION = 2`. `validateRecord` accepts versions 1 and 2:

| | version 1 (saved earlier) | version 2 (new) |
| --- | --- | --- |
| relation keys | `from, to, type, evidence, weight` | those, plus `level` (integer 1 to 4) |
| meaning of a relation | level 1 for every one | as in R1 |

Anything else is refused, as before (an extra field, a missing field, a `level` on version 1, no `level` on version 2). `buildGraph` adds `level` to each edge (1 for version 1). `maxRelations` goes from 20 to 45; a version 1 record has at most 20, so it stays valid.

**`study.js`.** `buildStudyPrompt` keeps only relations with `level <= 2` among the selected topics, strongest first, at most 12 (`STUDY_LIMITS.maxRelationLines`).

## `reader/`

**Links control** (`reader/ontology/links.js`, pure): `LINK_LEVELS` (the four labels), `DEFAULT_LEVEL = 3`, `readLevel(raw)` (a stored value to a level, the default when it is not 1 to 4), `visibleRelations(relations, level)`, and `hiddenCount(relations, level)`. The page reads and writes `localStorage["ontologyLinkLevel"]` inside a try/catch, so a browser that refuses storage just uses the default each time.

**`graph.js`.** Every edge group gets `edge-level-N`. `view.setMaxLevel(n)` adds or removes `edge-hidden` (`display: none`) on the edge groups. Nothing is rebuilt and no node moves, so the zoom, the pan, the selection, and a dragged position stay as they are (R8). The layout is built from `graph.edges`, which is every relation, so the picture does not shift when the control changes.

**`ontology.css`.** `.edge-level-2 .edge-line`, `-3`, and `-4` get a lower `stroke-opacity` (about 0.85, 0.65, 0.45), `.edge-level-N .edge-label` likewise, and `.edge-hidden { display: none; }`. Colors stay theme variables. A legend entry, "lighter: only near each other", uses the same opacity.

**`view.js`.** `renderDetails` takes `{ maxLevel }`. It lists the relations at that level or stronger and says `N more hidden at this level` when some are not shown. `notesFor` gets the new "relations exist but all are hidden" case through a `maxLevel` option. `renderStudy` now returns two columns inside `.study-columns`, each with a heading row holding the **Copy all** button. `questionsText(items)` and `linksText(groups)` are pure and exported.

**`ontology.html`.** The Study `<section>` leaves the side column and becomes a direct child of the page, after the workspace and before the saved graphs, with `hidden` set and cleared together with the workspace. The graph toolbar gets the `Links` `<select>`.

**`ontology.css` layout.** `.topics-study` is a full-width card. `.study-columns` is a two-column grid at 901 px and wider, one column below it.

## Risks

| Risk | Handling |
| --- | --- |
| More edges make a tangle | Weaker levels are lighter, the control hides them, and the default is 3, not 4. The earlier phase-2 tangle came from showing everything at full strength. |
| Level 4 on a page with no headings joins every pair | It is off by default, and it is the weakest and faintest. The label says "same section". |
| A version 1 graph saved earlier | Still valid, read as level 1. A test saves and opens one. |
| The Study prompt grows with more relations | Only level 1 and 2 relations among the selected topics, at most 12 lines. |
| 45 relations in a record | 45 short sentences at most 300 characters each is a few kilobytes. The 100-graph cap still holds the store to well under a few megabytes. |
| The guess of the default | The control exists for exactly this. |

## Tests

New and changed tests: `tests/ontology-build.test.mjs` (levels, ordering, the cap, sections with and without headings, the removal of the isolation rule), `tests/ontology-model-study.test.mjs` (versions 1 and 2, `buildGraph` level, the prompt's relation limit), `tests/ontology-view.test.mjs` (lighter classes, hiding without moving, details count, the copy-all texts, the two columns), `tests/ontology-page.test.mjs` (the Study section's place in the page and its hidden state, the Links control, remembering, a bad stored value, the stylesheet's rules, no color values), and `tests/ontology-study.test.mjs` (copy all).

The page is also run in headless Chromium, as in phase 2, to see the denser graph at each level, the layout of the Study section on a wide and a narrow window, and Copy all (which may be refused in a headless browser, so the refusal message is checked too).
