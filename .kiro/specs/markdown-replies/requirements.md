# Requirements: Humanized (Markdown) model replies

## Introduction

Model replies arrive as Markdown text (`# Title`, `**bold**`, lists, code fences, tables, links). Today the agent and reader side panels show that text raw, so users see the markup characters. Replies in both extensions should be shown as formatted text, using the `markdown-it` library:

```js
import MarkdownIt from 'markdown-it'
const md = new MarkdownIt()
const result = md.render('# markdown-it rulezz!')
```

If formatting fails for any reason, the reply is shown as the original text. Both extensions get this from one change in `shared/ui/chat.js`.

## Requirements

### 1. Formatted replies
1.1 WHEN the model replies THEN the system SHALL parse the reply text as Markdown with `markdown-it` and show the result in the assistant bubble: headings, paragraphs, bold, italic, inline code, code blocks, ordered and unordered lists, block quotes, horizontal rules, tables, and links.
1.2 The same formatting SHALL apply in the agent and in the reader.
1.3 Only assistant replies SHALL be formatted. User messages, tool cards, errors, chips, and the "Thinking…" label stay plain text.

### 2. Fallback to the original text
2.1 IF parsing or building the formatted view throws an error THEN the system SHALL show the original, unmodified reply text in the bubble, as it is shown today. No error SHALL be shown to the user for this.
2.2 IF the formatted view comes out empty for a non-empty reply THEN the system SHALL show the original text.
2.3 A formatting failure SHALL NOT affect the footer, star, tracing, or history.

### 3. Safety
3.1 Model output is untrusted. Raw HTML in a reply SHALL be shown as literal text, never as markup (`html: false`).
3.2 The system SHALL NOT use `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`. The formatted view SHALL be built from DOM elements, with all text set by `textContent`. This keeps rule C5 and the existing ban test in `tests/ui.test.mjs`.
3.3 Links SHALL be created only for `http`, `https`, and `mailto` addresses. Any other scheme (`javascript:`, `data:`, `file:`, `vbscript:`) SHALL be shown as plain text, not as a link.
3.4 Links SHALL open in a new tab with `rel="noopener noreferrer"`.
3.5 Images SHALL NOT be loaded. An image in a reply SHALL be shown as its alt text, or as its address when there is no alt text. This stops a reply from making the browser call a third-party address.
3.6 No inline styles, no inline scripts, and no remote resources (CSP rules C4 and C5 stay in force).
3.7 Nesting SHALL be bounded so that a hostile reply cannot freeze the panel: the Markdown parse uses markdown-it's default nesting limit, and the renderer SHALL stop formatting (rule 2.1) rather than recurse without bound.

### 4. What stays original
4.1 The text passed to `onTrace`, to the conversation history, and to the reader's note star SHALL be the original Markdown text, not the formatted view.
4.2 `appendAssistant(text, usage, info)` SHALL keep its signature.

### 5. Look
5.1 Formatted content SHALL use the theme's colors, work in light and dark themes, and wrap long lines. Code blocks and tables SHALL scroll sideways inside the bubble, not widen the side panel.
5.2 Headings SHALL be only slightly larger than body text, so the side panel does not look like a document.
5.3 The first block SHALL have no top margin and the last block no bottom margin, so a one-line reply looks the same size as today.

### 6. Dependency
6.1 `markdown-it` SHALL be added with `npm install markdown-it` and bundled into each extension by `esbuild`. No library is loaded at run time from the network.
6.2 This is the first runtime dependency. `.kiro/steering/project.md` (C3), `README.md`, `docs/DECISIONS.md`, and the docs SHALL be updated to say so.
6.3 `npm run build`, `npm test`, and `npm run check` SHALL still pass. `npm run package` SHALL include the bundled library.
