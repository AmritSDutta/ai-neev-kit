import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LINK_LEVELS, DEFAULT_LEVEL, STORAGE_KEY, readLevel, visibleRelations, hiddenCount, loadLevel, saveLevel,
} from "../reader/ontology/links.js";
import { createGraphView, VIEW } from "../reader/ontology/graph.js";
import { createStaticLayout } from "../reader/ontology/layout-static.js";
import { createSelection } from "../reader/ontology/interact.js";
import { buildGraph } from "../shared/ontology/model.js";
import { buildRecord } from "../shared/ontology/build.js";
import { FakeDocument, byClass, byTag } from "./dom-fake.mjs";
import { sessionPage, pageOf } from "./ontology-fixtures.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const page = read("reader/ontology.html");
const script = read("reader/ontology.js");
const css = read("reader/ontology.css");

/* ---------- the pure parts ---------- */

test("there are four levels, in order, the default is 3, and the labels say what each adds", () => {
  assert.deepEqual(LINK_LEVELS.map((l) => l.level), [1, 2, 3, 4]);
  assert.deepEqual(LINK_LEVELS.map((l) => l.label), ["Same sentence", "Plus same paragraph", "Plus neighbouring paragraphs", "Plus same section"]);
  assert.equal(DEFAULT_LEVEL, 3);
});

test("a stored or typed value is a level from 1 to 4, and anything else is the default", () => {
  for (const level of [1, 2, 3, 4]) {
    assert.equal(readLevel(level), level);
    assert.equal(readLevel(String(level)), level);
  }
  for (const bad of [0, 5, -1, 2.5, "0", "5", "3.5", "abc", "", " 3", "03", null, undefined, NaN, {}, [], true, "٣"]) assert.equal(readLevel(bad), DEFAULT_LEVEL, String(bad));
});

test("the visible relations are those at the chosen level or stronger, and a relation with no level counts as level 1", () => {
  const relations = [{ level: 1 }, { level: 2 }, { level: 3 }, { level: 4 }, {}];
  assert.deepEqual(visibleRelations(relations, 1).length, 2);
  assert.deepEqual(visibleRelations(relations, 2).length, 3);
  assert.deepEqual(visibleRelations(relations, 3).length, 4);
  assert.deepEqual(visibleRelations(relations, 4).length, 5);
  assert.equal(hiddenCount(relations, 1), 3);
  assert.equal(hiddenCount(relations, 4), 0);
  assert.equal(hiddenCount([], 2), 0);
});

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
}

test("the level is remembered on this device, read back, and a bad stored value reads as the default", () => {
  const storage = fakeStorage();
  assert.equal(loadLevel(storage), DEFAULT_LEVEL);
  assert.equal(saveLevel(storage, 4), true);
  assert.equal(storage.data[STORAGE_KEY], "4");
  assert.equal(STORAGE_KEY, "ontologyLinkLevel");
  assert.equal(loadLevel(storage), 4);
  storage.data[STORAGE_KEY] = "9";
  assert.equal(loadLevel(storage), DEFAULT_LEVEL);
  storage.data[STORAGE_KEY] = "<script>";
  assert.equal(loadLevel(storage), DEFAULT_LEVEL);
  assert.equal(saveLevel(storage, 99), true);
  assert.equal(storage.data[STORAGE_KEY], String(DEFAULT_LEVEL), "an invalid level is never stored");
});

test("a browser that refuses storage just uses the default, and nothing throws", () => {
  const refusing = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  assert.equal(loadLevel(refusing), DEFAULT_LEVEL);
  assert.equal(saveLevel(refusing, 2), false);
  assert.equal(loadLevel(null), DEFAULT_LEVEL);
  assert.equal(saveLevel(null, 2), false);
});

/* ---------- the graph ---------- */

class SvgDocument extends FakeDocument {
  createElementNS(ns, tag) {
    const e = this.createElement(tag);
    e.namespace = ns;
    const set = e.setAttribute.bind(e);
    e.setAttribute = (k, v) => { set(k, v); if (k === "class") e.className = String(v); };
    return e;
  }
}

