// Draws the topic graph as SVG. Every element is made with createElementNS and every text with textContent. Colors, line
// styles, and arrowheads come from classes in ontology.css, which use the theme variables, so a theme change recolors the
// graph with no redraw. The code sets only geometry (positions, radii, the transform) as attributes.

import { RELATION_TYPES } from "../../shared/ontology/common.js";
import { toAttribute, toWorld, clientToView, createViewport, bindPanZoom } from "./interact.js";

export const SVG_NS = "http://www.w3.org/2000/svg";
export const VIEW = Object.freeze({ width: 800, height: 560 });
const MIN_RADIUS = 13;
const MAX_RADIUS = 30;
const LABEL_CHARS = 18;
const DRAG_THRESHOLD = 4;

/** Node size follows how often the topic occurs, between a minimum and a maximum radius. */
export function nodeRadius(count, maxCount) {
  const share = maxCount > 0 ? Math.sqrt(Math.max(0, count) / maxCount) : 0;
  return Math.round((MIN_RADIUS + (MAX_RADIUS - MIN_RADIUS) * share) * 100) / 100;
}

/** A label cut to a short length with an ellipsis. The full text stays in the tooltip and the details. */
export function shortLabel(label, max = LABEL_CHARS) {
  const text = String(label ?? "");
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** The two ends of an edge between two circles, so the arrowhead touches the second circle and the line does not enter either. */
export function edgeEnds(a, b, ra, rb) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  return { x1: a.x + ux * ra, y1: a.y + uy * ra, x2: b.x - ux * (rb + 2), y2: b.y - uy * (rb + 2) };
}

const round = (n) => Math.round(n * 100) / 100;

