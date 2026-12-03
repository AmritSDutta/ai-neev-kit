# Requirements: More accurate highlighting in the Reader

## Introduction

`builtin_highlight_page` lets the model mark passages on the page. The model does the meaning-based choice; `highlightInPage` finds each exact quote in the live page and paints it with the CSS Custom Highlight API. A review found four places where a well-chosen quote is not found, or is marked where the user cannot see it.

User decision: do all four, as one feature spec and one PR. Clickable citations, next/previous navigation, colour groups, and highlighting from the Topics page are left for later.

## Requirements

1. **Visible first.** WHEN a quote matches only inside content that CSS hides (checked with `Element.checkVisibility()`, with the CSS visibility check on) THEN the result SHALL list it under `hidden`, not `matched`, and the tool result SHALL carry a note telling the model to say where the passage is instead of saying it is highlighted. `matched` SHALL count only visible matches. Hidden matches SHALL still be painted. The page SHALL never scroll to a hidden match. WHEN the browser has no `checkVisibility` THEN every match SHALL count as shown. Nothing on the page is opened or changed.
2. **Scroll to the main content.** WHEN there are visible matches THEN the page SHALL scroll to the first visible match inside the snapshot's container (`article`, else `main`, else `[role=main]`), else to the first visible match.
3. **Same word boundaries as the snapshot.** The page snapshot SHALL put a space before each table cell (`td`, `th`), so a row reads as words. `highlightInPage` SHALL treat `<br>` as a space, as the snapshot treats it as a new line. A quote across two cells or a line break SHALL match.
4. **Forgiving quote cleanup.** Before searching, the tool SHALL remove citation markers (`[pN]`, `[selection]`), Markdown `**` and backtick marks, and wrapping quote marks, and SHALL split a quote at an ellipsis (`…` or three or more dots) into parts, each searched on its own if it is 12 to 400 characters. At most 10 search strings per call. WHEN a quote is not found THEN it SHALL be tried once more without its final punctuation, if what remains is at least 12 characters. Every search string is still copied from the model's quote, so a paraphrase still matches nothing.
5. The in-page function SHALL stay self-contained (no imports or module constants). No new permission, setting, or dependency. The prompt and the tool description are unchanged. The docs (Answers, Page extraction) and the reader manual SHALL describe the new behaviour.
