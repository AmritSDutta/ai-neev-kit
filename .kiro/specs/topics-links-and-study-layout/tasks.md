# Implementation Plan

One pull request. Each task names the requirements it covers.

- [x] 1. `shared/ontology/build.js`: a section number on each sentence; level 4; remove the "isolated topics only" step; keep every pair at its strongest level; order by level, weight, name; `maxRelations` 45. _R1 to R3_
- [x] 2. `shared/ontology/model.js`: record version 2 with `level`; accept version 1 (no `level`) and version 2; refuse the mixed cases; `buildGraph` gives each edge a `level`. `common.js`: `maxRelations` 45. _R4, R5_
- [x] 3. `shared/ontology/study.js`: the prompt uses only level 1 and 2 relations among the selected topics, at most 12. _R6_
- [x] 4. `reader/ontology/links.js` (the four levels, the default, reading a stored value, visible and hidden counts). _R7, R10_
- [x] 5. `reader/ontology/graph.js`: `edge-level-N` classes and `setMaxLevel` that toggles `edge-hidden` without a redraw. `ontology.css`: lighter edges, the hidden class, the legend entry. _R8, R9_
- [x] 6. `reader/ontology/view.js`: `renderDetails` with `maxLevel` and the hidden count; the "all hidden" note; `renderStudy` in two columns with **Copy all**; `questionsText` and `linksText`. _R10, R11, R13 to R16_
- [x] 7. `reader/ontology.html`, `ontology.css`, `ontology.js`: move the Study section to full width between the workspace and the saved graphs, hidden with the workspace; the **Links** control wired to the graph and the details and remembered; copy-all handlers. _R7, R8, R12 to R17_
- [x] 8. Tests as in R18. Update the tests that assumed version 1, 20 relations, or the isolation rule.
- [x] 9. Run the page in headless Chromium at each level, wide and narrow, with Study results and Copy all. Fix what it shows. _R8 to R16_
- [x] 10. Docs as in R19, and update `.kiro/specs/ontology-topics/` where it differs (rule 1.8, 2.6, S3 and S4 layout).
