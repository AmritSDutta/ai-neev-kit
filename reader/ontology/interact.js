// Pan, zoom, and selection for the graph. The maths and the state are pure and do not depend on the layout. Only `bindPanZoom`
// touches elements (pointer, wheel, and key events). A drag of one node is handled in graph.js and reported as a position change.

export const ZOOM = Object.freeze({ min: 0.4, max: 4, step: 1.25 });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** A view transform: the world is scaled by `k` and then moved by `(x, y)`. */
export const IDENTITY = Object.freeze({ x: 0, y: 0, k: 1 });

/** The transform after zooming by `factor` around the point `(px, py)`, which stays where it is on screen. */
export function zoomAt(t, factor, px, py) {
  const k = clamp(t.k * factor, ZOOM.min, ZOOM.max);
  const ratio = k / t.k;
  return { x: px - (px - t.x) * ratio, y: py - (py - t.y) * ratio, k };
}

export const panBy = (t, dx, dy) => ({ x: t.x + dx, y: t.y + dy, k: t.k });

/** The point of the world that is shown at screen point `(px, py)`. */
export const toWorld = (t, px, py) => ({ x: (px - t.x) / t.k, y: (py - t.y) / t.k });

export const toAttribute = (t) => `translate(${round(t.x)} ${round(t.y)}) scale(${round(t.k)})`;
const round = (n) => Math.round(n * 1000) / 1000;

/** The current view and the buttons' actions. `onChange(transform)` is called after each change. */
export function createViewport({ width = 800, height = 560, onChange = () => {} } = {}) {
  let t = IDENTITY;
  const set = (next) => {
    t = next;
    onChange(t);
  };
  const centre = { x: width / 2, y: height / 2 };
  return {
    get transform() { return t; },
    zoomIn: () => set(zoomAt(t, ZOOM.step, centre.x, centre.y)),
    zoomOut: () => set(zoomAt(t, 1 / ZOOM.step, centre.x, centre.y)),
    zoomAt: (factor, px, py) => set(zoomAt(t, factor, px, py)),
    panBy: (dx, dy) => set(panBy(t, dx, dy)),
    reset: () => set(IDENTITY),
  };
}

/** The set of selected topics. `onChange(keys)` receives the keys in the order they were selected. */
export function createSelection({ onChange = () => {} } = {}) {
  const keys = new Set();
  const fire = () => onChange([...keys]);
  return {
    has: (key) => keys.has(key),
    get keys() { return [...keys]; },
    get size() { return keys.size; },
    toggle(key) {
      if (keys.has(key)) keys.delete(key);
      else keys.add(key);
      fire();
      return keys.has(key);
    },
    selectAll(all) {
      keys.clear();
      for (const key of all) keys.add(key);
      fire();
    },
    clear() {
      if (!keys.size) return;
      keys.clear();
      fire();
    },
    /** Keeps only keys that still exist (after another graph is opened). */
    retain(valid) {
      const ok = new Set(valid);
      for (const key of [...keys]) if (!ok.has(key)) keys.delete(key);
      fire();
    },
  };
}

/** Converts a pointer position to the SVG's own units (its `viewBox`), whatever size it is drawn at. */
export function clientToView(svg, clientX, clientY, view) {
  const box = svg.getBoundingClientRect();
  const w = box.width || view.width;
  const h = box.height || view.height;
  return { x: ((clientX - box.left) * view.width) / w, y: ((clientY - box.top) * view.height) / h };
}

const KEY_PAN = 40;

/**
 * Makes the background of the graph draggable, the wheel zoom, and the arrow, plus, minus, and zero keys work.
 * `isBackground(target)` says whether a pointer-down is on empty space (a node handles its own).
 * Returns a function that removes the listeners.
 */
export function bindPanZoom({ svg, viewport, view, isBackground }) {
  let drag = null;
  const point = (event) => clientToView(svg, event.clientX, event.clientY, view);

  const down = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (!isBackground(event.target)) return;
    drag = { ...point(event), id: event.pointerId };
    svg.setPointerCapture?.(event.pointerId);
  };
  const move = (event) => {
    if (!drag || (drag.id !== undefined && event.pointerId !== drag.id)) return;
    const p = point(event);
    viewport.panBy(p.x - drag.x, p.y - drag.y);
    drag = { ...p, id: drag.id };
  };
  const up = (event) => {
    if (!drag) return;
    svg.releasePointerCapture?.(event.pointerId);
    drag = null;
  };
  const wheel = (event) => {
    event.preventDefault();
    const p = point(event);
    viewport.zoomAt(event.deltaY < 0 ? ZOOM.step : 1 / ZOOM.step, p.x, p.y);
  };
  const key = (event) => {
    if (event.target !== svg) return; // a focused node keeps its own keys
    const handled = {
      ArrowLeft: () => viewport.panBy(KEY_PAN, 0),
      ArrowRight: () => viewport.panBy(-KEY_PAN, 0),
      ArrowUp: () => viewport.panBy(0, KEY_PAN),
      ArrowDown: () => viewport.panBy(0, -KEY_PAN),
      "+": () => viewport.zoomIn(),
      "=": () => viewport.zoomIn(),
      "-": () => viewport.zoomOut(),
      0: () => viewport.reset(),
    }[event.key];
    if (!handled) return;
    event.preventDefault();
    handled();
  };

  svg.addEventListener("pointerdown", down);
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", up);
  svg.addEventListener("wheel", wheel);
  svg.addEventListener("keydown", key);
  return () => {
    svg.removeEventListener("pointerdown", down);
    svg.removeEventListener("pointermove", move);
    svg.removeEventListener("pointerup", up);
    svg.removeEventListener("pointercancel", up);
    svg.removeEventListener("wheel", wheel);
    svg.removeEventListener("keydown", key);
  };
}
