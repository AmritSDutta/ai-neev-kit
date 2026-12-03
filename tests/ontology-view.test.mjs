import test from "node:test";
import assert from "node:assert/strict";
import { createGraphView, nodeRadius, shortLabel, edgeEnds, relationLabel, VIEW, SVG_NS, UNDIRECTED } from "../reader/ontology/graph.js";
import { renderHeader, renderTopTerms, renderGlossary, renderDetails, renderSaved, notesFor, formatDate } from "../reader/ontology/view.js";
import { createStaticLayout } from "../reader/ontology/layout-static.js";
import { createSelection, toWorld } from "../reader/ontology/interact.js";
import { buildGraph } from "../shared/ontology/model.js";
import { buildRecord } from "../shared/ontology/build.js";
import { RELATION_TYPES } from "../shared/ontology/common.js";
import { FakeDocument, byClass, byTag, findAll } from "./dom-fake.mjs";
import { sessionPage } from "./ontology-fixtures.mjs";

/** The fake document, plus createElementNS and the class attribute, which graph.js sets with setAttribute. */
class SvgDocument extends FakeDocument {
  createElementNS(ns, tag) {
    const e = this.createElement(tag);
    e.namespace = ns;
    const set = e.setAttribute.bind(e);
    e.setAttribute = (k, v) => { set(k, v); if (k === "class") e.className = String(v); };
    return e;
  }
}

const record = () => buildRecord({
  candidates: ["session", "session timeout", "idle connection", "load balancer", "cookie", "token refresh", "proxy"],
  relations: [
    { from: "session", to: "cookie", type: "uses" },
    { from: "session timeout", to: "session", type: "part-of" },
    { from: "load balancer", to: "proxy", type: "related-to" },
  ],
  snapshot: sessionPage(),
  meta: { id: "id-1", analyzedAt: "2026-12-02T00:00:00.000Z", provider: "p", model: "m" },
});

function draw(rec = record()) {
  const doc = new SvgDocument();
  const graph = buildGraph(rec);
  const layout = createStaticLayout({ nodes: graph.nodes, edges: graph.edges, width: VIEW.width, height: VIEW.height });
  const seen = [];
  const selection = createSelection({ onChange: (keys) => { seen.push(keys); view.sync(keys); } });
  const view = createGraphView({ doc, graph, layout, selection });
  view.element.getBoundingClientRect = () => ({ left: 0, top: 0, width: VIEW.width, height: VIEW.height });
  return { doc, graph, layout, selection, view, seen };
}
const nodesOf = (view) => byTag(view.element, "g").filter((g) => g.getAttribute("data-key"));

/* ---------- the pure parts ---------- */

test("node size follows the count between a minimum and a maximum", () => {
  assert.equal(nodeRadius(0, 10), 13);
  assert.equal(nodeRadius(10, 10), 30);
  assert.ok(nodeRadius(4, 10) > nodeRadius(1, 10));
  assert.equal(nodeRadius(5, 0), 13);
});

test("a long label is cut with an ellipsis and a short one is left alone", () => {
  assert.equal(shortLabel("short"), "short");
  const cut = shortLabel("a very long topic label indeed");
  assert.ok(cut.length <= 18 && cut.endsWith("…"));
  assert.equal(shortLabel(undefined), "");
});

test("an edge stops at the edge of each circle, so the arrowhead touches the second one", () => {
  const ends = edgeEnds({ x: 0, y: 0 }, { x: 100, y: 0 }, 10, 20);
  assert.equal(ends.x1, 10);
  assert.equal(ends.x2, 78);
  assert.equal(ends.y1, 0);
  assert.deepEqual(edgeEnds({ x: 5, y: 5 }, { x: 5, y: 5 }, 10, 10).x1, 5, "two nodes on the same spot do not make NaN");
});

test("every relation type has a short word for the edge label", () => {
  for (const type of RELATION_TYPES) assert.ok(relationLabel(type).length > 0 && relationLabel(type).length <= 8, type);
  assert.equal(relationLabel("unknown"), "related");
});

/* ---------- the graph ---------- */

test("the graph has one node per topic and one edge per relation, in the SVG namespace", () => {
  const { graph, view } = draw();
  assert.equal(view.element.tagName, "SVG");
  assert.equal(view.element.namespace, SVG_NS);
  assert.equal(nodesOf(view).length, graph.nodes.length);
  assert.equal(byClass(view.element, "edge-line").length, graph.edges.length);
  assert.equal(view.element.getAttribute("viewBox"), "0 0 800 560");
});

