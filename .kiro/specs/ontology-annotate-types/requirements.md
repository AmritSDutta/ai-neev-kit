# Requirements: Topics Annotate and two new relation types

## Introduction

A topic graph has a name, a definition, and relations for each topic. The user asked for an Annotate button that adds short details per topic on demand, and for two more relation types.

User decisions:
- Annotate always covers the full graph.
- Only the existing graph is sent, never the page text (option C). The details come from the model's general knowledge and are labelled that way.
- Annotations appear under the topic in Details only: not in the glossary, and not on the node.
- Study uses a topic's annotations as context when they exist.
- Keep causes and uses; add contrasts-with and requires.
- The saved record has a single version, 1, because no record version has been released yet.

## Requirements

1. WHEN a graph is open and a model is set up THEN the Topics toolbar SHALL offer an Annotate button next to Select all, Clear selection and Save. With no graph or no model it SHALL be disabled. Its tooltip SHALL say that topic names, definitions and relations are sent, not the page.
2. WHEN the user clicks Annotate THEN the page SHALL make one model call, with no tools and no history, carrying every topic with its definition and the graph's relations, and no page text. While the call runs the button SHALL read Cancel, and a click SHALL stop it and ignore the answer.
3. WHEN the reply arrives THEN code SHALL keep only items for topics of the graph (matched by name, ignoring case and plural forms), at most 3 distinct items per topic, each at most 120 characters. Topics annotated again replace their earlier items; others are kept. WHEN nothing usable remains THEN the page SHALL show a plain error and change nothing.
4. WHEN annotations were added THEN the graph SHALL count as unsaved, so Save stores them with it. WHEN another graph is opened or the graph is closed during a call THEN the answer SHALL be ignored.
5. WHEN a topic with annotations is shown in Details THEN an "Annotations" section SHALL list them as text, followed by "General knowledge, not from this page." The glossary and the graph SHALL NOT show annotations.
6. WHEN Study runs on topics that have annotations THEN its prompt SHALL list them under each topic, marked "(general knowledge)". They SHALL NOT change the question scoring.
7. The relation types SHALL be: is-a, part-of, causes, uses, requires, contrasts-with, related-to. The topics prompt SHALL give a short meaning for each. Page cues "requires", "relies on", "depends on" (and "required by", "needed by" reversed) SHALL give `requires`. "unlike", "in contrast to", "as opposed to", "compared with/to", "versus", "vs", "differs from", "different from" SHALL give `contrasts-with`.
8. `contrasts-with` has no direction: its edge SHALL have no arrowhead and its label SHALL be "vs". `requires` SHALL have its own line style. Every type SHALL differ by line style as well as colour, and the legend SHALL list both new types.
9. The saved record SHALL be version 1, the only version, with an `annotations` object (topic key to 1 to 3 strings). Records of any other shape are refused; the user can use Delete all.
10. WHEN the work ships THEN the Topics docs, the shared library docs, the security page and the reader manual SHALL describe Annotate and the types. No new dependency or permission, plain JS, `textContent` only, theme CSS variables only, and no `chrome.*` in `shared/`.
