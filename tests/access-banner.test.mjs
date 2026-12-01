// The "this tab is visible" banner, drawn at the top of the web page while the app can see that tab.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteLabel, accessBannerText } from "../shared/ui/access-banner.js";
import { pageBannerInPage, createPageBanner, BANNER_RENEW_MS, BANNER_TTL_MS } from "../shared/ui/page-banner.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/* ---------- a tiny page DOM with shadow roots ---------- */

class Node {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.parent = null; this.textContent = ""; this.shadowRoot = null; }
  append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  attachShadow({ mode }) { const s = new Node("#shadow"); s.mode = mode; this._shadow = s; if (mode === "open") this.shadowRoot = s; return s; }
}
function fakePage() {
  const documentElement = new Node("html");
  return { documentElement, createElement: (t) => new Node(t) };
}
function withPage(fn) {
  const page = fakePage();
  const saved = { document: globalThis.document, timers: globalThis.__aiNeevKitBannerTimers };
  globalThis.document = page;
  delete globalThis.__aiNeevKitBannerTimers;
  try { return fn(page); } finally {
    for (const t of Object.values(globalThis.__aiNeevKitBannerTimers ?? {})) clearTimeout(t);
    globalThis.document = saved.document;
    globalThis.__aiNeevKitBannerTimers = saved.timers;
  }
}
const bars = (page) => (page.documentElement.children[0]?.children ?? []);
const lineOf = (bar) => bar.shadowRoot.children.find((c) => c.className === "bar");
const cssOf = (bar) => bar.shadowRoot.children.find((c) => c.tagName === "STYLE").textContent;

/* ---------- text ---------- */

test("siteLabel names the site: host for web pages, 'a local file' for file:, else 'this page'", () => {
  assert.equal(siteLabel("https://news.example.com/a?b=1"), "news.example.com");
  assert.equal(siteLabel("https://example.com"), "example.com", "an origin works too");
  assert.equal(siteLabel("file:///C:/notes/page.html"), "a local file");
  for (const bad of ["null", "", undefined, "chrome://extensions", "not a url"]) assert.equal(siteLabel(bad), "this page", String(bad));
});

test("banner text is one line naming the app and the site, and what access means", () => {
  assert.equal(accessBannerText({ app: "reader", url: "https://example.com/x" }),
    "👁 Site Reader Assistant can see this tab (example.com). Its text is sent to your AI provider each time you ask.");
  assert.equal(accessBannerText({ app: "agent", url: "https://shop.example" }),
    "👁 WebMCP Explorer can see this tab (shop.example). It can read this page and use its tools, with your approval for changes.");
});

/* ---------- drawn on the page ---------- */