const names = ["alpha", "beta", "gamma", "delta", "epsilon"];
/** A record with relations at every level. */
const mixed = () => buildRecord({
  candidates: names,
  snapshot: pageOf(["Alpha uses beta here.", "Gamma sits here. Delta also does.", "Epsilon is next.", "Another paragraph.", "More text.", "Gamma again."]),
  meta: { id: "id-1", analyzedAt: "2026-12-02T00:00:00.000Z", provider: "p", model: "m" },
});

function draw(record, maxLevel) {
  const doc = new SvgDocument();
  const graph = buildGraph(record);
  const layout = createStaticLayout({ nodes: graph.nodes, edges: graph.edges, width: VIEW.width, height: VIEW.height });
  const selection = createSelection({ onChange: (keys) => view.sync(keys) });
  const view = createGraphView({ doc, graph, layout, selection, maxLevel });
  return { doc, graph, layout, selection, view };
}

const edgeGroups = (view) => byClass(view.element, "edge");
const classOf = (g) => g.className.split(/\s+/);
const hiddenGroups = (view) => edgeGroups(view).filter((g) => classOf(g).includes("edge-hidden"));

test("the record has relations at more than one level, so the control has something to do", () => {
  const levels = new Set(mixed().relations.map((r) => r.level));
  assert.ok(levels.has(1) && levels.size >= 3, `levels: ${[...levels].join(",")}`);
});

test("every edge carries its level as a class, after its type", () => {
  const { view, graph } = draw(mixed());
  const groups = edgeGroups(view);
  assert.equal(groups.length, graph.edges.length);
  groups.forEach((g, i) => {
    const classes = classOf(g);
    assert.equal(classes[0], "edge");
    assert.equal(classes[1], `edge-${graph.edges[i].type}`);
    assert.equal(classes[2], `edge-level-${graph.edges[i].level}`);
  });
});

test("choosing a level shows the edges at that level or stronger and hides the others", () => {
  const { view, graph } = draw(mixed());
  for (const level of [1, 2, 3, 4]) {
    view.setMaxLevel(level);
    const hidden = hiddenGroups(view).length;
    assert.equal(hidden, graph.edges.filter((e) => e.level > level).length, `level ${level}`);
  }
  view.setMaxLevel(1);
  assert.ok(hiddenGroups(view).length > 0);
  view.setMaxLevel(4);
  assert.equal(hiddenGroups(view).length, 0, "showing again removes the hidden class");
});

test("the graph starts at the level it is given", () => {
  const { view, graph } = draw(mixed(), 2);
  assert.equal(hiddenGroups(view).length, graph.edges.filter((e) => e.level > 2).length);
  assert.equal(hiddenGroups(draw(mixed()).view).length, 0, "with no level given, every edge is shown");
});

test("changing the level moves nothing and keeps the zoom, the pan, the selection, and a dragged position", () => {
  const { view, layout, selection } = draw(mixed());
  const nodes = byTag(view.element, "g").filter((g) => g.getAttribute("data-key"));
  const transformsBefore = nodes.map((n) => n.getAttribute("transform"));
  const linesBefore = byClass(view.element, "edge-line").map((l) => ["x1", "y1", "x2", "y2"].map((a) => l.getAttribute(a)).join());
  view.viewport.zoomIn();
  view.viewport.panBy(12, 7);
  const world = byClass(view.element, "world")[0].getAttribute("transform");
  selection.toggle(nodes[0].getAttribute("data-key"));
  layout.move(nodes[1].getAttribute("data-key"), 100, 100);
  view.redraw();
  const movedTransforms = nodes.map((n) => n.getAttribute("transform"));
  for (const level of [1, 2, 3, 4, 2]) view.setMaxLevel(level);
  assert.deepEqual(nodes.map((n) => n.getAttribute("transform")), movedTransforms, "no topic moved");
  assert.equal(byClass(view.element, "world")[0].getAttribute("transform"), world, "the zoom and the pan are as they were");
  assert.deepEqual(selection.keys, [nodes[0].getAttribute("data-key")], "the selection is as it was");
  assert.equal(nodes[0].getAttribute("aria-pressed"), "true");
  assert.deepEqual(layout.positions.get(nodes[1].getAttribute("data-key")), { x: 100, y: 100 });
  assert.notDeepEqual(movedTransforms, transformsBefore);
  assert.equal(linesBefore.length, byClass(view.element, "edge-line").length, "no edge was rebuilt");
});

