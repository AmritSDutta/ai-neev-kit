// Turns a model reply written in Markdown into DOM elements.
// The text is parsed with markdown-it, and the token stream is walked to create elements.
// No HTML string is built and none is inserted, so every value goes through textContent.

import MarkdownIt from "markdown-it";
import { el } from "./dom.js";

// html: false makes raw HTML in a reply plain text. linkify stays off so bare words are never turned into links.
const md = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: false });

/** Open elements deeper than this stop the formatter, so the caller shows the original text. */
export const MAX_DEPTH = 50;

/** Elements a reply may create. Any other tag keeps its content and drops the element. */
const ALLOWED_TAGS = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "ul", "ol", "li", "blockquote",
  "table", "thead", "tbody", "tr", "th", "td",
  "strong", "em", "s",
]);

/** The only link schemes that become links. Everything else stays plain text. */
const SAFE_LINK = /^(?:https?:|mailto:)/i;

export function isSafeLink(href) {
  return typeof href === "string" && SAFE_LINK.test(href.trim());
}

/**
 * Builds the formatted view of `text` and returns it as one detached `div` whose children are the blocks.
 * Throws on any problem. The caller then shows the original text.
 */
export function renderMarkdown(doc, text) {
  const tokens = md.parse(String(text ?? ""), {});
  const root = el(doc, "div", "md-body");
  const stack = [{ node: root, wraps: false }];
  const top = () => stack[stack.length - 1].node;

  function open(node) {
    if (stack.length > MAX_DEPTH) throw new Error("Markdown is nested too deeply.");
    top().append(node);
    stack.push({ node, wraps: true });
  }

  /** Opens nothing, so the contents go into the current parent. Keeps `close` balanced. */
  function passthrough() {
    if (stack.length > MAX_DEPTH) throw new Error("Markdown is nested too deeply.");
    stack.push({ node: top(), wraps: false });
  }

  function close() {
    if (stack.length <= 1) throw new Error("Unbalanced Markdown tokens.");
    stack.pop();
  }

  function openTag(token) {
    const tag = token.tag;
    if (token.type === "paragraph_open" && token.hidden) return passthrough(); // tight list item
    if (token.type === "link_open") {
      const href = token.attrGet("href");
      if (!isSafeLink(href)) return passthrough();
      const link = el(doc, "a");
      link.setAttribute("href", href.trim());
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
      return open(link);
    }
    if (!ALLOWED_TAGS.has(tag)) return passthrough();
    const node = el(doc, tag);
    if (tag === "ol") {
      const start = Number.parseInt(token.attrGet("start"), 10);
      if (Number.isFinite(start) && start !== 1) node.setAttribute("start", String(start));
    }
    return open(node);
  }

  function inline(children) {
    for (const child of children ?? []) {
      if (child.nesting === 1) openTag(child);
      else if (child.nesting === -1) close();
      else if (child.type === "text" || child.type === "html_inline") top().append(child.content);
      else if (child.type === "code_inline") top().append(el(doc, "code", "", child.content));
      else if (child.type === "softbreak") top().append("\n");
      else if (child.type === "hardbreak") top().append(el(doc, "br"));
      else if (child.type === "image") {
        // Images are never fetched. Show what the reply says the image is.
        top().append(el(doc, "span", "md-image", child.content || child.attrGet("src") || ""));
      } else if (child.content) top().append(child.content);
    }
  }

  for (const token of tokens) {
    if (token.type === "inline") inline(token.children);
    else if (token.type === "fence" || token.type === "code_block") {
      const pre = el(doc, "pre");
      pre.append(el(doc, "code", "", token.content));
      top().append(pre);
    } else if (token.type === "hr") top().append(el(doc, "hr"));
    else if (token.nesting === 1) openTag(token);
    else if (token.nesting === -1) close();
    else if (token.type === "html_block" && token.content) top().append(el(doc, "p", "", token.content));
  }
  if (stack.length !== 1) throw new Error("Unbalanced Markdown tokens.");
  return root;
}
