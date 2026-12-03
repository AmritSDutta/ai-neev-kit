import test from "node:test";
import assert from "node:assert/strict";
import { extractPage } from "../reader/extract.js";

/* A tiny DOM: nodes with nodeType, tagName, childNodes, attributes, and a querySelector for the few selectors used. */

class Text { constructor(v) { this.nodeType = 3; this.nodeValue = v; } }
class Elem {
  constructor(tag, attrs = {}, kids = []) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.attrs = attrs;
    this.childNodes = kids.map((k) => (typeof k === "string" ? new Text(k) : k));
  }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
}
const h = (tag, attrs, ...kids) => new Elem(tag, attrs ?? {}, kids);

function matches(node, selector) {
  if (selector === "[role=main]") return node.attrs.role === "main";
  const meta = /^meta\[name="(.+)"\]$/.exec(selector);
  if (meta) return node.tagName === "META" && node.attrs.name === meta[1];
  return node.tagName === selector.toUpperCase();
}
function find(root, selector) {
  if (root.nodeType === 1 && matches(root, selector)) return root;
  for (const kid of root.childNodes ?? []) {
    if (kid.nodeType !== 1) continue;
    const hit = find(kid, selector);
    if (hit) return hit;
  }
  return null;
}

function makeEnv({ head = [], body, selection = "", url = "https://example.com/post?id=1", title = "My Title" }) {
  const bodyEl = h("body", {}, ...body);
  const root = h("html", {}, h("head", {}, ...head), bodyEl);
  const doc = { title, body: bodyEl, querySelector: (s) => find(root, s) };
  const win = { location: { href: url }, getSelection: () => ({ toString: () => selection }) };
  return { document: doc, window: win, bodyEl };
}

const run = (envOptions, options) => {
  const env = makeEnv(envOptions);
  return { out: extractPage(options, { document: env.document, window: env.window }), env };
};

test("returns the documented shape with title, url, description, headings, text, selection, wordCount", () => {
  const { out } = run({
    head: [h("meta", { name: "description", content: "  A   short\n description " })],
    body: [h("h1", {}, "Main heading"), h("p", {}, "Hello   world.")],
    selection: "world",
  });
  assert.deepEqual(Object.keys(out).sort(), ["description", "headings", "selection", "text", "title", "url", "wordCount"]);
  assert.equal(out.title, "My Title");
  assert.equal(out.url, "https://example.com/post?id=1");
  assert.equal(out.description, "A short description");
  assert.deepEqual(out.headings, ["Main heading"]);
  assert.equal(out.selection, "world");
  assert.equal(out.text, "Main heading\nHello world.");
  assert.equal(out.wordCount, 4);
});

test("removes script, style, nav, footer, aside, noscript, and svg", () => {
  const { out } = run({
    body: [
      h("script", {}, "var secret = 1;"), h("style", {}, ".a{color:red}"), h("nav", {}, h("a", {}, "Home"), "Menu"),
      h("p", {}, "Keep this."), h("aside", {}, "Sidebar ad"), h("noscript", {}, "Enable JS"),
      h("svg", {}, h("title", {}, "icon")), h("footer", {}, "Copyright"),
    ],
  });
  assert.equal(out.text, "Keep this.");
  for (const gone of ["secret", "color", "Home", "Menu", "Sidebar", "Enable JS", "icon", "Copyright"]) assert.ok(!out.text.includes(gone), gone);
});

test("skips elements nested inside the removed ones and hidden elements", () => {
  const { out } = run({ body: [h("p", {}, "Visible"), h("div", { hidden: "" }, h("p", {}, "Hidden text")), h("nav", {}, h("ul", {}, h("li", {}, "Deep link")))] });
  assert.equal(out.text, "Visible");
});

test("prefers article, then main, then [role=main], then body", () => {
  const filler = h("p", {}, "outside");
  assert.equal(run({ body: [filler, h("main", {}, h("p", {}, "in main")), h("article", {}, h("p", {}, "in article"))] }).out.text, "in article");
  assert.equal(run({ body: [filler, h("div", { role: "main" }, h("p", {}, "in role")), h("main", {}, h("p", {}, "in main"))] }).out.text, "in main");
  assert.equal(run({ body: [filler, h("div", { role: "main" }, h("p", {}, "in role"))] }).out.text, "in role");
  assert.equal(run({ body: [filler, h("p", {}, "second")] }).out.text, "outside\nsecond");
});

test("collapses whitespace inside blocks and keeps blocks apart", () => {
  const { out } = run({ body: [h("p", {}, "  one \n\t two  "), h("p", {}, "three"), h("div", {}, "a", h("span", {}, " b "), "c"), h("p", {}, "   ")] });
  assert.equal(out.text, "one two\nthree\na b c");
  assert.ok(!/\s{2,}/.test(out.text.replace(/\n/g, " ")));
});