test("in the page: one line at the top, in a shadow root, with the theme's colors, ignoring the mouse", () => withPage((page) => {
  const colors = { bg: "#17222f", text: "#e6edf3", edge: "#f2c14e" };
  assert.equal(pageBannerInPage({ app: "reader", show: true, text: "👁 The Reader can see this tab (x.com). …", colors, ttlMs: 50 }), true);
  const wrap = page.documentElement.children[0];
  assert.equal(wrap.tagName, "AI-NEEV-KIT-BANNERS");
  assert.equal(wrap._shadow.mode, "closed", "page scripts cannot reach into the wrapper");
  const wrapCss = wrap._shadow.children.find((c) => c.tagName === "STYLE").textContent;
  assert.match(wrapCss, /position:fixed;top:0;left:0;right:0;z-index:2147483647;pointer-events:none/);
  const [bar] = bars(page);
  assert.equal(bar.getAttribute("data-app"), "reader");
  assert.equal(lineOf(bar).textContent, "👁 The Reader can see this tab (x.com). …");
  assert.equal(lineOf(bar).getAttribute("role"), "status");
  const css = cssOf(bar);
  assert.match(css, /background:#17222f;color:#e6edf3;border-bottom:2px solid #f2c14e;border-left:4px solid #f2c14e/);
  assert.match(css, /white-space:nowrap;overflow:hidden;text-overflow:ellipsis/, "one line");
}));

test("in the page: a second show updates in place, each app has its own line, and hide removes only its own", () => withPage((page) => {
  pageBannerInPage({ app: "reader", show: true, text: "a", colors: {} });
  pageBannerInPage({ app: "reader", show: true, text: "b", colors: {} });
  pageBannerInPage({ app: "agent", show: true, text: "c", colors: {} });
  assert.equal(page.documentElement.children.length, 1, "one wrapper");
  assert.deepEqual(bars(page).map((b) => [b.getAttribute("data-app"), lineOf(b).textContent]), [["reader", "b"], ["agent", "c"]]);
  pageBannerInPage({ app: "reader", show: false });
  assert.deepEqual(bars(page).map((b) => b.getAttribute("data-app")), ["agent"]);
  pageBannerInPage({ app: "agent", show: false });
  assert.equal(page.documentElement.children.length, 0, "the wrapper goes with the last line");
}));

test("in the page: colors that are not plain color values are replaced, and text is never markup", () => withPage((page) => {
  pageBannerInPage({ app: "agent", show: true, text: "<img src=x onerror=alert(1)>", colors: { bg: "red;}body{display:none", text: "url(x)", edge: "rgb(255, 140, 26)" } });
  const [bar] = bars(page);
  const css = cssOf(bar);
  assert.ok(!/display:none|url\(/.test(css));
  assert.match(css, /background:#1f2d3d;color:#e6edf3;border-bottom:2px solid rgb\(255, 140, 26\)/);
  assert.equal(lineOf(bar).textContent, "<img src=x onerror=alert(1)>");
  assert.equal(lineOf(bar).children.length, 0);
}));

test("in the page: the banner removes itself unless renewed", async () => {
  const page = fakePage();
  globalThis.document = page;
  delete globalThis.__aiNeevKitBannerTimers;
  pageBannerInPage({ app: "reader", show: true, text: "a", colors: {}, ttlMs: 20 });
  await new Promise((r) => setTimeout(r, 10));
  pageBannerInPage({ app: "reader", show: true, text: "a", colors: {}, ttlMs: 20 });
  await new Promise((r) => setTimeout(r, 12));
  assert.equal(bars(page).length, 1, "renewed in time");
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(page.documentElement.children.length, 0, "expired");
  delete globalThis.document;
});

/* ---------- the panel side ---------- */

function fakeExt({ fail = false } = {}) {
  const calls = [];
  return { calls, scripting: { executeScript: async (opts) => { calls.push(opts); if (fail) throw new Error("Cannot access contents of the page"); return [{ result: true }]; } } };
}

test("the panel draws on the top frame of the tab it works with, renews it, and moves it when the tab changes", async () => {
  const ext = fakeExt();
  let tick;
  const banner = createPageBanner({
    ext, app: "reader", getColors: () => ({ bg: "#000", text: "#fff", edge: "#f80" }), textFor: (url) => `see ${url}`,
    setInterval: (fn, ms) => { tick = fn; assert.equal(ms, BANNER_RENEW_MS); return 1; },
  });
  assert.equal(await banner.show(7, "https://a.com"), true);
  const [first] = ext.calls;
  assert.deepEqual(first.target, { tabId: 7, frameIds: [0] });
  assert.equal(first.func, pageBannerInPage);
  assert.deepEqual(first.args, [{ app: "reader", show: true, ttlMs: BANNER_TTL_MS, text: "see https://a.com", colors: { bg: "#000", text: "#fff", edge: "#f80" } }]);
  tick();
  await Promise.resolve();
  assert.equal(ext.calls.length, 2, "renewed");
  await banner.show(9, "https://b.com");
  assert.deepEqual(ext.calls.slice(2).map((c) => [c.target.tabId, c.args[0].show]), [[7, false], [9, true]]);
  await banner.hide();
  assert.deepEqual(ext.calls.at(-1).target, { tabId: 9, frameIds: [0] });
  assert.equal(ext.calls.at(-1).args[0].show, false);
  assert.equal(banner.current, null);
  tick();
  assert.equal(ext.calls.length, 5, "nothing to renew once hidden");
  assert.ok(BANNER_TTL_MS > BANNER_RENEW_MS * 2, "a missed renewal does not make it flicker");
});

test("no access means no banner, and no error reaches the panel", async () => {
  const banner = createPageBanner({ ext: fakeExt({ fail: true }), app: "agent", getColors: () => ({}), textFor: () => "x", setInterval: () => 1 });
  assert.equal(await banner.show(3, "https://a.com"), false);
  assert.equal(await banner.hide(), false);
});

test("both apps draw the banner on the page from their own access signal, and not in the panel", () => {
  for (const app of ["reader", "agent"]) {
    assert.ok(!/access-banner/.test(read(`${app}/sidebar.html`)), `${app}: no banner in the panel`);
    const src = read(`${app}/sidebar.js`);
    assert.match(src, new RegExp(`createPageBanner\\(\\{ ext: chrome, app: "${app}", getColors: themeColors`));
    assert.match(src, /getPropertyValue\(name\)/, `${app} reads its theme colors`);
    assert.match(src, /bg: v\("--surface-2"\), text: v\("--text"\), edge: v\("--warn"\)/);
  }
  const reader = read("reader/sidebar.js");
  assert.match(reader, /if \(snapshot\) pageBanner\.show\(tabId, snapshot\.url\);\s*else pageBanner\.hide\(\);/);
  assert.match(reader, /pageBanner\.refresh\(\); \/\/ new theme colors/);
  const agent = read("agent/sidebar.js");
  assert.match(agent, /if \(frames\.length\) pageBanner\.show\(tabId, top\);\s*else pageBanner\.hide\(\);/);
  const setTab = agent.slice(agent.indexOf("function setTab("), agent.indexOf("const win = await"));
  assert.match(setTab, /pageBanner\.hide\(\)/);
  assert.ok(!/\.access-banner/.test(read("shared/ui/theme.css")), "the panel banner styles are gone");
});
