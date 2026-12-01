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

test("banner text is one line naming the app and the site, and what access means", () => {
  assert.equal(accessBannerText({ app: "reader", url: "https://example.com/x" }),
    "👁 The Reader can see this tab (example.com). Its text is sent to your AI provider each time you ask.");
  assert.equal(accessBannerText({ app: "agent", url: "https://shop.example" }),
    "👁 The Agent can see this tab (shop.example). It can list this page's tools and, with your approval, use them to change the page.");
});

test("updateAccessBanner shows one plain-text line with the same text as its tooltip, and hides and empties it with null", () => {
  const doc = new FakeDocument();
  const node = doc.createElement("div");
  node.hidden = true;
  updateAccessBanner(node, { app: "reader", url: 'https://<img src=x onerror="alert(1)">.example/' });
  assert.equal(node.hidden, false);
  assert.equal(node.children.length, 0, "a single text line, no child elements");
  assert.match(node.textContent, /^👁 The Reader can see this tab \(.*\)\. Its text is sent/);
  assert.equal(node.getAttribute("title"), node.textContent);
  assert.equal(findAll(node, (n) => n.tagName === "IMG").length, 0);
  updateAccessBanner(node, null);
  assert.equal(node.hidden, true);
  assert.equal(node.textContent, "");
  assert.doesNotThrow(() => updateAccessBanner(null, { app: "agent", url: "x" }));
});

test("both side panels have the banner first, hidden, and announced; it is one line in the theme's own colors", () => {
  for (const [app, root] of [["reader", "reader-app"], ["agent", "agent-app"]]) {
    const html = read(`${app}/sidebar.html`);
    assert.match(html, new RegExp(`<div class="${root}">\\s*<div id="access-banner" class="access-banner" role="status" hidden></div>`), app);
  }
  const css = read("shared/ui/theme.css");
  const rule = /\.access-banner \{([^}]*)\}/.exec(css)[1];
  assert.match(rule, /background: var\(--warn\);/);
  assert.match(rule, /color: var\(--bg\);/);
  assert.match(rule, /white-space: nowrap;[\s\S]*text-overflow: ellipsis;/);
  assert.ok(!/#[0-9a-f]{3,6}/i.test(rule), "no fixed colors: the theme decides");
  assert.ok(!/--access-/.test(css), "no banner-only color tokens");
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
