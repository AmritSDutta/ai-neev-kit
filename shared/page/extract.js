// Shared by the reader (its page snapshot) and the agent (builtin_read_page).
// extractPage runs inside the page through the extension scripting API (executeScript with func: extractPage).
// Chrome serializes the function by its source text, so it must not use anything outside itself:
// no imports, no module-level constants, no helper functions defined elsewhere.
// It only reads the page. It does not change it.

/**
 * @param {{ includeSelection?: boolean }} [options]
 * @param {{ document: any, window: any }} [env] replaces the page's document and window (used by tests)
 * @returns {{ title: string, url: string, description: string, headings: string[], text: string, selection: string, wordCount: number }}
 */
export function extractPage(options, env) {
  const doc = (env && env.document) || document;
  const win = (env && env.window) || window;
  const includeSelection = !options || options.includeSelection !== false;

  const MAX_TEXT = 40000;
  const MAX_SELECTION = 10000;
  const MAX_SCAN = 1000000;
  const MAX_HEADINGS = 50;
  const SKIP = { script: 1, style: 1, nav: 1, footer: 1, aside: 1, noscript: 1, svg: 1 };
  const BLOCK = {
    p: 1, div: 1, section: 1, article: 1, main: 1, header: 1, li: 1, ul: 1, ol: 1, tr: 1, table: 1, blockquote: 1,
    pre: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, br: 1, figure: 1, figcaption: 1, dl: 1, dt: 1, dd: 1,
    form: 1, fieldset: 1, hr: 1, details: 1, summary: 1,
  };
  const HEADING = { h1: 1, h2: 1, h3: 1 };
  const collapse = (s) => String(s || "").replace(/\s+/g, " ").trim();

  const container =
    doc.querySelector("article") || doc.querySelector("main") || doc.querySelector("[role=main]") || doc.body;

  const blocks = [];
  const headings = [];
  let current = "";
  let headingBuf = null;
  let scanned = 0;
  const flush = () => {
    const t = collapse(current);
    if (t) blocks.push(t);
    current = "";
  };

  if (container) {
    const stack = [{ node: container, exit: false }];
    while (stack.length && scanned <= MAX_SCAN) {
      const { node, exit } = stack.pop();
      if (exit) {
        const tag = node.tagName.toLowerCase();
        if (HEADING[tag] && headingBuf !== null) {
          const h = collapse(headingBuf);
          if (h && headings.length < MAX_HEADINGS) headings.push(h.slice(0, 200));
          headingBuf = null;
        }
        if (BLOCK[tag]) flush();
        continue;
      }
      if (node.nodeType === 3) {
        const v = String(node.nodeValue == null ? node.data || "" : node.nodeValue);
        current += v;
        if (headingBuf !== null) headingBuf += v;
        scanned += v.length;
        continue;
      }
      if (node.nodeType !== 1) continue;
      const tag = String(node.tagName).toLowerCase();
      if (SKIP[tag]) continue;
      if (typeof node.hasAttribute === "function" && node.hasAttribute("hidden")) continue;
      if (BLOCK[tag]) flush();
      if (tag === "td" || tag === "th") current += " "; // cells of a row are words apart, not glued together
      if (HEADING[tag]) headingBuf = "";
      stack.push({ node, exit: true });
      const kids = node.childNodes || [];
      for (let i = kids.length - 1; i >= 0; i--) stack.push({ node: kids[i], exit: false });
    }
    flush();
  }

  const full = blocks.join("\n");
  const wordCount = full ? full.split(/\s+/).filter(Boolean).length : 0;

  let selection = "";
  if (includeSelection && typeof win.getSelection === "function") {
    const s = win.getSelection();
    selection = collapse(s ? s.toString() : "").slice(0, MAX_SELECTION);
  }

  const meta = doc.querySelector('meta[name="description"]');
  const description = collapse(meta && typeof meta.getAttribute === "function" ? meta.getAttribute("content") : "").slice(0, 500);

  return {
    title: collapse(doc.title).slice(0, 300),
    url: String((win.location && win.location.href) || ""),
    description,
    headings,
    text: full.length > MAX_TEXT ? full.slice(0, MAX_TEXT) : full,
    selection,
    wordCount,
  };
}