test("each relation type has its own arrowhead, and each edge points to the one for its type", () => {
  const { view } = draw();
  const markers = byTag(view.element, "marker");
  assert.deepEqual(markers.map((m) => m.getAttribute("id")).sort(), RELATION_TYPES.filter((t) => !UNDIRECTED.has(t)).map((t) => `ont-arrow-${t}`).sort());
  for (const line of byClass(view.element, "edge-line")) {
    const type = line.parentNode.className.split(/\s+/).find((c) => c.startsWith("edge-") && c !== "edge").slice(5);
    assert.equal(line.getAttribute("marker-end"), UNDIRECTED.has(type) ? null : `url(#ont-arrow-${type})`);
  }
  const shapes = markers.map((m) => m.children.map((c) => c.tagName + (c.getAttribute("d") ?? "")).join());
  assert.equal(new Set(shapes).size >= 4, true, "the arrowhead shapes differ, so color is not the only cue");
});

test("a node is focusable, has a button role and a readable name, and the five best are marked top", () => {
  const { graph, view } = draw();
  const nodes = nodesOf(view);
  for (const g of nodes) {
    assert.equal(g.getAttribute("tabindex"), "0");
    assert.equal(g.getAttribute("role"), "button");
    assert.equal(g.getAttribute("aria-pressed"), "false");
    assert.match(g.getAttribute("aria-label"), /, mentioned \d+ times?, \d+ relations?$/);
  }
  assert.equal(nodes.filter((g) => g.className.includes("node-top")).length, Math.min(5, graph.nodes.length));
  assert.equal(view.element.getAttribute("tabindex"), "0");
  assert.match(view.element.getAttribute("aria-label"), /arrow keys/);
});

