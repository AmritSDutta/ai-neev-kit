import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  highlightInPage, executeHighlightTool, getHighlightTools, isHighlightTool, resetHighlightToolBudget, HIGHLIGHT_TOOL_NAME, HIGHLIGHT_LIMITS,
} from "../reader/highlight.js";
import { buildReaderTools, executeReaderTool } from "../reader/tools.js";
import { buildSystemInstruction } from "../reader/prompt.js";

/* A tiny DOM, like the one in reader-extract.test.mjs, plus ranges and the highlight registry. */

class Text { constructor(v) { this.nodeType = 3; this.nodeValue = v; this.parentNode = null; } }
class Elem {
  constructor(tag, attrs = {}, kids = []) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.attrs = attrs;
    this.parentNode = null;
    this.scrolled = 0;
    this.childNodes = kids.map((k) => (typeof k === "string" ? new Text(k) : k));
    for (const k of this.childNodes) k.parentNode = this;
  }
  hasAttribute(k) { return k in this.attrs; }
  get parentElement() { return this.parentNode; }
  scrollIntoView() { this.scrolled += 1; }
}
Text.prototype.__defineGetter__("parentElement", function () { return this.parentNode; });
const h = (tag, attrs, ...kids) => new Elem(tag, attrs ?? {}, kids);

function makeEnv(...body) {
  const bodyEl = h("body", {}, ...body);
  const highlights = new Map();
  const doc = {
    body: bodyEl,
    adoptedStyleSheets: [],
    createRange: () => ({
      setStart(n, o) { this.startContainer = n; this.startOffset = o; },
      setEnd(n, o) { this.endContainer = n; this.endOffset = o; },
    }),
  };
  class Sheet { replaceSync(css) { this.css = css; } }
  class Highlight { constructor(...ranges) { this.ranges = ranges; } }
  return { document: doc, CSS: { highlights }, Highlight, CSSStyleSheet: Sheet, state: {}, highlights };
}

/** The text a range covers, read by walking the fake DOM in order. */
function covered(env, range) {
  const out = [];
  let on = false;
  const walk = (n) => {
    if (n.nodeType === 3) {
      if (n === range.startContainer) on = true;
      if (on) out.push(n.nodeValue.slice(n === range.startContainer ? range.startOffset : 0, n === range.endContainer ? range.endOffset : n.nodeValue.length));
      if (n === range.endContainer) on = false;
      return;
    }
    n.childNodes.forEach(walk);
  };
  walk(env.document.body);
  return out.join("");
}
const run = (env, cmd) => highlightInPage({ action: "highlight", ...cmd }, env);

test("a quote is found and painted, and the page's nodes are not touched", () => {
  const env = makeEnv(h("p", {}, "The session is dropped when the idle timer expires."), h("p", {}, "Unrelated text here."));
  const before = JSON.stringify(env.document.body, (k, v) => (k === "parentNode" || k === "scrolled" ? undefined : v));
  const out = run(env, { quotes: ["the session is dropped when the idle timer expires."] });
  assert.equal(out.ok, true);
  assert.deepEqual(out.matched, [{ quote: "the session is dropped when the idle timer expires.", count: 1 }]);
  assert.deepEqual(out.notFound, []);
  const hl = env.highlights.get("ai-neev-kit-find");
  assert.equal(hl.ranges.length, 1);
  assert.equal(covered(env, hl.ranges[0]), "The session is dropped when the idle timer expires.");
  assert.equal(JSON.stringify(env.document.body, (k, v) => (k === "parentNode" || k === "scrolled" ? undefined : v)), before, "no node changed");
  assert.equal(env.document.adoptedStyleSheets.length, 1);
  assert.match(env.document.adoptedStyleSheets[0].css, /::highlight\(ai-neev-kit-find\)/);
});

test("a quote spanning inline elements, with different spacing and quotes, still matches", () => {
  const env = makeEnv(h("p", {}, "Company A said it\u2019s  ", h("b", {}, "fully"), " committed\u00a0to the pl\u00adan."));
  const out = run(env, { quotes: ["company a said it's fully committed to the plan."] });
  assert.equal(out.matched.length, 1);
  const r = env.highlights.get("ai-neev-kit-find").ranges[0];
  assert.equal(covered(env, r), "Company A said it\u2019s  fully committed\u00a0to the pl\u00adan.");
});