test("the positions come from every relation, so they are the same whatever level is chosen", () => {
  const record = mixed();
  const graph = buildGraph(record);
  const all = createStaticLayout({ nodes: graph.nodes, edges: graph.edges });
  const first = draw(record, 1);
  const fourth = draw(record, 4);
  assert.deepEqual([...first.layout.positions], [...all.positions]);
  assert.deepEqual([...first.layout.positions], [...fourth.layout.positions]);
});

test("a version 1 graph, whose relations have no level, is all level 1 and is never hidden", () => {
  const old = JSON.parse(JSON.stringify(mixed()));
  old.version = 1;
  for (const r of old.relations) delete r.level;
  const { view, graph } = draw(old, 1);
  assert.ok(graph.edges.every((e) => e.level === 1));
  assert.equal(hiddenGroups(view).length, 0);
});

/* ---------- the page ---------- */

test("the Links control is in the graph toolbar, with a label, and its options come from the four levels", () => {
  assert.match(page, /<label for="link-level" class="links-label">Links<\/label>\s*<select id="link-level"/);
  const toolbar = page.slice(page.indexOf('class="graph-toolbar"'), page.indexOf('id="graph"'));
  assert.ok(toolbar.includes('id="link-level"') && toolbar.includes('id="save"'));
  assert.match(script, /levelSelect\.replaceChildren\(\.\.\.LINK_LEVELS\.map/);
  assert.match(script, /levelSelect\.value = String\(state\.maxLevel\);/);
});

test("the page starts at the remembered level, and a change is remembered and applied without a redraw", () => {
  assert.match(script, /maxLevel: loadLevel\(storage\)/);
  assert.match(script, /createGraphView\(\{[^}]*maxLevel: state\.maxLevel \}\)/);
  const change = script.slice(script.indexOf('levelSelect.addEventListener("change"'), script.indexOf('$("study").addEventListener'));
  assert.match(change, /state\.maxLevel = readLevel\(levelSelect\.value\);/);
  assert.match(change, /saveLevel\(storage, state\.maxLevel\);/);
  assert.match(change, /state\.graphView\?\.setMaxLevel\(state\.maxLevel\);/);
  assert.match(change, /drawHeader\(\);\s*drawSide\(\);/);
  assert.doesNotMatch(change, /drawGraph\(|show\(/, "choosing a level does not rebuild the graph");
});

test("the details and the header follow the chosen level", () => {
  assert.match(script, /renderDetails\(document, \$\("details"\), state\.record, state\.focusKey, \{ maxLevel: state\.maxLevel \}\)/);
  assert.match(script, /renderHeader\(document, \$\("current"\), state\.record, \{ saved: state\.saved, maxLevel: state\.maxLevel \}\)/);
});

test("the choice is a preference of the page: it is not a setting and not part of a saved graph", () => {
  assert.match(script, /window\.localStorage/);
  assert.doesNotMatch(read("reader/store.js"), /LinkLevel|maxLevel/);
  assert.doesNotMatch(read("reader/ontology/store.js"), /maxLevel|LinkLevel/);
});

test("weaker relations are drawn lighter, hidden ones are not drawn, and the legend explains the lighter lines", () => {
  const opacity = (level) => Number(new RegExp(`\\.edge-level-${level} \\{ opacity: ([0-9.]+); \\}`).exec(css)?.[1]);
  const [two, three, four] = [2, 3, 4].map(opacity);
  assert.ok(two < 1 && three < two && four < three, `opacities ${two}, ${three}, ${four}`);
  assert.doesNotMatch(css, /\.edge-level-1 \{/, "a sentence-level edge is drawn at full strength");
  assert.match(css, /\.edge-hidden \{\s*display: none;/);
  assert.match(page, /<li class="legend-item legend-near">lighter: only near each other<\/li>/);
  assert.match(css, /\.legend-near::before/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /#[0-9a-fA-F]{3,8}\b|\brgb|\bhsl/, "still no color value");
});
