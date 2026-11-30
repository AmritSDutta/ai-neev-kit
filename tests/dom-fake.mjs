// A very small DOM for testing the UI modules in Node. Not a test file.
// Any use of innerHTML, outerHTML, insertAdjacentHTML, or .style throws.

export class FakeElement {
  constructor(tagName, doc) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = doc;
    this.children = [];
    this.parentNode = null;
    this._text = "";
    this._attrs = new Map();
    this._listeners = new Map();
    this.className = "";
    this.id = "";
    this.value = "";
    this.checked = false;
    this.hidden = false;
    this.disabled = false;
    this.type = "";
    this.scrollTop = 0;
    this.scrollHeight = 0;
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._text = v == null ? "" : String(v); }
  get firstChild() { return this.children[0] ?? null; }
  get lastChild() { return this.children.at(-1) ?? null; }
  set innerHTML(_) { throw new Error("innerHTML is not allowed"); }
  get innerHTML() { throw new Error("innerHTML is not allowed"); }
  set outerHTML(_) { throw new Error("outerHTML is not allowed"); }
  insertAdjacentHTML() { throw new Error("insertAdjacentHTML is not allowed"); }
  get style() { throw new Error("inline style is not allowed"); }
  _adopt(node) {
    if (typeof node === "string") { const t = this.ownerDocument.createElement("#text"); t._text = node; node = t; }
    node.remove?.();
    node.parentNode = this;
    return node;
  }
  append(...nodes) { for (const n of nodes) this.children.push(this._adopt(n)); this.scrollHeight = this.children.length; }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this._text = ""; this.append(...nodes); }
  remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; } }
  setAttribute(k, v) { this._attrs.set(k, String(v)); }
  getAttribute(k) { return this._attrs.has(k) ? this._attrs.get(k) : null; }
  removeAttribute(k) { this._attrs.delete(k); }
  hasAttribute(k) { return this._attrs.has(k); }
  addEventListener(type, fn) { (this._listeners.get(type) ?? this._listeners.set(type, new Set()).get(type)).add(fn); }
  removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
  fire(type, extra = {}) {
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
    for (const fn of [...(this._listeners.get(type) ?? [])]) fn(event);
    return event;
  }
  click() { if (!this.disabled) this.fire("click"); }
  listenerCount(type) { return this._listeners.get(type)?.size ?? 0; }
}

export class FakeDocument {
  constructor() {
    this.documentElement = new FakeElement("html", this);
    this.body = new FakeElement("body", this);
    this.created = [];
  }
  createElement(tag) { const e = new FakeElement(tag, this); this.created.push(e); return e; }
}

export function walk(node, visit) {
  visit(node);
  for (const child of node.children) walk(child, visit);
}

export function findAll(root, predicate) {
  const out = [];
  walk(root, (n) => { if (predicate(n)) out.push(n); });
  return out;
}

export const byTag = (root, tag) => findAll(root, (n) => n.tagName === tag.toUpperCase());
export const byClass = (root, cls) => findAll(root, (n) => n.className.split(/\s+/).includes(cls));
export const byText = (root, text) => findAll(root, (n) => n.tagName !== "#TEXT" && n.textContent === text);

/** Finds the control whose <label> has this text. */
export function controlFor(root, labelText, nth = 0) {
  const labels = findAll(root, (n) => n.tagName === "LABEL" && n.textContent === labelText);
  const label = labels[nth];
  if (!label) throw new Error(`No label "${labelText}" (#${nth})`);
  const control = findAll(root, (n) => n.id === label.htmlFor && n.tagName !== "LABEL")[0];
  if (!control) throw new Error(`No control for label "${labelText}"`);
  return control;
}

export function isVisible(node) {
  for (let n = node; n; n = n.parentNode) if (n.hidden) return false;
  return true;
}
