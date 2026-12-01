import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, symlinkSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStaticServer, resolveConfig, resolveFile, DEFAULT_HOST, DEFAULT_PORT } from "../server.js";
import { createPageRuntime, createContentClient } from "../shared/webmcp/index.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/* ---------- server ---------- */

let server;
let port;
before(async () => {
  server = createStaticServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
});
after(() => new Promise((resolve) => server.close(resolve)));

// Sends the path exactly as given, with no URL normalization.
function request(path, { method = "GET" } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("server config: defaults, PORT and HOST overrides, and invalid ports", () => {
  assert.deepEqual(resolveConfig({}), { host: "127.0.0.1", port: 8000 });
  assert.equal(DEFAULT_HOST, "127.0.0.1");
  assert.equal(DEFAULT_PORT, 8000);
  assert.deepEqual(resolveConfig({ PORT: "9090" }), { host: "127.0.0.1", port: 9090 });
  assert.deepEqual(resolveConfig({ HOST: "0.0.0.0", PORT: "3000" }), { host: "0.0.0.0", port: 3000 });
  assert.deepEqual(resolveConfig({ HOST: "  ", PORT: "" }), { host: "127.0.0.1", port: 8000 });
  for (const bad of ["abc", "-1", "70000", "80.5"]) assert.throws(() => resolveConfig({ PORT: bad }), /Invalid PORT/);
});

test("server uses no dependencies and no outside packages", () => {
  const text = read("server.js");
  const imports = [...text.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(imports.length > 0);
  for (const spec of imports) assert.match(spec, /^node:/, spec);
  // markdown-it is the one runtime dependency. It is bundled into the extensions and never used by the server.
  assert.deepEqual(Object.keys(JSON.parse(read("package.json")).dependencies ?? {}), ["markdown-it"]);
});

test("the server listens on the loopback address it was given", () => {
  assert.equal(server.address().address, "127.0.0.1");
});

test("serves the pages with the right type and safe headers", async () => {
  for (const [path, type] of [
    ["/", "text/html"], ["/index.html", "text/html"], ["/agent-demo.html", "text/html"], ["/reader-demo.html", "text/html"],
    ["/article.html", "text/html"], ["/css/site.css", "text/css"], ["/js/webmcp-polyfill.js", "text/javascript"],
    ["/js/agent-demo.js", "text/javascript"], ["/js/reader-demo.js", "text/javascript"],
  ]) {
    const res = await request(path);
    assert.equal(res.status, 200, path);
    assert.ok(res.headers["content-type"].startsWith(type), `${path}: ${res.headers["content-type"]}`);
    assert.ok(res.body.length > 100, path);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.match(res.headers["content-security-policy"], /default-src 'self'/);
  }
  assert.match((await request("/")).body, /ai-neev-kit playground/);
  assert.equal((await request("/?x=1")).status, 200);
});

test("only public/ is served: traversal, dotfiles, and outside files are refused", async () => {
  const bad = [
    "/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json", "/%2e%2e%2fpackage.json", "/css/../../package.json",
    "/js/../../server.js", "/../../etc/passwd", "/%00", "/index.html%00.png", "/..\\package.json", "/css\\..\\..\\package.json",
    "/.env", "/.git/config", "/css/.hidden", "/package.json", "/server.js", "/agent/manifest.json", "/shared/data/crypto.js",
    "/%zz", "//etc/passwd", "/nope.html", "/css/", "/css",
  ];
  for (const path of bad) {
    const res = await request(path);
    assert.equal(res.status, 404, `${path} gave ${res.status}`);
    assert.ok(!res.body.includes('"name": "ai-neev-kit"'), path);
    assert.ok(!res.body.includes("createStaticServer"), path);
  }
});

test("only GET and HEAD are allowed; HEAD sends no body", async () => {
  for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
    const res = await request("/", { method });
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.allow, "GET, HEAD");
  }
  const head = await request("/index.html", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.body, "");
  assert.ok(Number(head.headers["content-length"]) > 100);
  assert.equal((await request("/missing", { method: "HEAD" })).status, 404);
});

