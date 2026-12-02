import test from "node:test";
import assert from "node:assert/strict";
import { layoutStatic, createStaticLayout } from "../reader/ontology/layout-static.js";
import {
  zoomAt, panBy, toWorld, toAttribute, IDENTITY, ZOOM, createViewport, createSelection, clientToView, bindPanZoom,
} from "../reader/ontology/interact.js";
import { FakeDocument } from "./dom-fake.mjs";

const makeNodes = (n) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, label: `Topic ${i}`, count: n - i, degree: 0 }));
const ring = (n) => Array.from({ length: n }, (_, i) => ({ from: `k${i}`, to: `k${(i + 1) % n}` }));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* ---------- the static layout ---------- */

test("the layout gives every node a position, inside the box, and the same ones every time", () => {
  for (const n of [0, 1, 2, 5, 7, 10, 20, 40]) {
    const input = { nodes: makeNodes(n), edges: n > 2 ? ring(n) : [], width: 800, height: 560 };
    const a = layoutStatic(input);
    const b = layoutStatic(input);
    assert.equal(a.size, n);
    assert.deepEqual([...a.entries()], [...b.entries()], `${n} nodes: same input, same output`);
    for (const p of a.values()) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.ok(p.x >= 0 && p.x <= 800 && p.y >= 0 && p.y <= 560, `${n} nodes: ${JSON.stringify(p)} is outside the box`);
    }
  }
});

test("no two of up to 10 nodes are placed close together", () => {
  for (let n = 2; n <= 10; n++) {
    const positions = [...layoutStatic({ nodes: makeNodes(n), edges: ring(n), width: 800, height: 560 }).values()];
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) assert.ok(dist(positions[i], positions[j]) >= 60, `${n} nodes: two are only ${dist(positions[i], positions[j]).toFixed(1)} apart`);
    }
  }
});

test("the most connected topic is at the centre, and the others are on rings around it", () => {
  const nodes = makeNodes(7);
  const edges = [{ from: "k3", to: "k0" }, { from: "k3", to: "k1" }, { from: "k3", to: "k2" }, { from: "k3", to: "k4" }];
  const positions = layoutStatic({ nodes, edges, width: 800, height: 560 });
  assert.deepEqual(positions.get("k3"), { x: 400, y: 280 });
  const radii = nodes.filter((n) => n.key !== "k3").map((n) => dist(positions.get(n.key), { x: 400, y: 280 }));
  assert.ok(radii.every((r) => r > 50));
});

test("the order does not depend on the order the nodes are given in", () => {
  const nodes = makeNodes(8);
  const forward = layoutStatic({ nodes, edges: ring(8) });
  const backward = layoutStatic({ nodes: [...nodes].reverse(), edges: ring(8) });
  assert.deepEqual([...forward.entries()].sort(), [...backward.entries()].sort());
});

test("a drag is reported as a position change and nothing else", () => {
  const layout = createStaticLayout({ nodes: makeNodes(5), edges: ring(5) });
  const before = new Map([...layout.positions].map(([k, p]) => [k, { ...p }]));
  assert.equal(layout.move("k2", 10, 20), true);
  assert.deepEqual(layout.positions.get("k2"), { x: 10, y: 20 });
  for (const key of ["k0", "k1", "k3", "k4"]) assert.deepEqual(layout.positions.get(key), before.get(key), "the others stay where they were");
  assert.equal(layout.move("nope", 1, 1), false);
  assert.equal(layout.move("k2", NaN, 1), false);
  assert.deepEqual(layout.positions.get("k2"), { x: 10, y: 20 });
});

/* ---------- pan, zoom, and selection do not depend on the layout ---------- */

test("zooming keeps the point under the pointer where it is, and stays within the limits", () => {
  const t = zoomAt(IDENTITY, 2, 300, 200);
  assert.equal(t.k, 2);
  assert.deepEqual(toWorld(t, 300, 200), toWorld(IDENTITY, 300, 200));
  let big = IDENTITY;
  for (let i = 0; i < 40; i++) big = zoomAt(big, 2, 0, 0);
  assert.equal(big.k, ZOOM.max);
  let small = IDENTITY;
  for (let i = 0; i < 40; i++) small = zoomAt(small, 0.5, 0, 0);
  assert.equal(small.k, ZOOM.min);
});

test("panning moves the view, and toWorld undoes the transform", () => {
  const t = panBy(zoomAt(IDENTITY, 2, 0, 0), 30, -10);
  assert.deepEqual(t, { x: 30, y: -10, k: 2 });
  const world = toWorld(t, 130, 90);
  assert.deepEqual(world, { x: 50, y: 50 });
  assert.equal(toAttribute({ x: 1.23456, y: 2, k: 1.5 }), "translate(1.235 2) scale(1.5)");
});

test("the viewport zooms around the centre, resets, and reports every change", () => {
  const seen = [];
  const viewport = createViewport({ width: 800, height: 560, onChange: (t) => seen.push(t) });
  viewport.zoomIn();
  assert.ok(viewport.transform.k > 1);
  assert.deepEqual(toWorld(viewport.transform, 400, 280), { x: 400, y: 280 }, "the centre stays put");
  viewport.panBy(10, 5);
  viewport.zoomOut();
  viewport.reset();
  assert.deepEqual(viewport.transform, IDENTITY);
  assert.equal(seen.length, 4);
});

