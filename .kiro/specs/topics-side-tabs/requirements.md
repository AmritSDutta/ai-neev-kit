# Requirements: Topics side column as tabs

## Introduction

The Topics page shows Top terms, Details and Glossary as three boxes stacked in the side column. The user asked for them as tabs, one shown at a time.

User decisions: Details opens first; selecting a topic switches to Details ("yes if it is not complex"); its own small spec and PR.

## Requirements

1. WHEN the Topics page shows a graph THEN the side column SHALL be one panel with three tabs, in this order: Top terms, Details, Glossary, and only the selected tab's content SHALL be shown.
2. WHEN the page opens or another graph is opened THEN the Details tab SHALL be selected.
3. WHEN the user selects a topic (adds it to the selection) from the graph, the top terms, or the glossary THEN the Details tab SHALL be selected. Unselecting a topic, Select all, and Clear selection SHALL NOT change the tab.
4. WHEN a tab is selected THEN it SHALL work like the settings page tabs: a click selects it; with a tab focused, ArrowLeft, ArrowRight, Home and End move between tabs; the tabs have `role="tablist"`, `role="tab"` with `aria-selected` and `aria-controls`, and the panels `role="tabpanel"` with `aria-labelledby`; only the selected tab is in the tab order.
5. WHEN the user switches away from Glossary and back THEN the search text and its filter SHALL stay.
6. WHEN the window is wide THEN the tab panel SHALL scroll inside itself when its content is long, so the side column is no taller than the graph area. WHEN the window is 900px or narrower THEN the panel SHALL sit under the graph as today, with the tabs kept.
7. WHEN the work ships THEN the Topics docs and the reader manual SHALL say how the tabs work. No new dependency or permission, plain JS, `textContent` only, theme CSS variables only, no color values in `reader/ontology.css`. Nothing is stored for this feature.