test("a symlink that points outside the root is refused", async (t) => {
  const outer = mkdtempSync(join(tmpdir(), "playground-"));
  const root = join(outer, "public");
  mkdirSync(root);
  writeFileSync(join(root, "ok.html"), "<p>ok</p>");
  writeFileSync(join(outer, "secret.txt"), "secret");
  try {
    symlinkSync(join(outer, "secret.txt"), join(root, "link.txt"));
  } catch (error) {
    // Windows without Developer Mode or admin rights cannot create symlinks.
    if (error.code === "EPERM") return t.skip("symlinks not permitted on this OS account");
    throw error;
  }
  assert.ok((await resolveFile("/ok.html", root)).endsWith("ok.html"));
  assert.equal(await resolveFile("/link.txt", root), null);
  assert.equal(await resolveFile("/../secret.txt", root), null);
});

/* ---------- pages ---------- */

const PAGES = ["index", "agent-demo", "reader-demo", "article"];

test("no page loads anything from outside, uses an inline script or style, or needs a build", () => {
  for (const name of PAGES) {
    const html = read(`public/${name}.html`);
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), `${name} has an inline script`);
    assert.ok(!/\sstyle\s*=/i.test(html), `${name} has an inline style`);
    assert.ok(!/<style/i.test(html), `${name} has a style element`);
    assert.ok(!/\son[a-z]+\s*=/i.test(html), `${name} has an inline handler`);
    assert.ok(!/(src|href)\s*=\s*"(https?:)?\/\//i.test(html), `${name} loads a remote resource`);
    for (const m of html.matchAll(/(?:src|href)\s*=\s*"([^"#]+)"/g)) {
      assert.ok(readdirSync(new URL("../public/", import.meta.url), { recursive: true }).some((f) => f.replaceAll("\\", "/") === m[1]), `${name} links to missing ${m[1]}`);
    }
  }
  assert.ok(!/@import|url\(|https?:\/\//.test(read("public/css/site.css")));
  for (const f of ["webmcp-polyfill", "agent-demo", "reader-demo"]) assert.ok(!/\bimport\b|\brequire\(/.test(read(`public/js/${f}.js`)), f);
});

test("index explains both extensions, gives install steps, and links to both demos", () => {
  const html = read("public/index.html");
  assert.match(html, /<h3>agent<\/h3>/);
  assert.match(html, /<h3>reader<\/h3>/);
  assert.match(html, /href="agent-demo\.html"/);
  assert.match(html, /href="reader-demo\.html"/);
  assert.match(html, /npm install/);
  assert.match(html, /npm run build/);
  assert.match(html, /npm start/);
  assert.match(html, /Load unpacked/);
  assert.match(html, /127\.0\.0\.1:8000/);
});

test("the reader demo has headings, selectable text, an About section, and parts the reader should skip", () => {
  const html = read("public/reader-demo.html");
  assert.match(html, /<h1>/);
  assert.ok((html.match(/<h2>/g) || []).length >= 3);
  assert.match(html, /<h3>/);
  assert.match(html, /<article>/);
  assert.match(html, /<section id="about">\s*<h2>About<\/h2>/);
  assert.match(html, /<nav\b/);
  assert.match(html, /<aside\b/);
  assert.match(html, /<footer\b/);
  assert.match(html, /name="description"/);
  assert.ok(!/user-select\s*:\s*none/i.test(read("public/css/site.css")));
  assert.match(read("public/article.html"), /<h1>/);
});

test("the agent demo loads the polyfill before its own script", () => {
  const html = read("public/agent-demo.html");
  const polyfill = html.indexOf("js/webmcp-polyfill.js");
  const demo = html.indexOf("js/agent-demo.js");
  assert.ok(polyfill > -1 && demo > polyfill);
  for (const id of ["counter", "notes", "theme-name", "call-log", "api-status", "markup-toggle", "manual-increment", "manual-reset"]) assert.match(html, new RegExp(`id="${id}"`));
});

/* ---------- polyfill and sample tools ---------- */

function loadPolyfill(doc = {}, search = "") {
  const win = { addEventListener() {}, removeEventListener() {}, location: { search } };
  new Function("document", "window", read("public/js/webmcp-polyfill.js"))(doc, win);
  return { doc, api: win.aiNeevDemo };
}

function makePage() {
  const state = { counter: 0, notes: [], theme: "light", calls: [] };
  const page = {
    state,
    info: () => ({ title: "Demo", url: "http://x/", theme: state.theme, counter: state.counter, noteCount: state.notes.length }),
    notes: () => state.notes.map((n) => ({ ...n })),
    addNote: (text) => { state.notes.push({ text, createdAt: "t" }); return state.notes.length; },
    setTheme: (t) => { state.theme = t; },
    increment: (n) => { state.counter += n; return state.counter; },
    log: (name, args) => state.calls.push([name, args]),
  };
  return page;
}

test("the polyfill installs document.modelContext only when it is missing", () => {
  const { doc, api } = loadPolyfill({});
  assert.equal(doc.modelContext, api.modelContext);
  assert.equal(api.isPolyfill, true);
  const native = { getTools: async () => [] };
  const second = loadPolyfill({ modelContext: native });
  assert.equal(second.doc.modelContext, native);
  assert.equal(second.api.isPolyfill, false);
});

test("six sample tools: three read-only and three that change the page", async () => {
  const { api } = loadPolyfill({});
  const names = api.registerSampleTools(api.modelContext, makePage());
  assert.deepEqual(names, ["get_page_info", "list_notes", "search_catalog", "append_note", "set_theme", "increment_counter"]);
  const tools = await api.modelContext.getTools();
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  for (const n of ["get_page_info", "list_notes", "search_catalog"]) assert.deepEqual(byName[n].annotations, { readOnlyHint: true, consequentialHint: false }, n);
  for (const n of ["append_note", "set_theme", "increment_counter"]) assert.deepEqual(byName[n].annotations, { readOnlyHint: false, consequentialHint: true }, n);
  for (const t of tools) {
    assert.equal(typeof t.description, "string");
    assert.equal(t.inputSchema.type, "object");
    assert.equal(typeof t.execute, "function");
  }
  assert.deepEqual(byName.search_catalog.inputSchema.required, ["query"]);
  assert.deepEqual(byName.set_theme.inputSchema.properties.theme.enum, ["light", "dark", "contrast"]);
});

test("read-only tools return page data", async () => {
  const { api } = loadPolyfill({});
  const page = makePage();
  api.registerSampleTools(api.modelContext, page);
  const t = Object.fromEntries((await api.modelContext.getTools()).map((x) => [x.name, x]));
  assert.equal((await t.get_page_info.execute({})).title, "Demo");
  assert.deepEqual(await t.list_notes.execute({}), { notes: [] });
  page.addNote("one"); page.addNote("two"); page.addNote("three");
  assert.deepEqual((await t.list_notes.execute({ limit: 2 })).notes.map((n) => n.text), ["two", "three"]);
  const found = await t.search_catalog.execute({ query: "tent" });
  assert.deepEqual(found.items.map((i) => i.id), ["c-106"]);
  assert.equal((await t.search_catalog.execute({ query: "gear", max_results: 2 })).items.length, 2);
  assert.equal((await t.search_catalog.execute({ query: "gear" })).total, 3);
  assert.equal((await t.search_catalog.execute({ query: "zzz" })).items.length, 0);
  await assert.rejects(async () => t.search_catalog.execute({}), /query is required/);
  assert.equal(page.state.counter, 0);
});

test("tools that change the page do so, and bad input is rejected", async () => {
  const { api } = loadPolyfill({});
  const page = makePage();
  api.registerSampleTools(api.modelContext, page);
  const t = Object.fromEntries((await api.modelContext.getTools()).map((x) => [x.name, x]));
  assert.deepEqual(await t.append_note.execute({ text: "  hello  " }), { ok: true, noteCount: 1 });
  assert.equal(page.state.notes[0].text, "hello");
  assert.deepEqual(await t.set_theme.execute({ theme: "dark" }), { ok: true, theme: "dark" });
  assert.equal(page.state.theme, "dark");
  assert.deepEqual(await t.increment_counter.execute({ amount: 5 }), { ok: true, counter: 5 });
  assert.deepEqual(await t.increment_counter.execute({}), { ok: true, counter: 6 });
  for (const [name, args] of [["append_note", {}], ["append_note", { text: "  " }], ["set_theme", { theme: "neon" }], ["increment_counter", { amount: 0 }], ["increment_counter", { amount: 101 }], ["increment_counter", { amount: 1.5 }]]) {
    await assert.rejects(async () => t[name].execute(args), Error, `${name} ${JSON.stringify(args)}`);
  }
  assert.equal(page.state.counter, 6);
  assert.equal(page.state.notes.length, 1);
  assert.equal(page.state.theme, "dark");
  assert.equal((await t.append_note.execute({ text: "x".repeat(900) })).ok, true);
  assert.equal(page.state.notes[1].text.length, 500);
});

test("every call is logged on the page", async () => {
  const { api } = loadPolyfill({});
  const page = makePage();
  api.registerSampleTools(api.modelContext, page);
  const t = Object.fromEntries((await api.modelContext.getTools()).map((x) => [x.name, x]));
  await t.get_page_info.execute({});
  await t.set_theme.execute({ theme: "dark" });
  assert.deepEqual(page.state.calls.map((c) => c[0]), ["get_page_info", "set_theme"]);
});

test("the description suffix is read fresh and a change event fires once per change", async () => {
  const { api } = loadPolyfill({});
  let suffix = "";
  api.registerSampleTools(api.modelContext, makePage(), { getDescriptionSuffix: () => suffix });
  const before = (await api.modelContext.getTools()).find((t) => t.name === "get_page_info").description;
  suffix = " <b>x</b>";
  const after = (await api.modelContext.getTools()).find((t) => t.name === "get_page_info").description;
  assert.equal(after, `${before} <b>x</b>`);
  let events = 0;
  api.modelContext.addEventListener("toolchange", () => events++);
  let handler = 0;
  api.modelContext.ontoolchange = () => handler++;
  api.modelContext.notifyToolChange();
  assert.deepEqual([events, handler], [1, 1]);
  api.modelContext.unregisterTool("set_theme");
  assert.deepEqual([events, handler], [2, 2]);
  api.modelContext.unregisterTool("set_theme");
  assert.equal(events, 2);
  assert.throws(() => api.modelContext.registerTool({ name: 5 }), TypeError);
});

/* ---------- chrome mode (B4): Tool objects with no execute function ---------- */

test("?mode=chrome: getTools returns fresh Tool objects with getters only and no execute function", async () => {
  const { api } = loadPolyfill({}, "?mode=chrome");
  assert.equal(api.mode, "chrome");
  api.registerSampleTools(api.modelContext, makePage());
  const first = await api.modelContext.getTools();
  const second = await api.modelContext.getTools();
  assert.equal(first.length, 6);
  assert.notEqual(first[0], second[0]); // a new instance on every call
  for (const t of first) {
    assert.equal("execute" in t, false);
    assert.equal(typeof t.name, "string");
    assert.equal(t.outputSchema, null);
    assert.equal(t.source, null);
    assert.equal(Object.keys(t).length, 0); // getters are not enumerable, like a platform object
  }
  assert.deepEqual(first.find((t) => t.name === "append_note").annotations, { readOnlyHint: false, consequentialHint: true });
  assert.equal(loadPolyfill({}, "?x=1&mode=chrome").api.mode, "chrome");
  assert.equal(loadPolyfill({}, "?mode=chromium").api.mode, "default");
  assert.equal(loadPolyfill({}, "").api.mode, "default");
});

test("?mode=chrome: executeTool takes a Tool from the latest read, and refuses names and stale tools", async () => {
  const { api } = loadPolyfill({}, "?mode=chrome");
  const page = makePage();
  api.registerSampleTools(api.modelContext, page);
  const old = (await api.modelContext.getTools()).find((t) => t.name === "increment_counter");
  const fresh = (await api.modelContext.getTools()).find((t) => t.name === "increment_counter");
  await assert.rejects(api.modelContext.executeTool("increment_counter", { amount: 1 }), /not a Tool object/);
  await assert.rejects(api.modelContext.executeTool(old, { amount: 1 }), /not from the latest getTools/);
  await assert.rejects(api.modelContext.executeTool({ name: "increment_counter" }, {}), /not from the latest getTools/);
  assert.equal(page.state.counter, 0);
  assert.deepEqual(await api.modelContext.executeTool(fresh, { amount: 4 }), { ok: true, counter: 4 });
  await assert.rejects(api.modelContext.executeTool(fresh, { amount: 0 }), /whole number/);
});

test("the default mode keeps the execute function and still offers executeTool", async () => {
  const { api } = loadPolyfill({});
  const page = makePage();
  api.registerSampleTools(api.modelContext, page);
  const tools = await api.modelContext.getTools();
  assert.ok(tools.every((t) => typeof t.execute === "function"));
  assert.deepEqual(await api.modelContext.executeTool(tools.find((t) => t.name === "set_theme"), { theme: "dark" }), { ok: true, theme: "dark" });
  await assert.rejects(api.modelContext.executeTool("set_theme", {}), /not a Tool object/);
});

test("the shared runtime runs the polyfill's chrome-mode tools through executeTool(Tool)", async () => {
  const { doc, api } = loadPolyfill({}, "?mode=chrome");
  const page = makePage();
  api.registerSampleTools(api.modelContext, page);
  const win = makeWindow(doc);
  createPageRuntime({ window: win, document: doc }).install();
  const client = createContentClient({ window: win });
  assert.equal((await client.listTools()).length, 6);
  assert.equal((await client.executeTool("get_page_info", {}, { expectReadOnly: true })).title, "Demo");
  await assert.rejects(client.executeTool("increment_counter", { amount: 2 }, { expectReadOnly: true }), /not read-only/);
  assert.equal(page.state.counter, 0);
  assert.deepEqual(await client.executeTool("increment_counter", { amount: 2 }), { ok: true, counter: 2 });
  assert.deepEqual(await client.executeTool("search_catalog", { query: "tent" }, { expectReadOnly: true }).then((r) => r.items.map((i) => i.id)), ["c-106"]);
  client.destroy();
});

/* ---------- the shared runtime against the polyfill ---------- */

function makeWindow(doc) {
  const listeners = new Set();
  const win = {
    document: doc,
    location: { origin: "http://127.0.0.1:8000" },
    navigator: {},
    addEventListener: (t, f) => { if (t === "message") listeners.add(f); },
    removeEventListener: (t, f) => { if (t === "message") listeners.delete(f); },
    postMessage(data) { queueMicrotask(() => { for (const f of [...listeners]) f({ data, source: win }); }); },
  };
  return win;
}

test("the shared page runtime and content client work with the polyfill's tools (the agent's path)", async () => {
  const { doc, api } = loadPolyfill({});
  const page = makePage();
  api.registerSampleTools(api.modelContext, page);
  const win = makeWindow(doc);
  const runtime = createPageRuntime({ window: win, document: doc });
  runtime.install();
  const changes = [];
  const client = createContentClient({ window: win, sendToBackground: (m) => changes.push(m.type) });

  const tools = await client.listTools();
  assert.equal(tools.length, 6);
  assert.deepEqual(tools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name), ["get_page_info", "list_notes", "search_catalog"]);
  assert.equal(tools.filter((t) => t.annotations.consequentialHint).length, 3);
  assert.ok(tools.every((t) => !("execute" in t)));

  assert.equal((await client.executeTool("get_page_info", {}, { expectReadOnly: true })).title, "Demo");
  await assert.rejects(client.executeTool("increment_counter", { amount: 2 }, { expectReadOnly: true }), /not read-only/);
  assert.equal(page.state.counter, 0); // refused: the page did not change
  assert.deepEqual(await client.executeTool("increment_counter", { amount: 2 }), { ok: true, counter: 2 });
  assert.equal(page.state.counter, 2);

  api.modelContext.notifyToolChange();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(changes, ["TOOLS_CHANGED"]);
  client.destroy();
});

test("a tool description with markup comes through as text, not as anything to run", async () => {
  const { doc, api } = loadPolyfill({});
  const evil = ' <b>bold?</b> <img src=x onerror="alert(1)">';
  api.registerSampleTools(api.modelContext, makePage(), { getDescriptionSuffix: () => evil });
  const win = makeWindow(doc);
  createPageRuntime({ window: win, document: doc }).install();
  const client = createContentClient({ window: win });
  const info = (await client.listTools()).find((t) => t.name === "get_page_info");
  assert.ok(info.description.includes('<img src=x onerror="alert(1)">'));
  client.destroy();
  assert.match(read("public/js/agent-demo.js"), /textContent/);
  assert.ok(!/innerHTML/.test(read("public/js/agent-demo.js") + read("public/js/reader-demo.js") + read("public/js/webmcp-polyfill.js")));
});

/* ---------- the demo page script, run against a small fake page ---------- */

import { FakeDocument, FakeElement } from "./dom-fake.mjs";

function runAgentDemo() {
  const doc = new FakeDocument();
  const els = {};
  for (const id of ["counter", "notes", "theme-name", "call-log", "api-status", "markup-toggle", "manual-increment", "manual-reset"]) {
    els[id] = doc.createElement(id === "markup-toggle" ? "input" : "div");
    els[id].id = id;
  }
  const proto = FakeElement.prototype;
  proto.insertBefore ??= function (node, ref) {
    node.remove?.();
    node.parentNode = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(node); else this.children.splice(i, 0, node);
    return node;
  };
  proto.removeChild ??= function (node) { node.remove(); return node; };
  doc.getElementById = (id) => els[id];
  const win = { addEventListener() {}, removeEventListener() {} };
  const g = { document: doc, window: win, location: { href: "http://127.0.0.1:8000/agent-demo.html" } };
  Object.defineProperty(doc, "title", { value: "Agent demo", configurable: true });
  const polyfill = read("public/js/webmcp-polyfill.js");
  const script = read("public/js/agent-demo.js");
  new Function("document", "window", "location", `${polyfill}\n${script}`)(doc, win, g.location);
  return { doc, els, api: win.aiNeevDemo };
}

test("agent-demo.js shows state with textContent and connects the six tools to the page", async () => {
  const { doc, els, api } = runAgentDemo();
  assert.match(els["api-status"].textContent, /6 tools registered: get_page_info, list_notes, search_catalog, append_note, set_theme, increment_counter/);
  assert.equal(els.counter.textContent, "0");
  assert.equal(els.notes.textContent, "No notes yet.");
  const t = Object.fromEntries((await api.modelContext.getTools()).map((x) => [x.name, x]));
  await t.increment_counter.execute({ amount: 3 });
  assert.equal(els.counter.textContent, "3");
  await t.append_note.execute({ text: '<img src=x onerror="alert(1)">' });
  assert.equal(els.notes.children.length, 1);
  assert.ok(els.notes.children[0].textContent.startsWith('<img src=x onerror="alert(1)">'));
  assert.equal(findLi(els.notes, "IMG"), 0);
  await t.set_theme.execute({ theme: "dark" });
  assert.equal(els["theme-name"].textContent, "dark");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "dark");
  assert.equal(els["call-log"].children.length, 3);
  assert.match(els["call-log"].children[0].textContent, /set_theme/); // newest first
  els["manual-reset"].fire("click");
  assert.equal(els.counter.textContent, "0");
  assert.equal(doc.documentElement.getAttribute("data-theme"), "light");
});

function findLi(root, tag) {
  let n = 0;
  (function walk(node) { if (node.tagName === tag) n++; node.children.forEach(walk); })(root);
  return n;
}

test("the markup toggle changes a tool description and announces the change", async () => {
  const { els, api } = runAgentDemo();
  let events = 0;
  api.modelContext.addEventListener("toolchange", () => events++);
  els["markup-toggle"].checked = true;
  els["markup-toggle"].fire("change", { target: els["markup-toggle"] });
  assert.equal(events, 1);
  const info = (await api.modelContext.getTools()).find((x) => x.name === "get_page_info");
  assert.ok(info.description.includes("<img src=x"));
  els["markup-toggle"].checked = false;
  els["markup-toggle"].fire("change", { target: els["markup-toggle"] });
  assert.ok(!(await api.modelContext.getTools()).find((x) => x.name === "get_page_info").description.includes("<img"));
});