test("the selection toggles, selects all, clears, and keeps the order it was made in", () => {
  const seen = [];
  const selection = createSelection({ onChange: (keys) => seen.push(keys) });
  assert.equal(selection.toggle("a"), true);
  assert.equal(selection.toggle("b"), true);
  assert.equal(selection.toggle("a"), false);
  assert.deepEqual(selection.keys, ["b"]);
  assert.equal(selection.has("b"), true);
  selection.selectAll(["x", "y", "z"]);
  assert.deepEqual(selection.keys, ["x", "y", "z"]);
  assert.equal(selection.size, 3);
  selection.retain(["y", "q"]);
  assert.deepEqual(selection.keys, ["y"]);
  selection.clear();
  const calls = seen.length;
  selection.clear();
  assert.equal(seen.length, calls, "clearing an empty selection is not a change");
  assert.deepEqual(selection.keys, []);
});

/* ---------- the pointer, wheel, and key handling, against a fake svg ---------- */

function setup() {
  const doc = new FakeDocument();
  const svg = doc.createElement("svg");
  svg.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 280 }); // drawn at half size
  svg.setPointerCapture = () => {};
  svg.releasePointerCapture = () => {};
  const bg = doc.createElement("rect");
  const node = doc.createElement("g");
  const view = { width: 800, height: 560 };
  const viewport = createViewport({ ...view });
  const unbind = bindPanZoom({ svg, viewport, view, isBackground: (t) => t === svg || t === bg });
  return { svg, bg, node, viewport, unbind };
}

test("a pointer position becomes the svg's own units whatever size it is drawn at", () => {
  const { svg } = setup();
  assert.deepEqual(clientToView(svg, 300, 190, { width: 800, height: 560 }), { x: 400, y: 280 });
});

test("dragging the background pans, in the svg's own units; dragging a node does not", () => {
  const { svg, bg, node, viewport } = setup();
  svg.fire("pointerdown", { target: bg, button: 0, clientX: 200, clientY: 100, pointerId: 1 });
  svg.fire("pointermove", { target: bg, clientX: 220, clientY: 110, pointerId: 1 });
  assert.deepEqual([viewport.transform.x, viewport.transform.y], [40, 20], "20 and 10 pixels are 40 and 20 units at half size");
  svg.fire("pointerup", { target: bg, pointerId: 1 });
  svg.fire("pointermove", { target: bg, clientX: 300, clientY: 300, pointerId: 1 });
  assert.deepEqual([viewport.transform.x, viewport.transform.y], [40, 20], "no pan after the pointer is up");
  svg.fire("pointerdown", { target: node, button: 0, clientX: 200, clientY: 100, pointerId: 2 });
  svg.fire("pointermove", { target: node, clientX: 260, clientY: 140, pointerId: 2 });
  assert.deepEqual([viewport.transform.x, viewport.transform.y], [40, 20], "a node drag is not a pan");
  svg.fire("pointerdown", { target: bg, button: 2, clientX: 0, clientY: 0, pointerId: 3 });
  svg.fire("pointermove", { target: bg, clientX: 50, clientY: 50, pointerId: 3 });
  assert.deepEqual([viewport.transform.x, viewport.transform.y], [40, 20], "only the main button pans");
});

test("the wheel zooms around the pointer and is not left to scroll the page", () => {
  const { svg, bg, viewport } = setup();
  const event = svg.fire("wheel", { target: bg, deltaY: -100, clientX: 300, clientY: 190 });
  assert.equal(event.defaultPrevented, true);
  assert.ok(viewport.transform.k > 1);
  assert.deepEqual(toWorld(viewport.transform, 400, 280), { x: 400, y: 280 }, "the point under the pointer stays put");
  svg.fire("wheel", { target: bg, deltaY: 100, clientX: 300, clientY: 190 });
  assert.ok(Math.abs(viewport.transform.k - 1) < 1e-9);
});

test("the arrow, plus, minus, and zero keys work on the graph and leave a focused node's keys alone", () => {
  const { svg, node, viewport } = setup();
  svg.fire("keydown", { target: svg, key: "ArrowLeft" });
  assert.equal(viewport.transform.x, 40);
  svg.fire("keydown", { target: svg, key: "ArrowDown" });
  assert.equal(viewport.transform.y, -40);
  svg.fire("keydown", { target: svg, key: "+" });
  assert.ok(viewport.transform.k > 1);
  svg.fire("keydown", { target: svg, key: "-" });
  svg.fire("keydown", { target: svg, key: "0" });
  assert.deepEqual(viewport.transform, IDENTITY);
  svg.fire("keydown", { target: node, key: "ArrowLeft" });
  assert.deepEqual(viewport.transform, IDENTITY, "a key pressed on a node is not a pan");
  const other = svg.fire("keydown", { target: svg, key: "q" });
  assert.equal(other.defaultPrevented, false);
});

test("unbinding removes every listener", () => {
  const { svg, unbind } = setup();
  assert.ok(svg.listenerCount("pointerdown") > 0 && svg.listenerCount("wheel") > 0 && svg.listenerCount("keydown") > 0);
  unbind();
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "wheel", "keydown"]) assert.equal(svg.listenerCount(type), 0, type);
});
