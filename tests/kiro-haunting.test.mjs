// Spec kiro-theme-haunting: Kiro is the default theme, and a spooky layer that marks what the app does, in the Kiro theme only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SHARED_DEFAULTS } from "../shared/data/settings.js";
import { DEFAULT_THEME } from "../shared/ui/theme.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const MARK = "The haunting: Kiro theme only";
const themeCss = read("shared/ui/theme.css");
const topicsCss = read("reader/ontology.css");
const section = (css) => css.slice(css.lastIndexOf("/*", css.indexOf(MARK)));

/** The rules of a stylesheet part as [selector, body], with comments, keyframes, and @media headers removed. */
function rules(css) {
  const code = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@keyframes [\w-]+ \{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "")
    .replace(/@media [^{]+\{/g, "");
  return [...code.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]).filter(([s]) => s);
}

test("Kiro is the default theme: in the settings, in applyTheme's fallback, and in every page before the saved theme loads", () => {
  assert.equal(SHARED_DEFAULTS.theme, "kiro");
  assert.equal(DEFAULT_THEME, "kiro");
  for (const page of ["reader/sidebar.html", "reader/options.html", "reader/ontology.html", "agent/sidebar.html", "agent/options.html"]) {
    const html = read(page);
    assert.match(html, /<html lang="en" data-theme="kiro">/, page);
    assert.match(html, /<body data-theme="kiro">/, page);
  }
  assert.match(themeCss, /:root,\n\[data-theme="kiro"\] \{\n {2}--bg: #0d0a14;/, "the :root fallback is the Kiro palette");
});

test("every haunting rule is scoped to the Kiro theme, except the plain Skeleton Crew line", () => {
  for (const [name, css] of [["theme.css", themeCss], ["ontology.css", topicsCss]]) {
    assert.ok(css.includes(MARK), `${name} has the haunting section`);
    for (const [selector] of rules(section(css))) {
      if (selector === ".skeleton-line") continue;
      for (const part of selector.split(",")) assert.match(part.trim(), /^\[data-theme="kiro"\] /, `${name}: ${part.trim()}`);
    }
  }
});

test("the other themes get no glyph: generated content with an emoji appears only in Kiro rules", () => {
  for (const css of [themeCss, topicsCss, read("shared/ui/chat.css"), read("shared/ui/approval.css"), read("reader/app.css"), read("agent/app.css")]) {
    for (const [selector, body] of rules(css)) {
      if (/content:\s*"\\1F|content:\s*"\\00a0\\1F/.test(body)) assert.match(selector, /^\[data-theme="kiro"\] /, selector);
    }
  }
});

test("headings: a pumpkin before page titles, a candle before sections, an owl before topics, none inside a model reply", () => {
  const code = section(themeCss);
  assert.match(code, /\[data-theme="kiro"\] h1:not\(\.msg-text \*\)::before \{\s*content: "\\1F383\\00a0" \/ "";/);
  assert.match(code, /\[data-theme="kiro"\] h2:not\(\.msg-text \*\)::before \{\s*content: "\\1F56F\\FE0F\\00a0" \/ "";/);
  assert.match(code, /\[data-theme="kiro"\] h3:not\(\.msg-text \*\)::before \{\s*content: "\\1F989\\00a0" \/ "";/);
  assert.doesNotMatch(code, /\bh4\b/, "the small subheadings get nothing");
});

test("every glyph has empty alternative text, so screen readers skip it", () => {
  for (const css of [section(themeCss), section(topicsCss)]) {
    for (const m of css.matchAll(/content: ("[^"]*")( \/ "")?;/g)) {
      if (m[1] === '""') continue;
      assert.equal(m[2], ' / ""', `${m[0]} needs / ""`);
    }
  }
});

test("the ghost means one thing: general knowledge, not from the page", () => {
  const ghosts = rules(section(topicsCss)).filter(([, body]) => body.includes("\\1F47B")).map(([s]) => s);
  assert.deepEqual(ghosts, ['[data-theme="kiro"] .annotation-source::before,\n[data-theme="kiro"] .relation-general::before', '[data-theme="kiro"] .legend-near::after']);
  assert.doesNotMatch(section(themeCss), /1F47B/, "no ghost on headings or elsewhere");
  assert.match(read("reader/ontology/view.js"), /"annotation-source muted", "General knowledge, not from this page\."/);
  assert.match(read("reader/ontology/view.js"), /"relation-general muted", "General knowledge, not stated on this page\."/);
});

test("the Topics page: ghost threads for general relations, glowing top topics, and the web behind the graph", () => {
  const code = section(topicsCss);
  assert.match(code, /\[data-theme="kiro"\] \.edge-origin-general \.edge-line \{\s*filter: drop-shadow\(0 0 3px var\(--ghost\)\);/);
  assert.match(code, /\[data-theme="kiro"\] \.node-top \.node-circle \{\s*filter: drop-shadow/);
  assert.match(code, /\[data-theme="kiro"\] \.graph \{\s*background-image:\s*repeating-radial-gradient[\s\S]*?repeating-conic-gradient/);
  assert.match(code, /\[data-theme="kiro"\] \.annotation-list \{[^}]*var\(--mist\)/);
});

test("the approval bar is a summoning circle, tool results have a spectral edge, and a paused tab is warded", () => {
  const code = section(themeCss);
  assert.match(code, /\[data-theme="kiro"\] \.approval-host:not\(\[hidden\]\) \{[^}]*outline: 1px dashed var\(--ward\)/);
  assert.match(code, /\[data-theme="kiro"\] \.card-result:not\(\.card-error\) \{[^}]*border-style: dashed/, "an error card keeps its red edge");
  assert.match(code, /\[data-theme="kiro"\] body:has\(#pause-tab\[aria-pressed="true"\]\)::after \{[^}]*pointer-events: none;/);
  assert.match(read("shared/ui/pause.js"), /button\.setAttribute\("aria-pressed", String\(paused\)\)/, "the ward follows the state the pause button already shows");
  for (const page of ["reader/sidebar.html", "agent/sidebar.html"]) assert.match(read(page), /id="pause-tab"/, page);
});

test("all haunting motion runs only without a reduced-motion preference", () => {
  for (const css of [section(themeCss), section(topicsCss)]) {
    const outside = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/g, "");
    assert.doesNotMatch(outside, /animation:|transition/);
  }
});

test("the haunting colors are glows defined by the Kiro palette only, and text colors are unchanged", () => {
  const kiro = themeCss.slice(themeCss.indexOf('[data-theme="kiro"] {'), themeCss.indexOf("}", themeCss.indexOf('[data-theme="kiro"] {')));
  for (const v of ["ghost", "wisp", "ward", "web", "mist"]) {
    assert.match(kiro, new RegExp(`--${v}: rgba\\(`), `--${v} in the Kiro palette`);
    assert.equal([...themeCss.matchAll(new RegExp(`--${v}:`, "g"))].length, 1, `--${v} is defined once`);
  }
  for (const [, body] of rules(section(themeCss)).concat(rules(section(topicsCss)))) {
    assert.doesNotMatch(body, /(?:^|;)\s*color:/, "no rule changes a text color");
  }
});

test("the Skeleton Crew line is on both settings pages as plain text, with a skull only in the Kiro theme", () => {
  for (const page of ["reader/options.html", "agent/options.html"]) {
    assert.match(read(page), /<footer class="skeleton-line muted">Built on the ai-neev-kit skeleton · two apps, one shared core<\/footer>/, page);
  }
  assert.match(section(themeCss), /\[data-theme="kiro"\] \.skeleton-line::before \{\s*content: "\\1F480\\00a0" \/ "";/);
});
