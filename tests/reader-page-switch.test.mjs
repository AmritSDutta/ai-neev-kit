// Spec reader-page-switch: a switch between Settings, Topics, and Notes, and a tidier Page context row in the side panel.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mountPageSwitch, PAGE_SWITCH_ITEMS, TOPICS_OFF_HINT } from "../reader/page-switch.js";
import { FakeDocument, byTag } from "./dom-fake.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

function mount(options) {
  const doc = new FakeDocument();
  const container = doc.createElement("nav");
  const chosen = [];
  const api = mountPageSwitch({ container, onSelect: (id) => chosen.push(id), ...options });
  const button = (id) => byTag(container, "button").find((b) => b.getAttribute("data-page") === id);
  return { container, chosen, api, button };
}

test("the switch has Settings, Topics, Notes, and Close in that order, each with an icon screen readers skip", () => {
  const { container, button } = mount({ current: "settings", topicsEnabled: true });
  assert.deepEqual(PAGE_SWITCH_ITEMS.map((i) => i.label), ["Settings", "Topics", "Notes", "Close"]);
  assert.deepEqual(byTag(container, "button").map((b) => b.getAttribute("data-page")), ["settings", "topics", "notes", "close"]);
  assert.equal(container.getAttribute("aria-label"), "Reader pages");
  for (const item of PAGE_SWITCH_ITEMS) {
    const b = button(item.id);
    assert.equal(b.type, "button");
    const [icon, label] = byTag(b, "span");
    assert.equal(icon.textContent, item.icon);
    assert.equal(icon.getAttribute("aria-hidden"), "true");
    assert.equal(label.textContent, item.label);
  }
});

test("the page shown now is marked as current, and every choice is passed on", () => {
  const { chosen, button } = mount({ current: "settings", topicsEnabled: true });
  assert.equal(button("settings").getAttribute("aria-current"), "page");
  assert.match(button("settings").className, /\bis-current\b/);
  assert.equal(button("topics").getAttribute("aria-current"), null);
  for (const id of ["settings", "topics", "notes"]) button(id).click();
  assert.deepEqual(chosen, ["settings", "topics", "notes"]);
});

test("with Topics off, Topics is greyed out with a tooltip that says how to turn it on, and does nothing", () => {
  const { chosen, button, api } = mount({ current: "settings", topicsEnabled: false });
  const topics = button("topics");
  assert.equal(topics.getAttribute("aria-disabled"), "true");
  assert.equal(topics.title, TOPICS_OFF_HINT);
  assert.equal(TOPICS_OFF_HINT, "Turn on Topics in Settings");
  assert.ok(!topics.disabled, "not disabled, so it can be focused and its tooltip read");
  topics.click();
  assert.deepEqual(chosen, []);
  api.setTopicsEnabled(true);
  assert.equal(topics.getAttribute("aria-disabled"), null);
  topics.click();
  assert.deepEqual(chosen, ["topics"]);
  api.setTopicsEnabled(false);
  assert.equal(topics.getAttribute("aria-disabled"), "true");
});

test("on the Topics page, Topics is the current page and never greyed out", () => {
  const { button } = mount({ current: "topics", topicsEnabled: false });
  assert.equal(button("topics").getAttribute("aria-current"), "page");
  assert.equal(button("topics").getAttribute("aria-disabled"), null);
});