test("a click toggles a node's selection, and the class and aria state follow", () => {
  const { view, selection, seen } = draw();
  const first = nodesOf(view)[0];
  const key = first.getAttribute("data-key");
  first.fire("pointerdown", { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
  first.fire("pointerup", { clientX: 10, clientY: 10, pointerId: 1 });
  assert.deepEqual(selection.keys, [key]);
  assert.match(first.className, /node-selected/);
  assert.equal(first.getAttribute("aria-pressed"), "true");
  first.fire("pointerdown", { button: 0, clientX: 10, clientY: 10, pointerId: 2 });
  first.fire("pointerup", { clientX: 10, clientY: 10, pointerId: 2 });
  assert.deepEqual(selection.keys, []);
  assert.doesNotMatch(first.className, /node-selected/);
  assert.equal(seen.length, 2);
});

test("Enter and Space select a focused node, and other keys do nothing", () => {
  const { view, selection } = draw();
  const g = nodesOf(view)[1];
  const enter = g.fire("keydown", { key: "Enter" });
  assert.equal(enter.defaultPrevented, true);
  assert.equal(selection.keys.length, 1);
  g.fire("keydown", { key: " " });
  assert.equal(selection.keys.length, 0);
  g.fire("keydown", { key: "a" });
  assert.equal(selection.keys.length, 0);
});

test("dragging a node moves it and its edges and is not a click; a tiny move is still a click", () => {
  const { view, layout, selection } = draw();
  const g = nodesOf(view)[0];
  const key = g.getAttribute("data-key");
  const before = { ...layout.positions.get(key) };
  g.fire("pointerdown", { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
  g.fire("pointermove", { clientX: 160, clientY: 130, pointerId: 1 });
  g.fire("pointerup", { clientX: 160, clientY: 130, pointerId: 1 });
  assert.deepEqual(layout.positions.get(key), { x: 160, y: 130 });
  assert.notDeepEqual(layout.positions.get(key), before);
  assert.match(g.getAttribute("transform"), /translate\(160 130\)/);
  assert.equal(selection.size, 0, "a drag does not select");
  g.fire("pointerdown", { button: 0, clientX: 50, clientY: 50, pointerId: 2 });
  g.fire("pointermove", { clientX: 52, clientY: 51, pointerId: 2 });
  g.fire("pointerup", { clientX: 52, clientY: 51, pointerId: 2 });
  assert.deepEqual(layout.positions.get(key), { x: 160, y: 130 }, "a move under 4 pixels does not drag");
  assert.equal(selection.size, 1);
});

test("a drag follows the zoom and pan, so the node ends up under the pointer", () => {
  const { view, layout } = draw();
  view.viewport.zoomAt(2, 0, 0);
  view.viewport.panBy(30, 10);
  const g = nodesOf(view)[2];
  const key = g.getAttribute("data-key");
  g.fire("pointerdown", { button: 0, clientX: 0, clientY: 0, pointerId: 1 });
  g.fire("pointermove", { clientX: 230, clientY: 110, pointerId: 1 });
  g.fire("pointerup", { clientX: 230, clientY: 110, pointerId: 1 });
  assert.deepEqual(layout.positions.get(key), toWorld(view.viewport.transform, 230, 110));
});

test("moving a node moves the end of each edge that touches it", () => {
  const { view, layout, graph } = draw();
  const edge = graph.edges[0];
  const g = nodesOf(view).find((n) => n.getAttribute("data-key") === edge.from);
  const line = byClass(view.element, "edge-line")[0];
  const x1 = line.getAttribute("x1");
  g.fire("pointerdown", { button: 0, clientX: 1, clientY: 1, pointerId: 1 });
  g.fire("pointermove", { clientX: 700, clientY: 500, pointerId: 1 });
  g.fire("pointerup", { clientX: 700, clientY: 500, pointerId: 1 });
  assert.notEqual(line.getAttribute("x1"), x1);
  assert.ok(Number.isFinite(Number(line.getAttribute("x2"))) && Number.isFinite(Number(line.getAttribute("y1"))));
  assert.deepEqual(layout.positions.get(edge.from), { x: 700, y: 500 });
});

test("the viewport transform is applied to the world group, and destroy removes the listeners", () => {
  const { view } = draw();
  const world = byClass(view.element, "world")[0];
  assert.equal(world.getAttribute("transform"), "translate(0 0) scale(1)");
  view.viewport.zoomIn();
  assert.match(world.getAttribute("transform"), /scale\(1\.25\)/);
  view.destroy();
  assert.equal(view.element.listenerCount("wheel"), 0);
});

/* ---------- hostile text stays text ---------- */

test("labels, definitions, and evidence from a page or a model are shown as text, never as markup", () => {
  const rec = record();
  const evil = "<img src=x onerror=alert(1)><script>alert(2)</script>";
  rec.terms[0].label = evil.slice(0, 40);
  rec.terms[0].definition = evil;
  rec.source.title = evil;
  rec.source.url = `https://x.test/?q=${evil}`;
  rec.relations[0].evidence = evil;
  const { doc, view } = draw(rec);
  const container = doc.createElement("div");
  renderHeader(doc, container, rec, { saved: false });
  const details = doc.createElement("div");
  renderDetails(doc, details, rec, rec.relations[0].from);
  const glossary = doc.createElement("div");
  renderGlossary(doc, glossary, rec, {});
  for (const root of [view.element, container, details, glossary]) {
    assert.deepEqual(findAll(root, (n) => ["IMG", "SCRIPT"].includes(n.tagName)), [], "no element was made from the text");
  }
  assert.ok(container.textContent.includes(evil), "the text is shown as it is");
  // the fake document throws on innerHTML, outerHTML, insertAdjacentHTML, and inline style, so reaching here proves none was used
});

/* ---------- the other parts of the page ---------- */

test("the header shows the title, the address, and whether the graph is saved", () => {
  const doc = new SvgDocument();
  const c = doc.createElement("div");
  renderHeader(doc, c, record(), { saved: false });
  assert.match(c.textContent, /Session management \| Docs/);
  assert.match(c.textContent, /https:\/\/example\.com\/docs\/sessions/);
  assert.match(c.textContent, /Not saved yet\. Click Save to keep it\./);
  renderHeader(doc, c, record(), { saved: true });
  assert.match(c.textContent, /Saved on this device\./);
});

test("notes say how the graph was built: short, cut, and with topics left out", () => {
  const base = record();
  assert.deepEqual(notesFor({ ...base, source: { ...base.source, short: false, truncated: false }, dropped: 0 }), []);
  const notes = notesFor({ ...base, source: { ...base.source, short: true, truncated: true, analyzedChars: 12000 }, dropped: 2 });
  assert.equal(notes.length, 3);
  assert.match(notes[0], /fewer than 5 topics/);
  assert.match(notes[1], /12,000 characters/);
  assert.match(notes[2], /2 suggested topics were left out/);
  assert.match(notesFor({ ...base, dropped: 1 })[0], /1 suggested topic was left out because it is not on the page/);
});

test("a graph with no relations says so, so a page of bare circles is explained", () => {
  const rec = record();
  rec.relations = [];
  assert.match(notesFor(rec).join(" "), /No relations were found between these topics/);
  assert.ok(!notesFor(record()).join(" ").includes("No relations were found"));
  const doc = new SvgDocument();
  const c = doc.createElement("div");
  renderHeader(doc, c, rec, { saved: false });
  assert.match(c.textContent, /only the topics/);
});

test("the top terms show every topic with its count, most important first, and a click toggles it", () => {
  const rec = record();
  const doc = new SvgDocument();
  const c = doc.createElement("div");
  const toggled = [];
  renderTopTerms(doc, c, rec, { selected: new Set([rec.terms[1].key]), onToggle: (k) => toggled.push(k) });
  const chips = byTag(c, "button");
  assert.equal(chips.length, rec.terms.length);
  assert.equal(chips[0].children[0].textContent, [...rec.terms].sort((a, b) => b.score - a.score)[0].label);
  assert.equal(chips.filter((b) => b.getAttribute("aria-pressed") === "true").length, 1);
  chips[2].click();
  assert.equal(toggled.length, 1);
});

test("the glossary is alphabetical, marks where each definition comes from, and filters on the search", () => {
  const rec = record();
  const doc = new SvgDocument();
  const c = doc.createElement("div");
  renderGlossary(doc, c, rec, {});
  const names = byClass(c, "glossary-term").map((n) => n.textContent);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
  assert.equal(names.length, rec.terms.length);
  assert.ok(byClass(c, "badge").every((b) => b.textContent === "from the page"));
  rec.terms[0].definitionFrom = "model";
  renderGlossary(doc, c, rec, {});
  assert.ok(byClass(c, "badge").some((b) => b.textContent === "from the model"));
  renderGlossary(doc, c, rec, { query: "COOKIE" });
  assert.deepEqual(byClass(c, "glossary-term").map((n) => n.textContent), ["cookie"]);
  renderGlossary(doc, c, rec, { query: "zzzz" });
  assert.match(c.textContent, /No topic matches this search\./);
});

test("the details show the definition and each relation with its evidence sentence, or say what to do", () => {
  const rec = record();
  const doc = new SvgDocument();
  const c = doc.createElement("div");
  renderDetails(doc, c, rec, null);
  assert.match(c.textContent, /Select a topic/);
  const relation = rec.relations[0];
  renderDetails(doc, c, rec, relation.from);
  const term = rec.terms.find((t) => t.key === relation.from);
  assert.match(c.textContent, new RegExp(term.label));
  assert.ok(c.textContent.includes(term.definition));
  const page = rec.relations.find((r) => r.origin === "page");
  renderDetails(doc, c, rec, page.from);
  assert.ok(byTag(c, "blockquote").some((b) => b.textContent === page.evidence), "a page relation shows its sentence");
  const lonely = { ...rec, relations: [] };
  renderDetails(doc, c, lonely, rec.terms[0].key);
  assert.match(c.textContent, /No relations found for this topic\./);
});

test("the saved list shows each graph with open and delete, marks the current one, and says when it is empty", () => {
  const doc = new SvgDocument();
  const c = doc.createElement("div");
  renderSaved(doc, c, [], {});
  assert.match(c.textContent, /No saved graphs yet/);
  const opened = [];
  const deleted = [];
  const items = [
    { id: "a", title: "First", url: "https://a.test/1", savedAt: "2026-12-02T10:00:00.000Z", termCount: 7 },
    { id: "b", title: "", url: "https://a.test/2", savedAt: "2026-12-01T10:00:00.000Z", termCount: 5 },
  ];
  renderSaved(doc, c, items, { currentId: "a", onOpen: (id) => opened.push(id), onDelete: (id) => deleted.push(id) });
  assert.equal(byClass(c, "saved-item").length, 2);
  assert.equal(byClass(c, "saved-current").length, 1);
  assert.match(c.textContent, /\(untitled page\)/);
  assert.match(c.textContent, /7 topics/);
  byClass(c, "saved-open")[1].click();
  byClass(c, "saved-delete")[0].click();
  assert.deepEqual([opened, deleted], [["b"], ["a"]]);
  assert.match(byClass(c, "saved-delete")[0].getAttribute("aria-label"), /^Delete the saved graph for First$/);
});

test("formatDate gives text for a date and nothing for a bad one", () => {
  assert.match(formatDate("2026-12-02T10:00:00.000Z"), /2026/);
  assert.equal(formatDate("not a date"), "");
  assert.equal(formatDate(undefined), "");
});

/* ---------- the origin of a relation ---------- */

test("an edge carries its origin as a class, and the tooltip of a general one says no sentence states it", () => {
  const rec = record();
  const { view, graph } = draw(rec);
  const groups = byClass(view.element, "edge");
  assert.equal(groups.length, graph.edges.length);
  for (const g of groups) assert.match(g.className, /\bedge-origin-(page|general)\b/);
  const general = groups.filter((g) => /edge-origin-general/.test(g.className));
  const page = groups.filter((g) => /edge-origin-page/.test(g.className));
  assert.ok(general.length > 0 && page.length > 0);
  assert.match(byTag(general[0], "title")[0].textContent, /general knowledge, not stated on this page/);
  assert.ok(!/general knowledge/.test(byTag(page[0], "title")[0].textContent));
  assert.equal(typeof view.setMaxLevel, "undefined", "there is no level control any more");
});
