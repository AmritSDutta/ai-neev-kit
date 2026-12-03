// builtin_highlight_page (reader only): marks passages the model picked, on the page the user is reading.
//
// The model chooses the passages (semantic matching) and copies each one word for word from the page sections it was given.
// `highlightInPage` then finds each quote in the live page and paints it with the CSS Custom Highlight API. That API
// paints ranges without adding, removing, or changing any node, so the page's content stays as it was. A quote that is not
// on the page is reported back as not found, so a paraphrase or an invented quote never highlights anything.

export const HIGHLIGHT_TOOL_NAME = "builtin_highlight_page";
export const HIGHLIGHT_BUDGET = Object.freeze({ maxCalls: 3 });
export const HIGHLIGHT_LIMITS = Object.freeze({ maxQuotes: 10, minQuoteChars: 12, maxQuoteChars: 400, maxMatchesPerQuote: 5, maxRanges: 50, maxScan: 2000000 });

export const HIGHLIGHT_NAME = "ai-neev-kit-find";

const DEFINITION = {
  name: HIGHLIGHT_TOOL_NAME,
  description:
    "Highlight passages on the page the user is reading, to show where something is. Pass each passage as an exact quote copied " +
    "word for word from one page section, one sentence or clause at a time (12 to 400 characters); do not paraphrase or join sections. " +
    "It replaces earlier highlights. The result lists the quotes highlighted and those not found; do not retry a not-found quote with the same text.",
  inputSchema: {
    type: "object",
    properties: {
      quotes: {
        type: "array",
        items: { type: "string" },
        description: "Exact quotes from the page sections, at most 10.",
      },
    },
    required: ["quotes"],
  },
};

/** Not read-only: it paints the page. It deletes nothing and a second call has the same effect. */
export const HIGHLIGHT_ANNOTATIONS = Object.freeze({ readOnlyHint: false, destructiveHint: false, idempotentHint: true, consequentialHint: false });

export function getHighlightTools() {
  return [{ ...DEFINITION, annotations: { ...HIGHLIGHT_ANNOTATIONS } }];
}

export function isHighlightTool(name) {
  return name === HIGHLIGHT_TOOL_NAME;
}