test("a quote that crosses a block boundary matches, and text in script, style and hidden nodes does not", () => {
  const env = makeEnv(
    h("p", {}, "First paragraph ends here."), h("p", {}, "Second one starts."),
    h("script", {}, "var secret = 'only in script';"), h("div", { hidden: "" }, "hidden words stay hidden"),
  );
  assert.equal(run(env, { quotes: ["ends here. Second one starts."] }).matched.length, 1);
  const out = run(env, { quotes: ["only in script", "hidden words stay hidden"] });
  assert.deepEqual(out.matched, []);
  assert.deepEqual(out.notFound, ["only in script", "hidden words stay hidden"]);
  assert.equal(env.highlights.size, 0, "nothing found means nothing painted");
});

test("a paraphrase is reported as not found, and a repeat is capped", () => {
  const env = makeEnv(h("p", {}, "same line same line same line same line same line same line same line"));
  const out = run(env, { quotes: ["the line is the same", "same line"], limits: { maxMatchesPerQuote: 3 } });
  assert.deepEqual(out.notFound, ["the line is the same"]);
  assert.deepEqual(out.matched, [{ quote: "same line", count: 3 }]);
});

test("each call replaces the earlier highlights, and clear removes them and the style", () => {
  const env = makeEnv(h("p", {}, "alpha beta gamma delta"), h("p", {}, "epsilon zeta eta theta"));
  run(env, { quotes: ["alpha beta gamma"] });
  run(env, { quotes: ["epsilon zeta eta"] });
  assert.equal(env.highlights.get("ai-neev-kit-find").ranges.length, 1);
  assert.equal(env.document.adoptedStyleSheets.length, 1, "one stylesheet, not one per call");
  const cleared = highlightInPage({ action: "clear" }, env);
  assert.equal(cleared.ok, true);
  assert.equal(env.highlights.size, 0);
  assert.equal(env.document.adoptedStyleSheets.length, 0);
});

test("it scrolls to the first match, and says so plainly when the browser cannot highlight", () => {
  const p = h("p", {}, "scroll to this sentence please");
  const env = makeEnv(p);
  run(env, { quotes: ["scroll to this sentence"] });
  assert.equal(p.scrolled, 1);
  run(env, { quotes: ["scroll to this sentence"], scroll: false });
  assert.equal(p.scrolled, 1);
  const old = makeEnv(h("p", {}, "x"));
  old.CSS = {};
  assert.deepEqual(run(old, { quotes: ["xx"] }), { ok: false, error: "Highlight: this browser cannot highlight text on the page." });
});