test("the settings page shows the switch at the top, opens Topics in its own tab, scrolls to the notes, and follows the Topics setting", () => {
  const page = read("reader/options.html");
  assert.ok(page.indexOf('<nav id="page-switch" class="page-switch">') < page.indexOf('<div id="root">'), "the switch is above the settings");
  const script = read("reader/options.js");
  assert.match(script, /const topicsTabs = createOptionsTabs\(\{ ext: chrome, page: "ontology\.html" \}\);/);
  assert.match(script, /current: "settings"/);
  assert.match(script, /if \(id === "topics"\) topicsTabs\.open\(\)/);
  assert.match(script, /else if \(id === "notes"\) document\.getElementById\("notes"\)\?\.scrollIntoView/);
  assert.match(script, /store\.onChanged\(\(s\) => pageSwitch\.setTopicsEnabled\(s\.ontologyEnabled === true\)\)/);
  assert.match(script, /store\.loadSettings\(\)\.then\(\(s\) => pageSwitch\.setTopicsEnabled\(s\.ontologyEnabled === true\)/);
});

test("the Topics page shows the switch centred at the top and opens Settings and Notes in the settings tab, so the graph stays", () => {
  const page = read("reader/ontology.html");
  assert.match(page, /<body data-theme="kiro">\s*<div class="page-switch-row"><nav id="page-switch" class="page-switch"><\/nav><\/div>\s*<div class="topics-app">\s*<header class="topics-bar">/, "first in the body, outside the padded Topics container, so it sits where it does on the settings page");
  for (const settingsPage of ["reader/options.html", "agent/options.html"]) {
    assert.match(read(settingsPage), /<body data-theme="kiro">\s*<div class="page-switch-row"><nav id="page-switch" class="page-switch"><\/nav><\/div>/, `${settingsPage}: the same place`);
  }
  const script = read("reader/ontology.js");
  assert.match(script, /const optionsTabs = createOptionsTabs\(\{ ext: chrome \}\);/);
  assert.match(script, /current: "topics"/);
  assert.match(script, /if \(id === "settings"\) optionsTabs\.open\(\)/);
  assert.match(script, /else if \(id === "notes"\) optionsTabs\.open\("#notes"\)/);
});

test("the side panel's Refresh is an icon on the Page context row, outside the summary, and hidden while paused", () => {
  const page = read("reader/sidebar.html");
  assert.match(page, /<div class="context">\s*<button id="context-refresh" type="button" class="icon-button context-refresh" aria-label="Refresh page context" title="Refresh page context">↻<\/button>\s*<details id="context" class="context-details">\s*<summary id="context-summary">Page context<\/summary>/);
  const summary = page.slice(page.indexOf("<summary"), page.indexOf("</summary>"));
  assert.doesNotMatch(summary, /<button/, "no button inside the summary, so a click on Refresh does not open or close the box");
  const panel = read("reader/sidebar.js");
  assert.match(panel, /contextRefresh\.addEventListener\("click", \(\) => refreshSnapshot\(\)\);/);
  assert.match(panel, /contextRefresh\.hidden = isPaused\(\);/);
});

test("the stylesheets style the switch and the Page context row with theme variables only", () => {
  const theme = read("shared/ui/theme.css");
  for (const cls of ["page-switch-row", "page-switch", "page-switch-item", "page-switch-item.is-current"]) assert.match(theme, new RegExp(`\\.${cls.replace(".", "\\.")} \\{`), cls);
  assert.match(theme, /\.page-switch-item\[aria-disabled="true"\] \{[^}]*cursor: not-allowed;/);
  assert.match(theme, /\.page-switch-row \{[^}]*justify-content: center;/, "centred on both pages");
  assert.doesNotMatch(read("reader/ontology.css"), /page-switch/, "the Topics page uses the same centred row, with no rule of its own");
  const block = theme.slice(theme.indexOf("/* ---- The reader's page switch"), theme.indexOf("/* ---- The haunting"));
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b|\brgb|\bhsl/);
  const app = read("reader/app.css");
  assert.match(app, /\.context-refresh \{\s*position: absolute;/);
  assert.match(app, /\.context-toggles \{\s*display: flex;\s*flex-wrap: wrap;/);
  assert.match(app, /\.context-details > summary \{[^}]*padding-right: 36px;/);
});

/* ---------- the agent's own switch (kept in the agent on purpose) ---------- */

test("the agent's settings page has its own centred switch: Settings and Tool check, both on this page", async () => {
  const { mountAgentPageSwitch, AGENT_PAGE_SWITCH_ITEMS } = await import("../agent/page-switch.js");
  const doc = new FakeDocument();
  const container = doc.createElement("nav");
  const chosen = [];
  mountAgentPageSwitch({ container, current: "settings", onSelect: (id) => chosen.push(id) });
  const buttons = byTag(container, "button");
  assert.deepEqual(AGENT_PAGE_SWITCH_ITEMS.map((i) => [i.icon, i.label]), [["⚙", "Settings"], ["🩺", "Tool check"], ["✕", "Close"]]);
  assert.deepEqual(buttons.map((b) => b.getAttribute("data-page")), ["settings", "tool-check", "close"]);
  assert.equal(buttons[0].getAttribute("aria-current"), "page");
  assert.equal(byTag(buttons[1], "span")[0].getAttribute("aria-hidden"), "true");
  for (const b of buttons) b.click();
  assert.deepEqual(chosen, ["settings", "tool-check", "close"]);
  const page = read("agent/options.html");
  assert.ok(page.indexOf('<div class="page-switch-row"><nav id="page-switch" class="page-switch"></nav></div>') < page.indexOf('<div id="root">'));
  assert.match(page, /id="tool-check"/);
  const script = read("agent/options.js");
  assert.match(script, /if \(id === "tool-check"\) document\.getElementById\("tool-check"\)\?\.scrollIntoView/);
  assert.match(script, /else window\.scrollTo\(\{ top: 0 \}\);/);
  assert.doesNotMatch(read("agent/page-switch.js"), /\bchrome\.[A-Za-z_]/);
});

/* ---------- Close (spec: the switch has a Close item on every page that shows it) ---------- */

import { closeThisPage, CLOSE_UNSAVED_MESSAGE } from "../shared/ui/options-tab.js";

test("Close is the last item of both switches, is never the current page, and is passed on like any choice", async () => {
  const { chosen, button, container } = mount({ current: "settings", topicsEnabled: false });
  assert.equal(byTag(container, "button").at(-1).getAttribute("data-page"), "close");
  assert.equal(button("close").getAttribute("aria-current"), null);
  assert.equal(button("close").getAttribute("aria-disabled"), null, "Close works whatever the Topics setting is");
  button("close").click();
  assert.deepEqual(chosen, ["close"]);
  const topics = mount({ current: "topics", topicsEnabled: true });
  topics.button("close").click();
  assert.deepEqual(topics.chosen, ["close"]);
});

function fakeTabs({ current = { id: 11 }, onRemove, getCurrentThrows = false } = {}) {
  const calls = [];
  return {
    calls,
    tabs: {
      getCurrent: async () => { calls.push("getCurrent"); if (getCurrentThrows) throw new Error("no tab"); return current; },
      remove: async (id) => { calls.push(["remove", id]); onRemove?.(id); },
    },
  };
}

test("closeThisPage closes the tab this page is in", async () => {
  const ext = fakeTabs();
  let closedItself = 0;
  assert.equal(await closeThisPage({ ext, close: () => { closedItself += 1; } }), true);
  assert.deepEqual(ext.calls, ["getCurrent", ["remove", 11]]);
  assert.equal(closedItself, 0, "window.close is only the fallback");
});

test("closeThisPage asks first when there are unsaved changes, and keeps the page open on No", async () => {
  const ext = fakeTabs();
  const asked = [];
  assert.equal(await closeThisPage({ ext, isDirty: () => true, confirm: (m) => { asked.push(m); return false; } }), false);
  assert.deepEqual(asked, [CLOSE_UNSAVED_MESSAGE]);
  assert.deepEqual(ext.calls, [], "nothing was closed");
  assert.equal(await closeThisPage({ ext, isDirty: () => true, confirm: () => true }), true);
  assert.deepEqual(ext.calls, ["getCurrent", ["remove", 11]]);
});

test("closeThisPage does not ask when nothing is unsaved", async () => {
  const ext = fakeTabs();
  assert.equal(await closeThisPage({ ext, isDirty: () => false, confirm: () => { throw new Error("must not ask"); } }), true);
  assert.equal(await closeThisPage({ ext: fakeTabs(), confirm: () => { throw new Error("must not ask"); } }), true, "no isDirty means nothing to ask");
});

test("closeThisPage falls back to the page closing itself when the tab cannot be found or removed", async () => {
  for (const ext of [fakeTabs({ current: null }), fakeTabs({ getCurrentThrows: true }), fakeTabs({ onRemove: () => { throw new Error("gone"); } }), {}]) {
    let closedItself = 0;
    assert.equal(await closeThisPage({ ext, close: () => { closedItself += 1; } }), true);
    assert.equal(closedItself, 1);
  }
});

test("each page handles Close before its other choices, and the settings pages ask when the form has unsaved changes", () => {
  for (const file of ["reader/options.js", "agent/options.js"]) {
    const script = read(file);
    assert.match(script, /import \{[^}]*closeThisPage[^}]*\} from "\.\.\/shared\/ui\/options-tab\.js";/, file);
    assert.match(script, /if \(id === "close"\) \{\s*closeThisPage\(\{ ext: chrome, isDirty: \(\) => settingsUi\?\.isDirty\(\) === true \}\);\s*return;\s*\}/, file);
    assert.match(script, /\}\)\.then\(\(ui\) => \{ settingsUi = ui; \}\)\.catch\(/, file);
  }
  const topics = read("reader/ontology.js");
  assert.match(topics, /if \(id === "close"\) \{\s*closeThisPage\(\{ ext: chrome \}\);[^\n]*\s*return;\s*\}/);
  for (const file of ["reader/page-switch.js", "agent/page-switch.js"]) assert.doesNotMatch(read(file), /\bchrome\.[A-Za-z_]/, file);
});
