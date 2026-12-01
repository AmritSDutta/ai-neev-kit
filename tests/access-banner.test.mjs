// The orange "this tab is visible" banner at the top of both side panels.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteLabel, accessBannerText, updateAccessBanner } from "../shared/ui/access-banner.js";
import { FakeDocument, byClass, findAll } from "./dom-fake.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("siteLabel names the site: host for web pages, 'a local file' for file:, else 'this page'", () => {
  assert.equal(siteLabel("https://news.example.com/a?b=1"), "news.example.com");
  assert.equal(siteLabel("http://127.0.0.1:8000/agent-demo.html"), "127.0.0.1");
  assert.equal(siteLabel("https://example.com"), "example.com", "an origin works too");
  assert.equal(siteLabel("file:///C:/notes/page.html"), "a local file");
  for (const bad of ["null", "", undefined, "chrome://extensions", "not a url"]) assert.equal(siteLabel(bad), "this page", String(bad));
});

test("banner text names the app and the site, and says what access means", () => {
  assert.deepEqual(accessBannerText({ app: "reader", url: "https://example.com/x" }), {
    title: "👁 The Reader can see this tab (example.com)",
    detail: "Its text is sent to your AI provider each time you ask.",
  });
  assert.deepEqual(accessBannerText({ app: "agent", url: "https://shop.example" }), {
    title: "👁 The Agent can see this tab (shop.example)",
    detail: "It can list this page's tools and, with your approval, use them to change the page.",
  });
});

test("updateAccessBanner shows the banner with plain text, and hides and empties it with null", () => {
  const doc = new FakeDocument();
  const node = doc.createElement("div");
  node.hidden = true;
  updateAccessBanner(node, { app: "reader", url: 'https://<img src=x onerror="alert(1)">.example/' });
  assert.equal(node.hidden, false);
  assert.equal(byClass(node, "access-banner-title").length, 1);
  assert.equal(byClass(node, "access-banner-detail")[0].textContent, "Its text is sent to your AI provider each time you ask.");
  assert.equal(findAll(node, (n) => n.tagName === "IMG").length, 0);
  updateAccessBanner(node, null);
  assert.equal(node.hidden, true);
  assert.equal(node.children.length, 0);
  assert.doesNotThrow(() => updateAccessBanner(null, { app: "agent", url: "x" }));
});

test("both side panels have the banner first, hidden, announced, and orange in every theme", () => {
  for (const [app, root] of [["reader", "reader-app"], ["agent", "agent-app"]]) {
    const html = read(`${app}/sidebar.html`);
    assert.match(html, new RegExp(`<div class="${root}">\\s*<div id="access-banner" class="access-banner" role="status" hidden></div>`), app);
  }
  const css = read("shared/ui/theme.css");
  assert.match(css, /--access-bg: #4a2a0c;[\s\S]*--access-edge: #ff8c1a;/, "dark themes share an orange banner");
  assert.match(css, /\[data-theme="paper"\] \{\s*--access-bg: #ffe4c7;/, "paper has its own light orange");
  assert.match(css, /\.access-banner \{[\s\S]*background: var\(--access-bg\);[\s\S]*border-bottom: 2px solid var\(--access-edge\);/);
});

test("the reader shows the banner exactly when it has a page snapshot", () => {
  const src = read("reader/sidebar.js");
  assert.match(src, /updateAccessBanner\(accessBanner, snapshot \? \{ app: "reader", url: snapshot\.url \} : null\)/);
  // showContext runs after every snapshot change, including tab switches, so the banner follows it.
  const body = src.slice(src.indexOf("function showContext()"), src.indexOf("async function takeSnapshot"));
  assert.match(body, /updateAccessBanner/);
});

test("the agent shows the banner when the page answered its scan, and hides it on tab change, no tab, or failure", () => {
  const src = read("agent/sidebar.js");
  assert.match(src, /updateAccessBanner\(accessBanner, frames\.length \? \{ app: "agent", url: top \} : null\)/);
  const setTab = src.slice(src.indexOf("function setTab("), src.indexOf("const win = await"));
  assert.match(setTab, /updateAccessBanner\(accessBanner, null\)/);
  assert.equal((src.match(/updateAccessBanner\(accessBanner, null\)/g) || []).length, 3, "no tab, a failed scan, and a tab change");
});
