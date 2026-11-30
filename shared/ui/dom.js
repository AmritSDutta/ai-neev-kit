// Tiny DOM helpers. Text always goes through textContent, never HTML.

export function docOf(node) {
  return node?.ownerDocument || globalThis.document;
}

/** Creates an element. `text`, when given, is set with textContent. */
export function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

let counter = 0;
export function uniqueId(prefix = "nk") {
  counter += 1;
  return `${prefix}-${counter}`;
}
