# Design

## Approach
`markdown-it` normally returns an HTML string (`md.render`). Putting that string in the page needs `innerHTML`, which this repo forbids (C5, and `tests/ui.test.mjs` fails on it). So the formatter uses the same library but reads its **token stream** (`md.parse(text, {})`) and builds DOM nodes. The result is the same formatting as `md.render`, with no HTML string.

Alternative considered: `md.render` and then sanitize the string and parse it with `DOMParser`. Rejected: it needs a hand-written HTML sanitizer, adds a second parser, and `DOMParser` is not in the Node test environment.

## New file: `shared/ui/markdown.js`
```js
import MarkdownIt from "markdown-it";

const md = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: false });
// Images are never fetched; links only for http, https, mailto.
const SAFE_LINK = /^(https?:|mailto:)/i;

/** Returns a detached `div` whose children are the blocks. Throws on any problem; the caller falls back to plain text. */
export function renderMarkdown(doc, text) { ... }
```
- `md.parse(text, {})` returns block tokens. The renderer walks them with a small stack and creates elements through the existing `el(doc, tag, className, text)` helper.
- Block tokens: `heading_open` (h1..h6), `paragraph_open`, `bullet_list_open`, `ordered_list_open` (keeps `start`), `list_item_open`, `blockquote_open`, `hr`, `fence` and `code_block` (`pre > code`, text only), `table_open`, `thead`, `tbody`, `tr`, `th`, `td`. Tight-list paragraphs (`token.hidden`) are not wrapped in `<p>`.
- Inline tokens (`inline.children`): `text`, `softbreak` (a space or newline), `hardbreak` (`<br>`), `code_inline`, `strong_open`, `em_open`, `s_open`, `link_open` and `image`. `html_inline` and `html_block` do not occur with `html: false`; if one appears it is added as text.
- Unknown token types are skipped, but their text children are kept, so no content is lost.
- Links: `href` is checked with `SAFE_LINK`. If it fails, the label is added as plain text. If it passes, create `<a href target="_blank" rel="noopener noreferrer">`.
- Images: add `alt` text (else the `src` text) as a `span`. No `<img>` is ever created.
- Depth guard: the walker counts open elements. Above 50 it throws, which triggers the fallback.
- No `innerHTML`, no `style`.

## Change: `shared/ui/chat.js`
In `appendAssistant`:
```js
const body = el(doc, "div", "msg-text");
setReplyContent(body, text);   // formatted, or original on any failure
bubble.append(body);
```
```js
function setReplyContent(node, text) {
  const raw = String(text ?? "");
  try {
    const blocks = [...renderMarkdown(doc, raw).children];
    if (raw.trim() && !blocks.length) throw new Error("empty");
    node.append(...blocks);
    node.className = "msg-text md";
  } catch {
    node.replaceChildren();
    node.textContent = raw;      // original text, as before
  }
}
```
- `node.append(fragment)` happens only after a full, successful build, so a failure never leaves half a reply.
- `trace`, history, and `noteStar` still receive `text` (the original).
- The header comment of `chat.js` ("Every value is rendered with textContent") changes to say assistant replies go through `markdown.js`, which also uses only `textContent`.

## CSS: `shared/ui/chat.css`
Rules scoped under `.msg-text.md`:
- `p, ul, ol, pre, blockquote, table` get a small bottom margin; `:first-child` top margin 0, `:last-child` bottom margin 0.
- `h1..h6` at 1.15em to 1em, bold. `ul, ol` indent 1.25em.
- `code` and `pre`: monospace, `var(--bg-muted)`-style theme variable (use the existing variables in `theme.css`), `pre { overflow-x: auto }`.
- `table { display: block; overflow-x: auto; border-collapse: collapse }`, cells with a thin `var(--border)` border.
- `blockquote`: left border, muted text. `a`: `var(--accent)`.
- `overflow-wrap: anywhere` on the block so long words and addresses wrap.
- Plain-text fallback keeps today's `.msg-text` style (`white-space: pre-wrap`). The `.md` class turns `pre-wrap` off, because Markdown supplies its own breaks.

## Dependency and build
- `npm install markdown-it` (adds it to `dependencies`, so the "one dev dependency" statement changes).
- `scripts/build.mjs` needs no change: esbuild already uses `bundle: true`, `format: "iife"`, and resolves `node_modules`. The bundle is checked against the CSP (no `eval`, no `new Function`); `markdown-it` has neither.
- `scripts/check.mjs`: if it asserts the dependency list, allow `markdown-it`.
- `tests/ui.test.mjs`'s source scan covers `shared/ui/`; `markdown.js` must pass it unchanged.

## Tests (Node, existing fake DOM in `tests/dom-fake.mjs`)
- Heading, bold, list, code fence, table, and link produce the right elements.
- `<script>alert(1)</script>` and `<img src=x onerror=...>` show as literal text; no `script` or `img` element exists.
- `[x](javascript:alert(1))`, `data:` and `file:` links are plain text; `https:` links have `target` and `rel`.
- Image becomes alt text; no `img` element.
- A forced failure (stubbed `renderMarkdown` that throws, and an over-deep nested list) shows the original text in `.msg-text`, with the footer and star intact.
- `onTrace` receives the original Markdown text.
- A plain one-line reply renders as one paragraph with no extra wrapper elements beyond `p`.
- The renderer returns a `div` instead of a `DocumentFragment`, because the test fake DOM has no fragments.

## Risks
- The user asked for `md.render`. This design uses `md.parse` on purpose (see Approach). The output formatting is the same.
- Bundle size grows by roughly 100 KB per extension (markdown-it plus its small dependencies). Acceptable for a side panel; confirm after the build.
- The fake DOM in tests may not support everything the renderer needs; the renderer sticks to `createElement`, `append`, `setAttribute`, and `textContent`.
