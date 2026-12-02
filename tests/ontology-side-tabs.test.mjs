import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSideTabs } from "../reader/ontology/side-tabs.js";
import { FakeDocument } from "./dom-fake.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

function setup(initial = "details") {
  const doc = new FakeDocument();
  const list = doc.createElement("div");
  const tabs = ["terms", "details", "glossary"].map((id) => {
    const tab = doc.createElement("button");
    tab.id = `tab-${id}`;
    tab.focus = () => { doc.focused = id; };
    const panel = doc.createElement("section");
    panel.id = `panel-${id}`;
    list.append(tab);
    return { id, tab, panel };
  });
  return { doc, list, tabs, side: createSideTabs({ list, tabs, initial }) };
}
const state = (tabs) => tabs.map(({ id, tab, panel }) => `${id}:${tab.getAttribute("aria-selected")}:${tab.tabIndex}:${panel.hidden ? "hidden" : "shown"}`);

test("the tabs are wired for screen readers, and Details is shown first", () => {
  const { list, tabs, side } = setup();
  assert.equal(list.getAttribute("role"), "tablist");
  for (const { tab, panel } of tabs) {
    assert.equal(tab.getAttribute("role"), "tab");
    assert.equal(tab.getAttribute("aria-controls"), panel.id);
    assert.equal(panel.getAttribute("role"), "tabpanel");
    assert.equal(panel.getAttribute("aria-labelledby"), tab.id);
  }
  assert.equal(side.active(), "details");
  assert.deepEqual(state(tabs), ["terms:false:-1:hidden", "details:true:0:shown", "glossary:false:-1:hidden"]);
});

test("a click shows its tab and hides the others", () => {
  const { tabs, side } = setup();
  tabs[2].tab.click();
  assert.equal(side.active(), "glossary");
  assert.deepEqual(state(tabs), ["terms:false:-1:hidden", "details:false:-1:hidden", "glossary:true:0:shown"]);
});

test("the arrow keys wrap around, Home and End go to the ends, and the new tab gets the focus", () => {
  const { doc, list, side } = setup();
  const key = (k) => list.fire("keydown", { key: k });
  key("ArrowRight");
  assert.equal(side.active(), "glossary");
  key("ArrowRight");
  assert.equal(side.active(), "terms", "wraps to the first");
  key("ArrowLeft");
  assert.equal(side.active(), "glossary", "wraps to the last");
  key("Home");
  assert.equal(side.active(), "terms");
  key("End");
  assert.equal(side.active(), "glossary");
  assert.equal(doc.focused, "glossary");
  assert.equal(key("a").defaultPrevented, false, "other keys are left alone");
});

test("show ignores an unknown tab, and an unknown initial tab falls back to the first", () => {
  const { side } = setup();
  side.show("nope");
  assert.equal(side.active(), "details");
  assert.equal(setup("nope").side.active(), "terms");
  assert.throws(() => createSideTabs({ list: null, tabs: [] }), /needs a tab list/);
});

/* ---------- the page ---------- */

const page = read("reader/ontology.html");
const script = read("reader/ontology.js");
const css = read("reader/ontology.css");

test("the side column has three tabs in order, Top terms, Details, Glossary, each with its panel and today's content", () => {
  const aside = page.slice(page.indexOf('<aside class="topics-side">'), page.indexOf("</aside>"));
  assert.match(aside, /<div id="side-tabs" class="side-tabs" role="tablist" aria-label="Topic panels">/);
  const labels = [...aside.matchAll(/<button id="tab-(\w+)" class="side-tab" type="button">([^<]+)<\/button>/g)].map((m) => `${m[1]}:${m[2]}`);
  assert.deepEqual(labels, ["terms:Top terms", "details:Details", "glossary:Glossary"]);
  for (const [panel, content] of [["terms", 'id="top-terms"'], ["details", 'id="details"'], ["glossary", 'id="glossary-search"'], ["glossary", 'id="glossary"']]) {
    const start = aside.indexOf(`<section id="panel-${panel}" class="side-panel">`);
    assert.ok(start >= 0, panel);
    assert.ok(aside.indexOf(content, start) > start && aside.indexOf(content, start) < aside.indexOf("</section>", start), `${content} is in ${panel}`);
  }
  assert.doesNotMatch(aside, /<h2>/, "the tab names each panel");
});

test("Details opens first and again with each graph, and selecting one topic switches to it", () => {
  assert.match(script, /initial: "details",/);
  assert.match(script, /previousKeys = \[\];\s*sideTabs\.show\("details"\); \/\/ a graph opens on its details/);
  assert.match(script, /if \(keys\.length === previousKeys\.length \+ 1 && !previousKeys\.includes\(keys\[keys\.length - 1\]\)\) sideTabs\.show\("details"\);/);
});

test("the rule for switching: one topic added switches, removing one or Select all does not", () => {
  // the same condition as the page, run on the three cases
  const switches = (prev, keys) => keys.length === prev.length + 1 && !prev.includes(keys[keys.length - 1]);
  assert.equal(switches([], ["a"]), true);
  assert.equal(switches(["a"], ["a", "b"]), true);
  assert.equal(switches(["a", "b"], ["a"]), false, "unselect");
  assert.equal(switches([], ["a", "b", "c"]), false, "Select all");
  assert.equal(switches(["a"], []), false, "Clear selection");
});

test("the tabs are styled with theme variables only, and a long panel scrolls inside the window on a wide screen", () => {
  for (const c of ["side-tabs", "side-tab", "side-panel"]) assert.match(css, new RegExp(`\\.${c}\\b`), c);
  assert.match(css, /\.side-tab\[aria-selected="true"\] \{/);
  assert.match(css, /\.side-tab:focus-visible \{/);
  assert.match(css, /\.side-panel \{[^}]*overflow: auto;/);
  assert.match(css, /@media \(min-width: 901px\) \{[\s\S]*?\.topics-side \{\s*position: sticky;\s*top: 16px;\s*max-height: calc\(100vh - 32px\);/);
  const tabs = css.slice(css.indexOf(".side-tabs {"), css.indexOf(".graph-toolbar {"));
  assert.doesNotMatch(tabs, /#[0-9a-fA-F]{3,8}\b|\brgb|\bhsl/);
});
