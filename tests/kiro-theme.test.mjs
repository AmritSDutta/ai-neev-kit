// Spec kiro-theme: Mono became Kiro, a dark violet palette around Kiro's brand purple #7c3aed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { THEMES } from "../shared/data/settings.js";

const css = readFileSync(new URL("../shared/ui/theme.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const block = css.slice(css.indexOf('[data-theme="kiro"] {'), css.indexOf("}", css.indexOf('[data-theme="kiro"] {')));
const token = (name) => block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6});`))?.[1];

function luminance(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("Kiro replaces Mono in the theme list", () => {
  assert.ok(THEMES.some((t) => t.id === "kiro" && t.label === "Kiro"));
  assert.ok(!THEMES.some((t) => t.id === "mono" || t.label === "Mono"));
  assert.doesNotMatch(css, /data-theme="mono"/);
});

test("the Kiro accent is Kiro's brand purple, with white text on it, and the theme is dark", () => {
  assert.equal(token("accent").toLowerCase(), "#7c3aed");
  assert.equal(token("accent-text").toLowerCase(), "#ffffff");
  assert.ok(contrast(token("accent-text"), token("accent")) >= 4.5, "text on an accent button");
  assert.match(css, /\[data-theme="kiro"\] \{\s*\/\* Native controls|\[data-theme="forest"\],\n\[data-theme="kiro"\] \{\s*\/\*[\s\S]*?color-scheme: dark;/);
});

test("text and labels are readable on the Kiro background and surfaces (at least 4.5:1)", () => {
  for (const fg of ["text", "muted", "danger", "ok", "warn"]) {
    for (const bg of ["bg", "surface", "surface-2"]) {
      const ratio = contrast(token(fg), token(bg));
      assert.ok(ratio >= 4.5, `${fg} on ${bg} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("a stored mono reads as the default theme: no migration", async () => {
  const { applyTheme, DEFAULT_THEME } = await import("../shared/ui/theme.js");
  const attrs = {};
  const el = { setAttribute: (k, v) => { attrs[k] = v; } };
  const doc = { documentElement: el, body: el };
  assert.equal(applyTheme(doc, "mono"), DEFAULT_THEME);
  assert.equal(applyTheme(doc, "kiro"), "kiro");
});

test("every theme defines --link; in Kiro it is a lighter purple that reads as text, elsewhere it equals the accent", () => {
  const blocks = [...css.matchAll(/\[data-theme="([a-z]+)"\] \{([^}]*)\}/g)].filter((m) => /--accent:/.test(m[2]));
  assert.ok(blocks.length >= THEMES.length - 1);
  for (const [, id, body] of blocks) {
    const link = body.match(/--link:\s*(#[0-9a-fA-F]{6});/)?.[1];
    const accent = body.match(/--accent:\s*(#[0-9a-fA-F]{6});/)?.[1];
    assert.ok(link, `${id} defines --link`);
    if (id === "kiro") {
      assert.equal(link.toLowerCase(), "#a78bfa");
      for (const bg of ["bg", "surface", "surface-2"]) assert.ok(contrast(link, token(bg)) >= 4.5, `kiro link on ${bg}`);
    } else {
      assert.equal(link.toLowerCase(), accent.toLowerCase(), `${id} looks the same as before`);
    }
  }
});

test("accent-colored text uses --link; fills, borders, and graph arrows keep --accent", () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  assert.match(read("shared/ui/chat.css"), /\.msg-text\.md a \{ color: var\(--link\); \}/);
  assert.match(read("shared/ui/chat.css"), /\.msg-star\.is-saved \{\s*color: var\(--link\);/);
  assert.match(read("shared/ui/theme.css"), /\.link-button \{[^}]*color: var\(--link\);/);
  assert.match(read("reader/ontology.css"), /\.study-link-title \{\s*color: var\(--link\);/);
  const tc = read("agent/tool-check/tool-check.css");
  assert.match(tc, /\.tool-check a \{\s*color: var\(--link\);/);
  assert.match(tc, /\.tool-check-link \{[^}]*color: var\(--link\);/);
  for (const f of ["shared/ui/chat.css", "shared/ui/theme.css", "reader/ontology.css", "agent/tool-check/tool-check.css"]) {
    assert.doesNotMatch(read(f).replace(/border-color: var\(--accent\)/g, "").replace(/\.arrow-is-a \{ color: var\(--accent\); \}/, ""), /(^|[^-])color: var\(--accent\)/m, f);
  }
});
