import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { datedQuery } from "../shared/llm/date-suffix.js";
import { module as tinyfish } from "../shared/web/tinyfish.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); });
afterEach(() => mock.restore());

const settings = { tinyfishApiKey: "TF-KEY", maxWebResults: 5 };
const found = (n) => ({ results: Array.from({ length: n }, (_, i) => ({ title: `T${i}`, url: `https://e.com/${i}`, snippet: `S${i}`, site_name: "e.com", position: i + 1 })) });

test("tool definitions", () => {
  const tools = tinyfish.listTools(settings);
  assert.deepEqual(tools.map((t) => t.name), ["builtin_tinyfish_search", "builtin_tinyfish_fetch"]);
  for (const t of tools) {
    assert.deepEqual(t.annotations, { readOnlyHint: true, consequentialHint: false });
    assert.match(t.description, /untrusted/);
  }
  assert.equal(tools[1].inputSchema.properties.urls.maxItems, 5);
});

test("search request: GET, encoded query, key in X-API-Key only", async () => {
  mock.queue.push(reply(found(2)));
  await tinyfish.execute("builtin_tinyfish_search", { query: "cats & dogs", domain_type: "news" }, settings);
  const [c] = mock.calls;
  assert.equal(c.init.method, "GET");
  const url = new URL(c.url);
  assert.equal(url.origin, "https://api.search.tinyfish.ai");
  assert.equal(url.searchParams.get("query"), datedQuery("cats & dogs"));
  assert.equal(url.searchParams.get("domain_type"), "news");
  assert.ok(c.url.includes("cats+%26+dogs") || c.url.includes("cats%20%26%20dogs"));
  assert.equal(c.init.headers["X-API-Key"], "TF-KEY");
  assert.ok(!c.url.includes("TF-KEY"));
  assert.equal(c.init.body, undefined);
});

test("search omits domain_type when not given", async () => {
  mock.queue.push(reply(found(1)));
  await tinyfish.execute("builtin_tinyfish_search", { query: "q" }, settings);
  assert.equal(new URL(mock.calls[0].url).searchParams.has("domain_type"), false);
});

test("search normalizes results and applies maxWebResults", async () => {
  mock.queue.push(reply(found(9)));
  const out = await tinyfish.execute("builtin_tinyfish_search", { query: "q" }, { ...settings, maxWebResults: 3 });
  assert.equal(out.provider, "tinyfish");
  assert.equal(out.query, "q");
  assert.deepEqual(out.results[0], { title: "T0", url: "https://e.com/0", snippet: "S0" });
  assert.equal(out.results.length, 3);
});

test("search validation", async () => {
  for (const args of [{}, { query: "q", domain_type: "images" }]) {
    await assert.rejects(tinyfish.execute("builtin_tinyfish_search", args, settings), /^Error: TinyFish: /);
  }
  assert.equal(mock.calls.length, 0);
});

test("fetch request and normalization (text becomes content)", async () => {
  mock.queue.push(reply({ results: [{ url: "https://a.com/", title: "A", text: "hello" }, { url: "https://b.com/", title: "B", text: "x".repeat(5000) }] }));
  const out = await tinyfish.execute("builtin_tinyfish_fetch", { urls: ["https://a.com", "https://b.com"], format: "html" }, settings);
  const [c] = mock.calls;
  assert.equal(c.url, "https://api.fetch.tinyfish.ai");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers["X-API-Key"], "TF-KEY");
  assert.equal(c.init.headers["Content-Type"], "application/json");
  assert.deepEqual(c.body, { urls: ["https://a.com/", "https://b.com/"], format: "html" });
  assert.equal(out.provider, "tinyfish");
  assert.deepEqual(out.results[0], { title: "A", url: "https://a.com/", content: "hello" });
  assert.equal(out.results[1].content.length, 2000);
  assert.equal("errors" in out, false);
  assert.ok(JSON.stringify(out).length <= 12000);
});

test("fetch defaults to markdown", async () => {
  mock.queue.push(reply({ results: [] }));
  await tinyfish.execute("builtin_tinyfish_fetch", { urls: ["https://a.com"] }, settings);
  assert.equal(mock.calls[0].body.format, "markdown");
});

test("fetch returns per-URL errors in the result instead of throwing", async () => {
  mock.queue.push(reply({
    results: [{ url: "https://a.com/", title: "A", text: "ok" }],
    errors: [{ url: "https://b.com/", error: "timeout" }, { url: "https://c.com/", error: "x".repeat(900) }],
  }));
  const out = await tinyfish.execute("builtin_tinyfish_fetch", { urls: ["https://a.com", "https://b.com", "https://c.com"] }, settings);
  assert.equal(out.results.length, 1);
  assert.equal(out.errors.length, 2);
  assert.deepEqual(out.errors[0], { url: "https://b.com/", error: "timeout" });
  assert.equal(out.errors[1].error.length, 300);
});

test("fetch validates URL count and rejects unsafe URLs before any request", async () => {
  const bad = [
    { urls: [] }, { urls: ["https://a.com", "https://b.com", "https://c.com", "https://d.com", "https://e.com", "https://f.com"] },
    { urls: "https://a.com" }, { urls: ["http://localhost/"] }, { urls: ["https://a.com", "http://192.168.0.1/"] },
    { urls: ["file:///etc/passwd"] }, { urls: ["https://a.com"], format: "pdf" },
  ];
  for (const args of bad) await assert.rejects(tinyfish.execute("builtin_tinyfish_fetch", args, settings), /^Error: TinyFish: /, JSON.stringify(args));
  assert.equal(mock.calls.length, 0);
});

test("errors start with the provider, cut the reason, and redact the key; retry once on 429", async () => {
  mock.queue.push(reply(`nope TF-KEY ${"e".repeat(400)}`, { status: 403, statusText: "Forbidden" }));
  await assert.rejects(tinyfish.execute("builtin_tinyfish_search", { query: "q" }, settings), (err) => {
    assert.match(err.message, /^TinyFish refused access \(HTTP 403\)\. nope \[redacted\] e+… Check the key and its permissions in Settings\.$/);
    assert.ok(err.message.length < 320);
    return true;
  });
  mock.calls.length = 0;
  mock.queue.push(reply("slow", { status: 429, statusText: "Too Many" }), reply(found(1)));
  assert.equal((await tinyfish.execute("builtin_tinyfish_search", { query: "q" }, settings)).results.length, 1);
  assert.equal(mock.calls.length, 2);
});

test("timeout aborts", async () => {
  const { webHttp } = await import("../shared/web/http.js");
  webHttp.timeoutMs = 20;
  mock.queue.push((url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" })))));
  await assert.rejects(tinyfish.execute("builtin_tinyfish_search", { query: "q" }, settings), /TinyFish request timed out/);
});

test("testConnection", async () => {
  assert.equal((await tinyfish.testConnection({ tinyfishApiKey: "" })).ok, false);
  mock.queue.push(reply(found(1)));
  assert.equal((await tinyfish.testConnection(settings)).ok, true);
});
