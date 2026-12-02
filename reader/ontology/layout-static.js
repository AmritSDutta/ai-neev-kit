// The static layout: the most connected topics sit nearest the centre and the rest go on rings around them. The rings are
// ellipses, so the picture uses the whole width of a wide canvas. The same graph always gives the same picture. No physics, no randomness, no dependency.
//
// The layout interface (the same for every layout, now and later):
//   layout({ nodes, edges, width, height }) -> Map(key -> { x, y })      synchronous and deterministic
// and a session that also takes drags:
//   createStaticLayout(input) -> { positions: Map, move(key, x, y) }

// Room kept at the edges for the largest node and its label (more below than above, where the label sits).
const MARGIN_X = 90;
const MARGIN_Y = 60;
const RING_STEP = 6; // ring k holds up to 6 * k topics

/** Positions for every node, in a width by height box. */
export function layoutStatic({ nodes, edges = [], width = 800, height = 560 }) {
  const list = Array.isArray(nodes) ? nodes : [];
  const degree = new Map(list.map((n) => [n.key, 0]));
  for (const e of edges) {
    if (degree.has(e.from)) degree.set(e.from, degree.get(e.from) + 1);
    if (degree.has(e.to)) degree.set(e.to, degree.get(e.to) + 1);
  }
  const order = [...list].sort((a, b) => degree.get(b.key) - degree.get(a.key) || (b.count ?? 0) - (a.count ?? 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const cx = width / 2;
  const cy = height / 2;
  const radiusX = Math.max(40, width / 2 - MARGIN_X);
  const radiusY = Math.max(40, height / 2 - MARGIN_Y);
  const out = new Map();
  if (!order.length) return out;
  out.set(order[0].key, { x: cx, y: cy });

  const rest = order.slice(1);
  let rings = 0;
  for (let left = rest.length, k = 1; left > 0; k++) {
    rings += 1;
    left -= RING_STEP * k;
  }
  let at = 0;
  for (let k = 1; k <= rings; k++) {
    const members = rest.slice(at, at + RING_STEP * k);
    at += members.length;
    const scale = k / rings;
    // every other ring is turned by half a step, so neighbours on two rings do not line up
    const turn = k % 2 === 0 ? Math.PI / members.length : 0;
    members.forEach((node, i) => {
      const angle = -Math.PI / 2 + turn + (2 * Math.PI * i) / members.length;
      out.set(node.key, { x: round(cx + radiusX * scale * Math.cos(angle)), y: round(cy + radiusY * scale * Math.sin(angle)) });
    });
  }
  return out;
}

const round = (n) => Math.round(n * 100) / 100;

/**
 * A layout session: where the nodes are, and what happens when one is dragged. A static layout just keeps the new position.
 * A later layout may move the neighbours too, which is why a drag is reported as a position change and nothing else.
 */
export function createStaticLayout(input) {
  const positions = layoutStatic(input);
  return {
    positions,
    move(key, x, y) {
      if (!positions.has(key) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      positions.set(key, { x, y });
      return true;
    },
  };
}
