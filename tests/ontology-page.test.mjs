import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { topicsButtonState, ANALYZE_LABEL, CANCEL_LABEL } from "../reader/ontology/button-state.js";
import { READER_DEFAULTS } from "../reader/store.js";
import { RELATION_TYPES } from "../shared/ontology/common.js";
import { stripPolicyLink } from "./policy-link.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// line endings are normalized, so a Windows checkout with CRLF reads the same as a Linux one
const read = (p) => readFileSync(resolve(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/* ---------- the setting ---------- */

test("Topics is off by default, has a toggle in the reader's settings, and is documented", () => {
  assert.equal(READER_DEFAULTS.ontologyEnabled, false);
  assert.match(read("reader/options.js"), /\{ key: "ontologyEnabled", label: "Show Topics \(analyze the page into a glossary and graph\)", default: false \}/);
  assert.match(read("docs/settings.mdx"), /`ontologyEnabled` is `false`/);
  assert.match(read("docs/reader/settings.mdx"), /`ontologyEnabled`/);
});

test("the settings notice says the page text goes to the provider for Topics and that saved graphs are unencrypted", () => {
  const notice = /legalNotice:\s*"([^"]+)"/.exec(read("reader/options.js"))[1];
  assert.match(notice, /When Topics is on, the page text is also sent to the model provider you select to build the topic graph/);
  assert.match(notice, /graphs you save are kept on this device, unencrypted, until you delete them/);
  assert.ok(notice.includes("Page text, your questions, and tool results are sent to the model provider you select."), "the tested disclosure sentence is still there");
});

/* ---------- the button ---------- */

const READY = { enabled: true, running: false, hasTab: true, paused: false, providerReady: true, hasText: true };

test("the button is hidden when the setting is off, whatever else is true", () => {
  assert.equal(topicsButtonState({ ...READY, enabled: false }).hidden, true);
  assert.equal(topicsButtonState({ ...READY, enabled: false, running: true }).hidden, true);
});

test("the button is usable when everything is ready", () => {
  assert.deepEqual(topicsButtonState(READY), { hidden: false, disabled: false, label: ANALYZE_LABEL, icon: "🗺" });
});

test("the button is off, with the reason in its label, when the tab is paused, there is no page text, or no model is set up", () => {
  const cases = [
    [{ paused: true }, /paused/],
    [{ hasText: false }, /No page text was read/],
    [{ providerReady: false }, /Set up a language model/],
    [{ hasTab: false }, /No active tab/],
  ];
  for (const [change, reason] of cases) {
    const state = topicsButtonState({ ...READY, ...change });
    assert.equal(state.hidden, false);
    assert.equal(state.disabled, true, JSON.stringify(change));
    assert.match(state.label, reason);
  }
});

test("while an analysis runs, the button becomes a cancel button and stays usable", () => {
  for (const change of [{}, { paused: true }, { hasText: false }, { providerReady: false }]) {
    assert.deepEqual(topicsButtonState({ ...READY, ...change, running: true }), { hidden: false, disabled: false, label: CANCEL_LABEL, icon: "✕" });
  }
});

/* ---------- the side panel ---------- */

const panel = read("reader/sidebar.js");