test("inline elements do not split words, and line breaks start a new block", () => {
  const { out } = run({ body: [h("p", {}, "super", h("b", {}, "cali"), "fragilistic"), h("p", {}, "line1", h("br"), "line2")] });
  assert.equal(out.text, "supercalifragilistic\nline1\nline2");
});

test("table cells are words apart, so a row reads as words and not glued together", () => {
  const row = (...cells) => h("tr", {}, ...cells.map(([tag, text]) => h(tag, {}, text)));
  const { out } = run({ body: [h("table", {}, row(["th", "Plan"], ["th", "Price"]), row(["td", "Basic"], ["td", "12 dollars"]))] });
  assert.equal(out.text, "Plan Price\nBasic 12 dollars");
});

test("headings h1 to h3 are collected in order, capped at 50, and long ones are cut", () => {
  const { out } = run({ body: [h("h1", {}, "One"), h("h2", {}, "Two ", h("em", {}, "emph")), h("h4", {}, "Not collected"), h("h3", {}, "x".repeat(500))] });
  assert.deepEqual(out.headings.slice(0, 2), ["One", "Two emph"]);
  assert.equal(out.headings[2].length, 200);
  assert.equal(out.headings.length, 3);
  const many = run({ body: Array.from({ length: 80 }, (_, i) => h("h2", {}, `H${i}`)) }).out;
  assert.equal(many.headings.length, 50);
  assert.equal(many.headings[49], "H49");
});

test("text is capped at 40,000 characters but wordCount counts the whole article", () => {
  const paragraph = "word ".repeat(100).trim();
  const body = Array.from({ length: 200 }, () => h("p", {}, paragraph));
  const { out } = run({ body });
  assert.equal(out.text.length, 40000);
  assert.equal(out.wordCount, 200 * 100);
  const small = run({ body: [h("p", {}, "x".repeat(39999))] }).out;
  assert.equal(small.text.length, 39999);
  const exact = run({ body: [h("p", {}, "y".repeat(40000))] }).out;
  assert.equal(exact.text.length, 40000);
});

test("the selection is included by default and left out when includeSelection is false", () => {
  const options = { body: [h("p", {}, "Body")], selection: "  chosen   text " };
  assert.equal(run(options).out.selection, "chosen text");
  assert.equal(run(options, {}).out.selection, "chosen text");
  assert.equal(run(options, { includeSelection: true }).out.selection, "chosen text");
  assert.equal(run(options, { includeSelection: false }).out.selection, "");
  assert.equal(run({ body: [h("p", {}, "Body")], selection: "z".repeat(20000) }).out.selection.length, 10000);
});

test("missing pieces give empty values instead of errors", () => {
  const env = makeEnv({ body: [], title: "" });
  const out = extractPage(undefined, { document: { ...env.document, title: undefined }, window: { location: undefined } });
  assert.deepEqual(out, { title: "", url: "", description: "", headings: [], text: "", selection: "", wordCount: 0 });
  const noBody = extractPage({}, { document: { title: "T", body: null, querySelector: () => null }, window: { location: { href: "x" } } });
  assert.equal(noBody.text, "");
  assert.equal(noBody.wordCount, 0);
});

test("extractPage does not change the page", () => {
  const env = makeEnv({ body: [h("script", {}, "x"), h("nav", {}, "n"), h("p", {}, "text")] });
  const before = JSON.stringify(env.bodyEl, (k, v) => (k === "attrs" || k === "childNodes" || k === "nodeType" || k === "tagName" || k === "nodeValue" || /^\d+$/.test(k) || k === "" ? v : undefined));
  extractPage({}, { document: env.document, window: env.window });
  const after = JSON.stringify(env.bodyEl, (k, v) => (k === "attrs" || k === "childNodes" || k === "nodeType" || k === "tagName" || k === "nodeValue" || /^\d+$/.test(k) || k === "" ? v : undefined));
  assert.equal(after, before);
  assert.equal(env.bodyEl.childNodes.length, 3);
});

test("extractPage is self-contained, so chrome.scripting can serialize it", () => {
  const source = extractPage.toString();
  const rebuilt = new Function(`return (${source});`)();
  const env = makeEnv({ body: [h("p", {}, "works alone")] });
  assert.equal(rebuilt({}, { document: env.document, window: env.window }).text, "works alone");
});

test("a very large page stops scanning", () => {
  const chunk = "w".repeat(10000);
  const body = Array.from({ length: 300 }, () => h("p", {}, chunk));
  const { out } = run({ body });
  assert.equal(out.text.length, 40000);
  assert.ok(out.wordCount <= 300);
});
