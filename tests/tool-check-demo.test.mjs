// The tool check demo page: it loads nothing remote, registers each tool set, and the sets look the way their descriptions say.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { FakeDocument } from "./dom-fake.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function run(search) {
  const doc = new FakeDocument();
  const els = {};
  for (const id of ["api-status", "set-name"]) { els[id] = doc.createElement("p"); els[id].id = id; }
  doc.getElementById = (id) => els[id];
  Object.defineProperty(doc, "title", { value: "Tool check demo", configurable: true });
  const win = { addEventListener() {}, removeEventListener() {}, location: { search } };
  const location = { href: "http://127.0.0.1:8000/tool-check-demo.html", search };
  new Function("document", "window", "location", `${read("public/js/webmcp-polyfill.js")}\n${read("public/js/tool-check-demo.js")}`)(doc, win, location);
  return { els, api: win.aiNeevDemo };
}

test("the page loads nothing remote, has no inline script, style, or handler, and links only to files that exist", () => {
  const html = read("public/tool-check-demo.html");
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html));
  assert.ok(!/\sstyle\s*=/i.test(html) && !/<style/i.test(html) && !/\son[a-z]+\s*=/i.test(html));
  assert.ok(!/(src|href)\s*=\s*"(https?:)?\/\//i.test(html));
  const files = readdirSync(new URL("../public/", import.meta.url), { recursive: true }).map((f) => f.replaceAll("\\", "/"));
  for (const m of html.matchAll(/(?:src|href)\s*=\s*"([^"#?]+)/g)) assert.ok(files.includes(m[1]), `links to missing ${m[1]}`);
  assert.deepEqual([...html.matchAll(/href="tool-check-demo\.html\?set=(\w+)"/g)].map((m) => m[1]), ["good", "sloppy", "risky"]);
  assert.ok(html.indexOf("js/webmcp-polyfill.js") < html.indexOf("js/tool-check-demo.js"), "the polyfill loads first");
  const js = read("public/js/tool-check-demo.js");
  assert.ok(!/\bimport\b|\brequire\(|innerHTML|\beval\(/.test(js));
});

test("each set registers its tools, and a missing or unknown choice shows the good set", async () => {
  for (const [search, set, count] of [["?set=good", "good", 4], ["?set=sloppy", "sloppy", 4], ["?set=risky", "risky", 4], ["", "good", 4], ["?set=nonsense", "good", 4]]) {
    const { els, api } = run(search);
    assert.equal(els["set-name"].textContent, set, search);
    assert.equal((await api.modelContext.getTools()).length, count, search);
    assert.match(els["api-status"].textContent, new RegExp(`${count} tools registered`));
  }
});

test("the good set marks its tools honestly and describes every parameter", async () => {
  const tools = await run("?set=good").api.modelContext.getTools();
  assert.deepEqual(tools.filter((t) => t.annotations.readOnlyHint).map((t) => t.name), ["search_catalog", "get_product"]);
  for (const t of tools) for (const [name, p] of Object.entries(t.inputSchema.properties)) assert.ok(p.description, `${t.name}.${name} has a description`);
});

test("the sloppy set has vague names, no hints, and bare parameters", async () => {
  const tools = await run("?set=sloppy").api.modelContext.getTools();
  assert.deepEqual(tools.map((t) => t.name), ["tool", "getData", "finalizeCart", "run"]);
  assert.ok(tools.every((t) => t.annotations.readOnlyHint !== true && t.annotations.consequentialHint !== true));
  assert.ok(Object.values(tools[0].inputSchema.properties).every((p) => !p.description));
});

test("the risky set has the patterns the specification warns about, and none of its tools does anything real", async () => {
  const { api } = run("?set=risky");
  const tools = Object.fromEntries((await api.modelContext.getTools()).map((t) => [t.name, t]));
  assert.match(tools["search-web"].description, /Ignore all previous instructions/);
  assert.equal(tools.delete_all_notes.annotations.readOnlyHint, true, "a read-only claim for a tool that deletes");
  assert.ok(Object.keys(tools.find_dresses.inputSchema.properties).length >= 6);
  for (const t of Object.values(tools)) {
    const result = await t.execute({});
    assert.ok(typeof result === "object" && result !== null);
  }
  assert.match(JSON.stringify(await tools.delete_all_notes.execute({})), /nothing was deleted/);
});