test("the panel starts an analysis only from a click, and reads the page itself", () => {
  assert.equal([...panel.matchAll(/analyzeTopics\(/g)].length, 2, "the definition and the one click handler");
  assert.match(panel, /topicsButton\.addEventListener\("click", \(\) => analyzeTopics\(\)\)/);
  assert.match(panel, /const \{ record, notes \} = await analyzePage\(\{ snapshot: \{ title: page\.title, url: page\.url, headings: page\.headings, text: page\.text \}, settings, signal: controller\.signal \}\)/);
  assert.match(panel, /const page = \(await refreshSnapshot\(\)\) \?\? snapshot;/);
  assert.match(panel, /if \(isPaused\(\)\) return;/);
});

test("the draft is saved and the Topics page opened only after a result that was not cancelled, paused, or left behind", () => {
  const body = panel.slice(panel.indexOf("async function analyzeTopics()"), panel.indexOf("topicsButton.addEventListener"));
  assert.match(body, /if \(controller\.signal\.aborted \|\| forTab !== tabToken \|\| isPaused\(\)\) return;\s*await drafts\.save\(record\);\s*for \(const note of notes\) chat\.appendError\(note\);[^\n]*\n\s*await ontologyTabs\.open\(\)/);
  assert.match(body, /if \(!err\?\.cancelled && !controller\.signal\.aborted\) chat\.appendError\(err\?\.message \|\| err\)/);
  assert.match(body, /finally \{\s*analysis = null;\s*showContext\(\);/);
});

test("a pause, a tab switch, the setting going off, and another window's pause all cancel the analysis", () => {
  assert.match(panel, /gate\.cancel\(\);\s*cancelAnalysis\(\);\s*approval\.cancelAll\(\);/, "pausing this tab");
  assert.match(panel, /gate\.cancel\(\); \/\/ stop the running turn before anything else changes\s*cancelAnalysis\(\);/, "switching tab");
  assert.match(panel, /if \(next\.ontologyEnabled !== true\) cancelAnalysis\(\);/, "the setting turned off");
  assert.match(panel, /if \(isPaused\(\)\) \{\s*cancelAnalysis\(\);/, "paused in another window");
});

test("opening the Topics tab does not count as a page change, so the chat stays", () => {
  assert.match(panel, /createOptionsTabs\(\{ ext: chrome, page: "ontology\.html" \}\)/);
  assert.match(panel, /isOptionsTab: async \(id\) => \(await optionsTabs\.isOptionsTab\(id\)\) \|\| \(await ontologyTabs\.isOptionsTab\(id\)\)/);
  assert.match(panel, /filterActivations\(\{ optionsTabs: ignoredTabs, setTab \}\)/);
  assert.match(panel, /ontologyTabs\.forget\(id\)/);
});

test("the panel shows progress in the status line and the button state follows the panel", () => {
  assert.match(panel, /if \(analysis\) statusLine\.textContent = "Analyzing topics…";/);
  assert.match(panel, /function showContext\(\) \{\s*showTopicsButton\(\);/);
  assert.match(panel, /topicsButtonState\(\{/);
  assert.match(read("reader/sidebar.html"), /<button id="analyze-topics" type="button" class="icon-button" aria-label="Analyze topics" title="Analyze topics" hidden>/);
});

test("the panel leaves the chat and the page alone: no value from the analysis is written to the page", () => {
  const body = panel.slice(panel.indexOf("/* ---------- topics ---------- */"), panel.indexOf('const pausedNotice = $("paused-notice")'));
  assert.doesNotMatch(body, /executeScript|innerHTML|insertAdjacentHTML/);
  assert.doesNotMatch(body, /appendAssistant|history\.push/);
});

/* ---------- the page ---------- */

const page = read("reader/ontology.html");
const script = read("reader/ontology.js");
const css = read("reader/ontology.css");

test("every id the page script looks up is in the page", () => {
  const ids = [...script.matchAll(/\$\("([a-z-]+)"\)/g)].map((m) => m[1]);
  assert.ok(ids.length >= 12);
  for (const id of new Set(ids)) assert.match(page, new RegExp(`id="${id}"`), `ontology.html has no #${id}`);
});

test("the page loads the theme, its own stylesheet, and its own script from dist", () => {
  assert.match(page, /<link rel="stylesheet" href="dist\/theme\.css" \/>/);
  assert.match(page, /<link rel="stylesheet" href="ontology\.css" \/>/);
  assert.match(page, /<script src="dist\/ontology\.js"><\/script>/);
  assert.doesNotMatch(page, /<script>|style=|onclick=|<style/, "no inline script or style (the extension's content policy)");
  assert.doesNotMatch(stripPolicyLink(page), /https?:\/\//, "no remote resource (the Privacy & Terms link is navigation)");
});

test("the page and its code never build HTML", () => {
  for (const f of ["reader/ontology.js", "reader/ontology/graph.js", "reader/ontology/view.js", "reader/ontology/interact.js", "reader/ontology/store.js", "reader/ontology/draft.js", "reader/ontology/layout-static.js", "reader/ontology/button-state.js"]) {
    assert.doesNotMatch(stripComments(read(f)), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|\.style\b|\.cssText/, f);
  }
});

test("the stylesheet has no color value: every color is a theme variable", () => {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}\b/, "a hex color");
  assert.doesNotMatch(code, /\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\(/, "a color function");
  assert.doesNotMatch(code, /:\s*(?:white|black|red|green|blue|yellow|orange|purple|gray|grey|silver|navy|teal|pink)\b/i, "a named color");
  const variables = new Set([...code.matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]));
  const theme = read("shared/ui/theme.css");
  for (const v of variables) assert.ok(theme.includes(`--${v}:`), `--${v} is not a theme variable`);
  for (const v of ["surface", "text", "muted", "border", "accent", "ok", "warn", "danger"]) assert.ok(variables.has(v), `the page does not use --${v}`);
});

test("every class the graph and the views create has a rule in the stylesheet", () => {
  const code = css;
  const classes = [
    "graph", "bg", "node", "node-top", "node-selected", "node-circle", "node-label", "edge-line", "edge-label", "arrow",
    "chip", "chip-selected", "glossary-button", "glossary-selected", "badge", "saved-open", "saved-current", "saved-delete" /* shared danger button */,
    "relation-evidence", "details-title", "graph-notes", "legend-item",
  ].filter((c) => c !== "saved-delete");
  for (const c of classes) assert.match(code, new RegExp(`\\.${c}\\b`), `.${c} has no rule`);
  for (const type of RELATION_TYPES) {
    assert.match(code, new RegExp(`\\.edge-${type}\\b`), `.edge-${type}`);
    if (type !== "contrasts-with") assert.match(code, new RegExp(`\\.arrow-${type}\\b`), `.arrow-${type}`); // no direction, no arrowhead
    assert.match(code, new RegExp(`\\.legend-${type}\\b`), `.legend-${type}`);
    assert.ok(page.includes(`legend-${type}`), `the legend shows ${type}`);
  }
});

test("relation types differ by line style as well as color", () => {
  const dashes = RELATION_TYPES.map((t) => new RegExp(`\\.edge-${t} \\.edge-line \\{([^}]*)\\}`).exec(css)?.[1] ?? "").map((b) => /stroke-dasharray:\s*([^;]+)/.exec(b)?.[1] ?? "solid");
  assert.equal(new Set(dashes).size >= 4, true, `line styles: ${dashes.join(" | ")}`);
});

test("a focused node shows a ring on its circle for keyboard focus, and no browser box after a click", () => {
  assert.match(css, /\.node:focus,\s*\.node:focus-visible \{\s*outline: none;/);
  assert.match(css, /\.node:focus-visible \.node-circle \{[^}]*stroke: var\(--text\)/);
  assert.match(css, /\.graph:focus:not\(:focus-visible\) \{\s*outline: none;/);
  assert.match(css, /\.graph:focus-visible \{\s*outline: 2px solid var\(--accent\)/);
});

test("on a wide window the graph stays in view while the side column is scrolled, and on a narrow one it does not", () => {
  assert.match(css, /@media \(min-width: 901px\) \{\s*\.topics-graph \{\s*position: sticky;\s*top: 16px;/);
  assert.doesNotMatch(css.replace(/@media \(min-width: 901px\) \{[\s\S]*?\n\}\n/, ""), /position: sticky/);
});

test("motion respects prefers-reduced-motion", () => {
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.node-circle \{\s*transition/);
  assert.doesNotMatch(css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/g, ""), /transition|animation:/, "motion only inside a no-preference block");
});

test("the page follows a theme change and uses the saved theme", () => {
  assert.match(script, /applyTheme\(document, settings\.theme\);\s*settingsStore\.onChanged/);
  assert.match(script, /settingsStore\.onChanged\(\(next\) => \{\s*settings = next;\s*applyTheme\(document, settings\.theme\)/);
});

test("saving keeps the zoom and selection, Save is not offered for a saved graph, and Delete all asks first", () => {
  assert.match(script, /function markSaved\(saved\)[\s\S]*?\$\("save"\)\.disabled = saved \|\| !graphs;/);
  assert.match(script, /await graphs\.put\(state\.record\);[\s\S]*?markSaved\(true\)/);
  assert.match(script, /window\.confirm\("Delete all saved topic graphs and the unsaved analysis\? This cannot be undone\."\)/);
  assert.match(script, /drafts\.onChanged\(async \(record\) => \{/);
});

test("every import in the page's code resolves to a file that exports the names it asks for", async () => {
  const files = ["reader/ontology.js", "reader/ontology/graph.js", "reader/ontology/view.js", "reader/ontology/interact.js", "reader/ontology/store.js", "reader/ontology/draft.js", "reader/ontology/layout-static.js", "reader/ontology/button-state.js", "reader/ontology/annotate.js", "reader/page-switch.js", "reader/sidebar.js"];
  let checked = 0;
  for (const file of files) {
    const text = stripComments(read(file));
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)) {
      const target = resolve(dirname(resolve(ROOT, file)), m[2]).replaceAll("\\", "/"); // forward slashes on every platform
      assert.ok(existsSync(target), `${file} imports ${m[2]}, which does not exist`);
      if (/reader\/ontology\.js$|reader\/sidebar\.js$/.test(target)) continue; // those start the page when imported
      if (!/\/(shared\/ui\/(theme|options-tab|dom|chat|approval|pause|turn|page-banner|access-banner|version)|shared\/(llm|web|decision|dictionary|math|ontology|data|page)\/)/.test(target) && !target.includes("/reader/")) continue;
      // modules that touch the browser when imported are checked by name only
      const source = readFileSync(target, "utf8").replace(/\r\n/g, "\n");
      for (const raw of m[1].split(",")) {
        const name = raw.trim().split(/\s+as\s+/)[0];
        if (!name) continue;
        assert.match(source, new RegExp(`export\\s+(?:async\\s+)?(?:function\\*?|const|let|class)\\s+${name}\\b|export\\s*\\{[^}]*\\b${name}\\b`), `${target} does not export ${name} (asked for by ${file})`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 40, `checked ${checked} imported names`);
});

/* ---------- the build ---------- */

test("the build bundles the Topics page script and checks the page's own references", () => {
  // build.mjs needs esbuild, so its source is read here instead of imported; tests/scripts.test.mjs runs the real htmlRefs
  const build = read("scripts/build.mjs");
  assert.match(build, /reader: \["background", "sidebar", "options", "ontology"\]/);
  assert.match(build, /export const EXTRA_PAGES = \{ reader: \["ontology\.html"\] \};/);
  assert.match(build, /\.\.\.\(EXTRA_PAGES\[basename\(appDir\)\] \?\? \[\]\)/);
  assert.match(build, /agent: \["background", "content", "injected", "sidebar", "options"\]/, "the agent's entries are unchanged");
  const refs = [...stripPolicyLink(page).matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(refs.sort(), ["dist/ontology.js", "dist/theme.css", "ontology.css"]);
  assert.ok(existsSync(resolve(ROOT, "reader/ontology.css")));
  assert.ok(existsSync(resolve(ROOT, "reader/ontology.js")), "the entry the build bundles to dist/ontology.js");
});

test("the manifest needs no new permission and does not list the page", () => {
  const manifest = JSON.parse(read("reader/manifest.json"));
  assert.deepEqual(manifest.permissions, ["sidePanel", "scripting", "storage", "activeTab"]);
  assert.ok(!JSON.stringify(manifest).includes("ontology"));
  assert.equal("web_accessible_resources" in manifest, false);
  assert.ok(existsSync(resolve(ROOT, "reader/ontology.html")) && existsSync(resolve(ROOT, "reader/ontology.css")));
});

test("the agent is untouched by Topics", () => {
  for (const f of ["agent/sidebar.js", "agent/options.js", "agent/store.js", "agent/manifest.json", "agent/sidebar.html"]) assert.doesNotMatch(read(f), /ontology/i, f);
  assert.ok(pathToFileURL(ROOT).href.length > 0);
});
