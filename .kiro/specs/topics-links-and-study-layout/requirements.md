# Requirements: Topics, denser graph and a full-width Study section

> **Superseded in part by `.kiro/specs/fix-topics-relations-scoring-glossary/`.** Relations now come from the model (`origin` page or general) and the nearness levels and the Links control were removed; the record is version 3; there is no code fallback for topics.

## Introduction

The maintainer tried the Topics page on real pages. The topics, the glossary, and the suggested questions were good. Three things need to change:

1. **The graph has too few edges.** Phase 2 only linked a topic that no sentence linked, and only with its single strongest nearby link, to keep the picture clean. On real pages that leaves most topics with one edge or none.
2. **The Study section should be a full-width section** below the graph and above the saved graphs, not a box in the narrow side column.
3. **Questions and links need a "copy all"** next to each question's own Copy button.

This extends `.kiro/specs/ontology-topics/` (rule 1.8 for relations, 2.6 and S1 to S12 for the page and Study). Where this spec and that one differ, this one wins, and the earlier spec is updated to say so.

## Decisions

- Show **more** edges, and let the reader choose how many, instead of guessing one density that suits every page. The engine now records every relation it finds, with the **level** at which the two topics are near each other. The page shows the levels up to the one chosen.
- Weaker levels are drawn lighter, so more edges does not mean a tangle.
- The choice is a preference of the page and is remembered on this device. It is not a setting of the reader and it does not change what is saved.
- "Copy all" means the whole list as plain text. There is no download and no new permission.

## Requirements

### Relations and the record (`shared/ontology/`)

R1. A relation SHALL have a **level** from 1 to 4, by how close the two topics are on the page, and a pair SHALL have at most one relation, at its strongest level:
  - 1: in one sentence (typed by cue words, as before; `weight` is the number of such sentences);
  - 2: in one paragraph, in different sentences;
  - 3: in neighbouring paragraphs (a heading line between two paragraphs breaks the neighbourhood);
  - 4: in the same section, that is, under the same heading, but not in the same or a neighbouring paragraph. A page with no headings is one section.
  Levels 2 to 4 SHALL be type `related-to`, direction from the earlier mention to the later one, `weight` the number of such paragraphs, neighbouring pairs, or sections, and `evidence` the two sentences that mention the topics, joined with " … " and clipped to 300 characters.
R2. The engine SHALL record **every** relation it finds, at its strongest level, instead of only those that connect an otherwise unlinked topic. Relations SHALL be ordered by level, then by the heavier weight, then by name. At most 45 relations (`maxRelations`, the number of pairs of 10 topics) SHALL be kept.
R3. A title or heading line SHALL NOT create a relation (unchanged), and a topic contained in a longer topic SHALL NOT be related to it (unchanged).
R4. The record SHALL be **version 2**: every relation also has `level`. `validateRecord` SHALL accept a version 2 record, and a **version 1 record** (saved before this change, with no `level` on its relations) so graphs saved earlier still open. A version 1 relation SHALL be read as level 1. A version 2 record whose relation has no valid level, or a version 1 record whose relation has one, SHALL be refused.
R5. `buildGraph` SHALL give each edge its `level` (1 for a version 1 relation).
R6. The Study prompt SHALL use only the relations among the selected topics at level 1 or 2, at most 12 of them, so more recorded relations do not make the prompt long or noisy.

### The Topics page (`reader/`)

R7. The graph toolbar SHALL have a **Links** control with four choices: `Same sentence` (level 1), `Plus same paragraph` (2), `Plus neighbouring paragraphs` (3), and `Plus same section` (4). The default SHALL be 3. The choice SHALL be remembered on this device (page `localStorage`, key `ontologyLinkLevel`), and an unreadable or unknown stored value SHALL read as the default.
R8. Choosing a level SHALL show and hide edges only. It SHALL NOT redraw the graph, move any topic, or change the zoom, the pan, the selection, or a dragged position. The layout SHALL be computed from all relations, so the positions do not depend on the choice.
R9. An edge SHALL be drawn lighter the weaker its level (for example full strength for 1, then clearly fainter for 2, 3, and 4), by a class on the edge and a rule in the stylesheet. The legend SHALL say that lighter lines are topics that are only near each other.
R10. The details of a topic SHALL list only the relations that are shown at the chosen level, and SHALL say how many are hidden at that level, with a hint to change the Links control.
R11. WHEN the record has no relation at all the page SHALL still say so (unchanged). WHEN relations exist but all are hidden by the chosen level, the header note SHALL say so and point to the Links control.

### Study layout and copy all

R12. The Study section SHALL be one **full-width** section placed **below the graph area (the graph and its side column) and above the saved graphs**. It SHALL be hidden whenever no graph is open. It SHALL no longer be in the side column.
R13. Inside the section, the button, its hint, and the notice about what is sent SHALL be at the top. The results SHALL be in **two columns on a wide window**, the questions on the left and the reading links on the right, and one above the other on a narrow window (the same breakpoint as the rest of the page).
R14. The questions column and the links column SHALL each have a **Copy all** button in their heading row, shown only when there is something to copy. Each question keeps its own **Copy** button.
R15. **Copy all questions** SHALL copy a numbered list, one question per line (`1. …`). **Copy all links** SHALL copy, for each topic that has links, the topic's name on one line followed by one line per link, `- Title: address`, with a blank line between topics. Only `http` and `https` addresses that the search provider returned SHALL be in it.
R16. After a copy the page SHALL say `Copied.`; WHEN the browser refuses it SHALL say `Could not copy. Select the text and copy it by hand.` (unchanged for a single question).
R17. Everything else about Study SHALL stay as in `.kiro/specs/ontology-topics/` S1 to S12: results are not saved, they clear when another graph is opened, Cancel is immediate, links are only shown, and nothing from the model supplies a link.

### Tests, docs

R18. Tests SHALL cover: each level (including a section with and without headings), that every nearby pair is now recorded and ordered by level, the cap of 45, version 1 and version 2 validation (both ways), `level` in `buildGraph`, the Study prompt's relation limit, the Links control (default, choices, remembering, bad stored value), that changing it shows and hides edges without moving a node or the view, the lighter classes, the details count, the new position of the Study section, the two columns, and both copy-all texts.
R19. Docs SHALL be updated: `docs/shared-library.mdx`, `docs/limits.mdx` (and the drift test), `docs/reader/topics.mdx`, `docs/reader/try-it.mdx`, `USER_MANUAL_READER.md`, `docs/DECISIONS.md`, and the earlier spec where it differs.

## Out of scope

Saving the Links choice with a graph; a slider; changing the topics chosen or the glossary; a force layout (phase 3 of the earlier spec); curved edges; sending a question to the chat; downloading a file.

## Not verified yet

How dense is right for real pages, which only the maintainer can judge. The default of 3 is a guess. The Links control exists so the answer does not have to be a guess.