let calls = 0;
export function resetHighlightToolBudget() {
  calls = 0;
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const WRAPPING_QUOTES = /^["'\u2018\u2019\u201c\u201d\u00ab\u00bb]+|["'\u2018\u2019\u201c\u201d\u00ab\u00bb]+$/g;

/**
 * The search strings for one quote from the model. Removes what a model adds that is never page text: citation markers
 * (`[p3]`, `[selection]`), Markdown bold and code marks, and wrapping quote marks. A quote with an ellipsis (`…` or `...`),
 * where the model left words out, becomes its parts. Every result is still copied from the quote, so matching stays exact.
 */
export function quoteParts(raw) {
  const text = String(raw ?? "")
    .replace(/\s*\[(?:p\d+|selection)\]/gi, "")
    .replace(/\*\*|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.split(/\s*(?:\u2026|\.{3,})\s*/).map((part) => part.trim().replace(WRAPPING_QUOTES, "").trim()).filter(Boolean);
}

/**
 * Checks the model's arguments, then asks `run({ quotes })` to paint them.
 * `run` is supplied by the side panel (it uses chrome.scripting), so this file stays free of chrome.*.
 */
export async function executeHighlightTool({ args, run }) {
  if (++calls > HIGHLIGHT_BUDGET.maxCalls) throw new Error(`Highlight: at most ${HIGHLIGHT_BUDGET.maxCalls} calls per message.`);
  const given = Array.isArray(args?.quotes) ? args.quotes : null;
  if (!given || !given.length) throw new Error("Highlight: give quotes, a list of exact passages from the page.");
  const quotes = [];
  const skipped = [];
  for (const raw of given.slice(0, HIGHLIGHT_LIMITS.maxQuotes)) {
    const parts = typeof raw === "string" ? quoteParts(raw) : [];
    const usable = parts.filter((q) => q.length >= HIGHLIGHT_LIMITS.minQuoteChars && q.length <= HIGHLIGHT_LIMITS.maxQuoteChars);
    if (!usable.length) skipped.push(clip(typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "", 60));
    for (const q of usable) if (!quotes.includes(q) && quotes.length < HIGHLIGHT_LIMITS.maxQuotes) quotes.push(q);
  }
  const out = { highlighted: [], notFound: [], skipped };
  if (given.length > HIGHLIGHT_LIMITS.maxQuotes) out.ignored = given.length - HIGHLIGHT_LIMITS.maxQuotes;
  if (!quotes.length) {
    out.note = `No quote was usable. Each quote must be ${HIGHLIGHT_LIMITS.minQuoteChars} to ${HIGHLIGHT_LIMITS.maxQuoteChars} characters.`;
    return out;
  }
  const result = await run({ quotes });
  if (!result || result.ok !== true) throw new Error(result?.error || "Highlight: the page could not be highlighted.");
  out.highlighted = result.matched.map((m) => ({ quote: clip(m.quote, 80), matches: m.count }));
  out.notFound = result.notFound.map((q) => clip(q, 80));
  if (Array.isArray(result.hidden) && result.hidden.length) {
    out.hidden = result.hidden.map((q) => clip(q, 80));
    out.note = "The hidden quotes are on the page but not visible now, for example in a closed tab, menu, or collapsed section. Tell the user where they are instead of saying they are highlighted.";
  }
  return out;
}

/**
 * Runs inside the page (via scripting.executeScript), so it must use nothing outside itself: no imports, no module constants.
 * `cmd` is `{ action: "highlight" | "clear", quotes?, scroll?, limits, name, css }`. Returns
 * `{ ok: true, matched: [{ quote, count }], notFound: [quote], hidden: [quote], ranges }`, or `{ ok: false, error }`. `matched` counts
 * the visible matches; a quote whose every match is hidden by CSS (a closed tab or section) is in `hidden`. Hidden matches are
 * painted too, so they show if the user opens that part, but the page scrolls only to a visible one.
 * `env` replaces the page's document and highlight classes (used by tests).
 */
export function highlightInPage(cmd, env) {
  const doc = (env && env.document) || document;
  const registry = (env && env.CSS) || (typeof CSS !== "undefined" ? CSS : null);
  const HighlightClass = (env && env.Highlight) || (typeof Highlight !== "undefined" ? Highlight : null);
  const SheetClass = (env && env.CSSStyleSheet) || (typeof CSSStyleSheet !== "undefined" ? CSSStyleSheet : null);
  const state = (env && env.state) || (globalThis.__aiNeevKitFind ??= {});
  const name = String(cmd?.name || "ai-neev-kit-find");

  const clear = () => {
    registry?.highlights?.delete(name);
    if (state.sheet && Array.isArray(doc.adoptedStyleSheets)) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== state.sheet);
    state.sheet = null;
  };
  if (!cmd || cmd.action === "clear") {
    clear();
    return { ok: true, matched: [], notFound: [], hidden: [], ranges: 0 };
  }
  if (!registry?.highlights || !HighlightClass || typeof doc.createRange !== "function") {
    return { ok: false, error: "Highlight: this browser cannot highlight text on the page." };
  }

  const limits = cmd.limits || {};
  const maxPerQuote = limits.maxMatchesPerQuote || 5;
  const maxRanges = limits.maxRanges || 50;
  const maxScan = limits.maxScan || 2000000;

  // One character at a time, so every folded character still maps back to one real character.
  const fold = (ch) => {
    if (ch === "\u00ad" || ch === "\u200b") return "";
    if (/\s/.test(ch) || ch === "\u00a0") return " ";
    if (ch === "\u2018" || ch === "\u2019" || ch === "\u02bc") return "'";
    if (ch === "\u201c" || ch === "\u201d") return '"';
    if (ch === "\u2013" || ch === "\u2014") return "-";
    const lower = ch.toLowerCase();
    return lower.length === 1 ? lower : ch;
  };

  const SKIP = { script: 1, style: 1, noscript: 1, template: 1, svg: 1, textarea: 1, select: 1 };
  const BLOCK = {
    p: 1, div: 1, section: 1, article: 1, main: 1, header: 1, footer: 1, nav: 1, aside: 1, li: 1, ul: 1, ol: 1, tr: 1, td: 1, th: 1,
    table: 1, blockquote: 1, pre: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, br: 1, figure: 1, figcaption: 1, dl: 1, dt: 1, dd: 1,
    form: 1, fieldset: 1, hr: 1, details: 1, summary: 1, body: 1,
  };
  const blockOf = (node) => {
    let n = node.parentNode;
    while (n && !(n.nodeType === 1 && BLOCK[String(n.tagName).toLowerCase()])) n = n.parentNode;
    return n;
  };

  // The page's text, folded, with the real text node and offset of every character.
  let norm = "";
  const nodes = [];
  const offs = [];
  let lastBlock = null;
  let scanned = 0;
  const push = (ch, node, off) => {
    norm += ch;
    nodes.push(node);
    offs.push(off);
  };
  const stack = [doc.body]; // a page with no body gives nothing to highlight
  while (stack.length && scanned <= maxScan) {
    const node = stack.pop();
    if (!node) continue;
    if (node.nodeType === 3) {
      const v = String(node.nodeValue == null ? node.data || "" : node.nodeValue);
      const block = blockOf(node);
      if (block !== lastBlock && norm.length && norm[norm.length - 1] !== " ") push(" ", null, 0);
      lastBlock = block;
      for (let i = 0; i < v.length; i++) {
        const f = fold(v[i]);
        if (!f) continue;
        if (f === " " && (!norm.length || norm[norm.length - 1] === " ")) continue;
        push(f, node, i);
      }
      scanned += v.length;
      continue;
    }
    if (node.nodeType !== 1) continue;
    if (SKIP[String(node.tagName).toLowerCase()]) continue;
    if (typeof node.hasAttribute === "function" && node.hasAttribute("hidden")) continue;
    // a line break separates words, as the page snapshot's new line does
    if (String(node.tagName).toLowerCase() === "br" && norm.length && norm[norm.length - 1] !== " ") push(" ", null, 0);
    const kids = node.childNodes || [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }

  const foldQuote = (q) => {
    let out = "";
    const text = String(q);
    for (let i = 0; i < text.length; i++) { // code units, like the page loop above, so the two always line up
      const f = fold(text[i]);
      if (!f) continue;
      if (f === " " && (!out.length || out[out.length - 1] === " ")) continue;
      out += f;
    }
    return out.trim();
  };

  // Shown on screen: not inside display:none, content-visibility:hidden, or visibility:hidden. Without the API, assume shown.
  const isShown = (node) => {
    const el = node && node.parentElement;
    if (!el || typeof el.checkVisibility !== "function") return true;
    try {
      return el.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true });
    } catch {
      return true;
    }
  };
  // The page's main content, the part the page snapshot reads; the scroll prefers a match there over a menu or a sidebar.
  const main = typeof doc.querySelector === "function" ? doc.querySelector("article") || doc.querySelector("main") || doc.querySelector("[role=main]") : null;
  const inMain = (node) => !main || typeof main.contains !== "function" || main.contains(node);

  const minChars = limits.minQuoteChars || 12;
  const ranges = [];
  const shown = [];
  const matched = [];
  const notFound = [];
  const hidden = [];
  const find = (needle) => {
    const found = [];
    let from = 0;
    while (needle && found.length < maxPerQuote && ranges.length + found.length < maxRanges) {
      const at = norm.indexOf(needle, from);
      if (at < 0) break;
      const last = at + needle.length - 1;
      // the match always starts and ends on a real character, because the quote is trimmed and a block gap is a space
      if (nodes[at] && nodes[last]) found.push([at, last]);
      from = at + needle.length;
    }
    return found;
  };
  for (const quote of Array.isArray(cmd.quotes) ? cmd.quotes : []) {
    const needle = foldQuote(quote);
    let found = find(needle);
    // a model often adds or changes the final punctuation: try once more without it
    const bare = needle.replace(/[.,;:!?]+$/, "").trim();
    if (!found.length && bare !== needle && bare.length >= minChars) found = find(bare);
    let visible = 0;
    for (const [at, last] of found) {
      const range = doc.createRange();
      range.setStart(nodes[at], offs[at]);
      range.setEnd(nodes[last], offs[last] + 1);
      ranges.push(range);
      const isVisible = isShown(nodes[at]);
      shown.push(isVisible);
      if (isVisible) visible += 1;
    }
    if (visible) matched.push({ quote: String(quote), count: visible });
    else if (found.length) hidden.push(String(quote));
    else notFound.push(String(quote));
  }

  clear();
  if (ranges.length) {
    registry.highlights.set(name, new HighlightClass(...ranges));
    if (SheetClass && Array.isArray(doc.adoptedStyleSheets)) {
      try {
        const sheet = new SheetClass();
        sheet.replaceSync(String(cmd.css || `::highlight(${name}){background-color:#ffe14d;color:#111}`));
        doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
        state.sheet = sheet;
      } catch {
        // the highlight is still registered; only its color is the browser's default
      }
    }
    if (cmd.scroll !== false) {
      // the first visible match in the main content, else the first visible one; never a hidden one
      let pick = ranges.findIndex((range, i) => shown[i] && inMain(range.startContainer));
      if (pick < 0) pick = shown.indexOf(true);
      const target = pick >= 0 ? ranges[pick].startContainer?.parentElement : null;
      if (target && typeof target.scrollIntoView === "function") target.scrollIntoView({ block: "center", behavior: "instant" });
    }
  }
  return { ok: true, matched, notFound, hidden, ranges: ranges.length };
}