test("the in-page function is self-contained, so chrome.scripting can serialize it", () => {
  const src = highlightInPage.toString();
  assert.ok(!/\b(HIGHLIGHT_[A-Z_]+|import|chrome\.)/.test(src), "must not use module constants, imports, or chrome.*");
  assert.ok(!/innerHTML|insertAdjacent|appendChild|\.append\(|textContent\s*=/.test(src), "must not edit the page");
});

/* ---------- the tool ---------- */

test("the tool is declared, not read-only, and only offered when asked for", () => {
  const [tool] = getHighlightTools();
  assert.equal(tool.name, HIGHLIGHT_TOOL_NAME);
  assert.equal(tool.annotations.readOnlyHint, false);
  assert.ok(isHighlightTool(HIGHLIGHT_TOOL_NAME) && !isHighlightTool("builtin_calculate"));
  assert.ok(!buildReaderTools({}).some((t) => t.name === HIGHLIGHT_TOOL_NAME));
  assert.ok(buildReaderTools({}, { canHighlight: true }).some((t) => t.name === HIGHLIGHT_TOOL_NAME));
});

test("the tool checks its arguments before it paints", async () => {
  resetHighlightToolBudget();
  const seen = [];
  const run = async ({ quotes }) => { seen.push(quotes); return { ok: true, matched: quotes.map((quote) => ({ quote, count: 1 })), notFound: [], ranges: quotes.length }; };
  await assert.rejects(executeHighlightTool({ args: {}, run }), /give quotes/);
  const tooMany = Array.from({ length: HIGHLIGHT_LIMITS.maxQuotes + 3 }, (_, i) => `a usable quote number ${i}`);
  const out = await executeHighlightTool({ args: { quotes: ["short", "  a usable   quote  ", "a usable quote", 5, ...tooMany] }, run });
  assert.equal(seen[0][0], "a usable quote", "spaces are collapsed and a repeat is dropped");
  assert.equal(seen[0].length, 1 + (HIGHLIGHT_LIMITS.maxQuotes - 4), "only the first 10 given quotes are looked at");
  assert.deepEqual(out.skipped, ["short", ""], "a short quote and a non-string are skipped");
  assert.equal(out.ignored, 4 + tooMany.length - HIGHLIGHT_LIMITS.maxQuotes);
  const none = await executeHighlightTool({ args: { quotes: ["tiny"] }, run });
  assert.match(none.note, /No quote was usable/);
  assert.equal(seen.length, 1, "nothing usable means nothing is injected");
  await assert.rejects(executeHighlightTool({ args: { quotes: ["a usable quote"] }, run }), /at most 3 calls/);
});

test("the reader routes the tool to the panel's runner, and refuses it without one", async () => {
  resetHighlightToolBudget();
  const tool = getHighlightTools()[0];
  const out = await executeReaderTool({ tool, args: { quotes: ["a quote long enough"] }, settings: {}, runHighlight: async () => ({ ok: true, matched: [{ quote: "a quote long enough", count: 2 }], notFound: [], ranges: 2 }) });
  assert.deepEqual(out.highlighted, [{ quote: "a quote long enough", matches: 2 }]);
  await assert.rejects(executeReaderTool({ tool, args: { quotes: ["a quote long enough"] }, settings: {} }), /not available/);
});

test("the prompt tells the model about highlighting only when it can", () => {
  const snapshot = { title: "T", url: "https://x.test/", text: "Some page text here.", headings: [] };
  assert.ok(!buildSystemInstruction({ snapshot }).includes(HIGHLIGHT_TOOL_NAME));
  const on = buildSystemInstruction({ snapshot, canHighlight: true });
  assert.ok(on.includes(HIGHLIGHT_TOOL_NAME));
  assert.match(on, /where does it talk about session disconnects/);
  assert.match(on, /cannot change the page/);
});

test("the panel pins highlighting to the turn's tab, honors pause, and clears on pause, tab switch, and load", () => {
  const src = readFileSync(new URL("../reader/sidebar.js", import.meta.url), "utf8");
  assert.match(src, /paint\(turnTab, \{ action: "highlight"/);
  assert.match(src, /if \(isPaused\(\)\) throw new Error\("This tab is paused\. Resume it to highlight the page\."\)/);
  assert.match(src, /clearHighlights\(tabId\); \/\/ highlights belong to the tab/);
  assert.match(src, /info\.status === "loading" && highlighted\.delete\(id\)/);
  assert.match(src, /canHighlight = !paused && Boolean\(current\?\.text\)/);
  assert.ok(readFileSync(new URL("../reader/sidebar.html", import.meta.url), "utf8").includes('id="clear-highlights"'));
});

/* ---------- accuracy (spec highlight-accuracy) ---------- */

/** Marks an element and everything in it as not shown, the way checkVisibility() reports display:none. */
function hideAll(el) {
  el.checkVisibility = () => false;
  for (const kid of el.childNodes) if (kid.nodeType === 1) hideAll(kid);
}
/** Gives the fake document a main content element, as querySelector("article") finds it. */
function withMain(env, main) {
  const holds = (root, node) => root === node || (root.childNodes ?? []).some((k) => holds(k, node));
  main.contains = (node) => holds(main, node);
  env.document.querySelector = (s) => (s === "article" ? main : null);
  return env;
}

test("a match hidden by CSS is reported as hidden, not as highlighted, and the page does not scroll to it", () => {
  const closed = h("div", {}, h("p", {}, "the refund window is thirty days long"));
  hideAll(closed);
  const env = makeEnv(closed, h("p", {}, "a visible sentence about shipping times"));
  const out = run(env, { quotes: ["the refund window is thirty days", "a visible sentence about shipping"] });
  assert.deepEqual(out.hidden, ["the refund window is thirty days"]);
  assert.deepEqual(out.matched, [{ quote: "a visible sentence about shipping", count: 1 }]);
  assert.equal(out.ranges, 2, "the hidden match is still painted, so it shows if the user opens that part");
  assert.equal(closed.childNodes[0].scrolled, 0);
  assert.equal(env.document.body.childNodes[1].scrolled, 1, "the scroll goes to the visible match");
  const onlyHidden = makeEnv(closed);
  assert.deepEqual(run(onlyHidden, { quotes: ["the refund window is thirty days"] }).hidden, ["the refund window is thirty days"]);
  assert.equal(closed.childNodes[0].scrolled, 0, "nothing to scroll to when every match is hidden");
});

test("a quote counts only its visible matches, and a browser without checkVisibility treats every match as shown", () => {
  const hiddenCopy = h("p", {}, "the same sentence appears twice");
  hideAll(hiddenCopy);
  const env = makeEnv(hiddenCopy, h("p", {}, "the same sentence appears twice"));
  assert.deepEqual(run(env, { quotes: ["the same sentence appears twice"] }).matched, [{ quote: "the same sentence appears twice", count: 1 }]);
  const plain = makeEnv(h("p", {}, "the same sentence appears twice"), h("p", {}, "the same sentence appears twice"));
  assert.deepEqual(run(plain, { quotes: ["the same sentence appears twice"] }).matched, [{ quote: "the same sentence appears twice", count: 2 }]);
});

test("the scroll prefers a match in the main content over an earlier one in a menu or a sidebar", () => {
  const menu = h("nav", {}, h("a", {}, "Getting started with sessions"));
  const body = h("p", {}, "Getting started with sessions is easy.");
  const env = makeEnv(menu, h("article", {}, body));
  withMain(env, env.document.body.childNodes[1]);
  const out = run(env, { quotes: ["Getting started with sessions"] });
  assert.equal(out.matched[0].count, 2);
  assert.equal(menu.childNodes[0].scrolled, 0);
  assert.equal(body.scrolled, 1);
  const noMain = makeEnv(h("nav", {}, h("a", {}, "Getting started with sessions")), h("p", {}, "Getting started with sessions"));
  run(noMain, { quotes: ["Getting started with sessions"] });
  assert.equal(noMain.document.body.childNodes[0].childNodes[0].scrolled, 1, "without a main element, the first visible match");
});

test("a line break separates words, so a quote across it matches as the snapshot shows it", () => {
  const env = makeEnv(h("p", {}, "First line of the address", h("br", {}), "Second line of the address"));
  const out = run(env, { quotes: ["the address Second line"] });
  assert.deepEqual(out.matched, [{ quote: "the address Second line", count: 1 }]);
});

test("table cells are words apart, and a quote across two cells matches", () => {
  const env = makeEnv(h("table", {}, h("tr", {}, h("td", {}, "Monthly price"), h("td", {}, "twelve dollars"))));
  assert.deepEqual(run(env, { quotes: ["Monthly price twelve dollars"] }).matched, [{ quote: "Monthly price twelve dollars", count: 1 }]);
});

test("a quote whose final punctuation differs from the page still matches, once, without it", () => {
  const env = makeEnv(h("p", {}, "The idle timer closes the session, after which"));
  assert.deepEqual(run(env, { quotes: ["The idle timer closes the session."] }).matched, [{ quote: "The idle timer closes the session.", count: 1 }]);
  assert.deepEqual(run(env, { quotes: ["The idle timer opens the session."] }).notFound, ["The idle timer opens the session."], "only punctuation is forgiven");
});

test("quoteParts removes citation markers, Markdown marks, and wrapping quotes, and splits at an ellipsis", async () => {
  const { quoteParts } = await import("../reader/highlight.js");
  assert.deepEqual(quoteParts("The session is closed [p3]."), ["The session is closed."]);
  assert.deepEqual(quoteParts("\u201cThe **session** is `closed`\u201d [selection]"), ["The session is closed"]);
  assert.deepEqual(quoteParts("The session starts at sign-in \u2026 and ends at sign-out."), ["The session starts at sign-in", "and ends at sign-out."]);
  assert.deepEqual(quoteParts("first part here ... second part here"), ["first part here", "second part here"]);
  assert.deepEqual(quoteParts("  "), []);
});

test("the tool searches each part of an elided quote, and passes on hidden quotes with a note for the model", async () => {
  resetHighlightToolBudget();
  const seen = [];
  const runner = async ({ quotes }) => {
    seen.push(quotes);
    return { ok: true, matched: [{ quote: quotes[0], count: 1 }], notFound: [], hidden: quotes.slice(1), ranges: quotes.length };
  };
  const out = await executeHighlightTool({ args: { quotes: ["The session starts at sign-in \u2026 it ends at sign-out [p2]", "tiny \u2026 bits"] }, run: runner });
  assert.deepEqual(seen[0], ["The session starts at sign-in", "it ends at sign-out"]);
  assert.deepEqual(out.skipped, ["tiny … bits"], "a quote with no usable part is skipped");
  assert.deepEqual(out.hidden, ["it ends at sign-out"]);
  assert.match(out.note, /not visible now/);
  const plain = await executeHighlightTool({ args: { quotes: ["a usable quote here"] }, run: async ({ quotes }) => ({ ok: true, matched: [{ quote: quotes[0], count: 1 }], notFound: [], ranges: 1 }) });
  assert.equal(plain.hidden, undefined);
  assert.equal(plain.note, undefined);
});