function make(doc, tag, className, attrs = {}) {
  const node = doc.createElementNS(SVG_NS, tag);
  if (className) node.setAttribute("class", className);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

/** One arrowhead per relation type, each a different shape (the shape is the cue; color only reinforces it). */
function markerFor(doc, type) {
  const marker = make(doc, "marker", `arrow arrow-${type}`, {
    id: `ont-arrow-${type}`, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: "auto",
  });
  if (type === "related-to") marker.append(make(doc, "circle", "", { cx: 5, cy: 5, r: 3 }));
  else if (type === "part-of") marker.append(make(doc, "path", "", { d: "M1 5 L5 1.5 L9 5 L5 8.5 Z" }));
  else if (type === "uses") marker.append(make(doc, "path", "", { d: "M2 1.5 L8 5 L2 8.5" }));
  else marker.append(make(doc, "path", "", { d: "M1 1.5 L9 5 L1 8.5 Z" })); // is-a (hollow) and causes (solid)
  return marker;
}

const LABELS = Object.freeze({ "is-a": "is a", "part-of": "part of", causes: "causes", uses: "uses", "related-to": "related" });
export const relationLabel = (type) => LABELS[type] ?? "related";

/**
 * @param {object} args
 * @param {Document} args.doc
 * @param {{ nodes: object[], edges: object[] }} args.graph from `buildGraph`
 * @param {{ positions: Map, move(key, x, y): boolean }} args.layout a layout session
 * @param {{ toggle(key): boolean, has(key): boolean }} args.selection
 * @param {(key: string) => void} [args.onFocusNode] called when a node is selected, so the details can show it
 * @param {number} [args.maxLevel] draw the relations at this level or stronger (1 to 4); `setMaxLevel` changes it without a redraw
 * @returns {{ element, viewport, sync(keys), setMaxLevel(level), redraw(), destroy() }}
 */
export function createGraphView({ doc, graph, layout, selection, onFocusNode = () => {}, view = VIEW, maxLevel = 4 }) {
  const svg = make(doc, "svg", "graph", { viewBox: `0 0 ${view.width} ${view.height}`, role: "group", tabindex: 0, "aria-label": "Topic graph. Use the arrow keys to move, plus and minus to zoom, and zero to reset." });
  const defs = make(doc, "defs");
  for (const type of RELATION_TYPES) defs.append(markerFor(doc, type));
  const background = make(doc, "rect", "bg", { x: 0, y: 0, width: view.width, height: view.height });
  const world = make(doc, "g", "world");
  const edgeLayer = make(doc, "g", "edges");
  const nodeLayer = make(doc, "g", "nodes");
  world.append(edgeLayer, nodeLayer);
  svg.append(defs, background, world);

  const viewport = createViewport({ ...view, onChange: (t) => world.setAttribute("transform", toAttribute(t)) });
  world.setAttribute("transform", toAttribute(viewport.transform));
  const unbind = bindPanZoom({ svg, viewport, view, isBackground: (target) => target === svg || target === background });

  const maxCount = Math.max(1, ...graph.nodes.map((n) => n.count));
  const radius = new Map(graph.nodes.map((n) => [n.key, nodeRadius(n.count, maxCount)]));
  const edgeParts = [];
  const nodeParts = new Map();

  for (const edge of graph.edges) {
    const baseClass = `edge edge-${edge.type} edge-level-${edge.level ?? 1}`;
    const group = make(doc, "g", baseClass);
    const line = make(doc, "line", "edge-line", { "marker-end": `url(#ont-arrow-${edge.type})` });
    const label = make(doc, "text", "edge-label", { "text-anchor": "middle" });
    label.textContent = relationLabel(edge.type);
    const tip = make(doc, "title");
    tip.textContent = `${relationLabel(edge.type)}: ${edge.evidence}`;
    group.append(tip, line, label);
    edgeLayer.append(group);
    edgeParts.push({ edge, line, label, group, baseClass });
  }

  for (const node of graph.nodes) {
    const r = radius.get(node.key);
    const group = make(doc, "g", `node${node.top ? " node-top" : ""}`, { tabindex: 0, role: "button", "aria-pressed": "false", "data-key": node.key });
    group.setAttribute("aria-label", `${node.label}, mentioned ${node.count} ${node.count === 1 ? "time" : "times"}, ${node.degree} ${node.degree === 1 ? "relation" : "relations"}`);
    const tip = make(doc, "title");
    tip.textContent = `${node.label} (${node.count})`;
    const circle = make(doc, "circle", "node-circle", { r });
    const text = make(doc, "text", "node-label", { y: r + 14, "text-anchor": "middle" });
    text.textContent = shortLabel(node.label);
    group.append(tip, circle, text);
    nodeLayer.append(group);
    nodeParts.set(node.key, { node, group });
    bindNode(node.key, group);
  }

  function place() {
    for (const { node, group } of nodeParts.values()) {
      const p = layout.positions.get(node.key) ?? { x: view.width / 2, y: view.height / 2 };
      group.setAttribute("transform", `translate(${round(p.x)} ${round(p.y)})`);
    }
    for (const { edge, line, label } of edgeParts) {
      const a = layout.positions.get(edge.from);
      const b = layout.positions.get(edge.to);
      if (!a || !b) continue;
      const ends = edgeEnds(a, b, radius.get(edge.from) ?? MIN_RADIUS, radius.get(edge.to) ?? MIN_RADIUS);
      for (const [name, value] of Object.entries(ends)) line.setAttribute(name, round(value));
      label.setAttribute("x", round((a.x + b.x) / 2));
      label.setAttribute("y", round((a.y + b.y) / 2 - 5));
    }
  }

  /** Shows the relations at this level or stronger and hides the rest. Nothing moves and nothing is rebuilt. */
  function setMaxLevel(level) {
    for (const { edge, group, baseClass } of edgeParts) group.setAttribute("class", (edge.level ?? 1) > level ? `${baseClass} edge-hidden` : baseClass);
  }

  function sync(keys) {
    const chosen = new Set(keys);
    for (const [key, { group }] of nodeParts) {
      const on = chosen.has(key);
      group.setAttribute("class", `node${nodeParts.get(key).node.top ? " node-top" : ""}${on ? " node-selected" : ""}`);
      group.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  /** A node: a click (or Enter, or Space) toggles it; a drag moves it. */
  function bindNode(key, group) {
    let drag = null;
    group.addEventListener("pointerdown", (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
      group.setPointerCapture?.(event.pointerId);
    });
    group.addEventListener("pointermove", (event) => {
      if (!drag || (drag.id !== undefined && event.pointerId !== drag.id)) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) return;
      drag.moved = true;
      const p = clientToView(svg, event.clientX, event.clientY, view);
      const w = toWorld(viewport.transform, p.x, p.y);
      if (layout.move(key, w.x, w.y)) place();
    });
    const end = (event) => {
      if (!drag) return;
      const wasClick = !drag.moved;
      group.releasePointerCapture?.(event.pointerId);
      drag = null;
      if (wasClick) activate(key);
    };
    group.addEventListener("pointerup", end);
    group.addEventListener("pointercancel", () => { drag = null; });
    group.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      activate(key);
    });
  }

  function activate(key) {
    const on = selection.toggle(key);
    if (on) onFocusNode(key);
  }

  place();
  sync([]);
  setMaxLevel(maxLevel);
  return { element: svg, viewport, sync, setMaxLevel, redraw: place, destroy: unbind };
}
