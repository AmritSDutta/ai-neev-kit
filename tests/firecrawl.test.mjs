import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { datedQuery } from "../shared/llm/date-suffix.js";
import { module as firecrawl } from "../shared/web/firecrawl.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); });
afterEach(() => mock.restore());

const settings = { firecrawlApiKey: "FC-KEY", maxWebResults: 5 };
const web = (n) => ({ success: true, data: { web: Array.from({ length: n }, (_, i) => ({ title: `T${i}`, url: `https://e.com/${i}`, description: `D${i}`, markdown: `# M${i}` })) } });

test("tool definitions", () => {
  const tools = firecrawl.listTools(settings);
  assert.deepEqual(tools.map((t) => t.name), ["builtin_firecrawl_search", "builtin_firecrawl_scrape"]);
  for (const t of tools) {
    assert.deepEqual(t.annotations, { readOnlyHint: true, consequentialHint: false });
    assert.match(t.description, /untrusted/);
  }
  assert.deepEqual(tools[0].inputSchema.required, ["query"]);
  assert.deepEqual(tools[1].inputSchema.required, ["url"]);
});

test("search request without content", async () => {
  mock.queue.push(reply(web(2)));
  await firecrawl.execute("builtin_firecrawl_search", { query: "cats", limit: 4 }, settings);
  const [c] = mock.calls;
  assert.equal(c.url, "https://api.firecrawl.dev/v2/search");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers.Authorization, "Bearer FC-KEY");
  assert.deepEqual(c.body, { query: datedQuery("cats"), limit: 4, sources: [{ type: "web" }] });
});

test("search request with include_content adds scrapeOptions", async () => {
  mock.queue.push(reply(web(1)));
  await firecrawl.execute("builtin_firecrawl_search", { query: "cats", include_content: true }, { ...settings, maxWebResults: 3 });
  assert.deepEqual(mock.calls[0].body, {
    query: datedQuery("cats"), limit: 3, sources: [{ type: "web" }], scrapeOptions: { formats: [{ type: "markdown" }] },
  });
});

test("search normalizes description to snippet and markdown to content only when requested", async () => {
  mock.queue.push(reply(web(2)), reply(web(2)));
  const plain = await firecrawl.execute("builtin_firecrawl_search", { query: "q" }, settings);
  assert.deepEqual(plain, {
    provider: "firecrawl", query: "q",
    results: [{ title: "T0", url: "https://e.com/0", snippet: "D0" }, { title: "T1", url: "https://e.com/1", snippet: "D1" }],
  });
  const full = await firecrawl.execute("builtin_firecrawl_search", { query: "q", include_content: true }, settings);
  assert.equal(full.results[0].content, "# M0");
});

test("search caps count and content length", async () => {
  const data = web(15);
  data.data.web[0].markdown = "m".repeat(9000);
  mock.queue.push(reply(data));
  const out = await firecrawl.execute("builtin_firecrawl_search", { query: "q", limit: 10, include_content: true }, settings);
  assert.equal(out.results.length <= 10, true);
  assert.equal(out.results[0].content.length, 2000);
  assert.ok(JSON.stringify(out).length <= 12000);
});

test("scrape request and response", async () => {
  mock.queue.push(reply({ success: true, data: { markdown: "# Page", metadata: { title: "My page" } } }));
  const out = await firecrawl.execute("builtin_firecrawl_scrape", { url: "https://example.com/a" }, settings);
  const [c] = mock.calls;
  assert.equal(c.url, "https://api.firecrawl.dev/v2/scrape");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers.Authorization, "Bearer FC-KEY");
  assert.deepEqual(c.body, { url: "https://example.com/a", formats: [{ type: "markdown" }] });
  assert.deepEqual(out, { provider: "firecrawl", url: "https://example.com/a", title: "My page", content: "# Page" });
});

test("scrape falls back to data.content and caps the result at 12,000 characters", async () => {
  mock.queue.push(reply({ data: { content: "c".repeat(40000), title: "T" } }));
  const out = await firecrawl.execute("builtin_firecrawl_scrape", { url: "https://example.com" }, settings);
  assert.equal(out.title, "T");
  assert.ok(JSON.stringify(out).length <= 12000);
  assert.ok(out.content.endsWith(" …[truncated]"));
});

test("scrape uses a 60 second timeout and search 30 seconds", async () => {
  const seen = [];
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => { seen.push(ms); return realSetTimeout(fn, ms, ...rest); };
  try {
    mock.queue.push(reply({ data: { markdown: "x" } }), reply(web(1)));
    await firecrawl.execute("builtin_firecrawl_scrape", { url: "https://example.com" }, settings);
    await firecrawl.execute("builtin_firecrawl_search", { query: "q" }, settings);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
  assert.deepEqual(seen.filter((ms) => ms >= 1000), [60000, 30000]);
});

test("scrape rejects unsafe URLs before any request", async () => {
  for (const url of ["http://localhost/", "http://127.0.0.1/", "http://10.0.0.1/", "http://169.254.169.254/", "ftp://example.com", "file:///etc/passwd", "https://u:p@example.com", ""]) {
    await assert.rejects(firecrawl.execute("builtin_firecrawl_scrape", { url }, settings), /^Error: Firecrawl: /, url);
  }
  assert.equal(mock.calls.length, 0);
});

test("argument validation and unconfigured key", async () => {
  for (const args of [{}, { query: "q", limit: 0 }, { query: "q", limit: 11 }, { query: "q", include_content: "yes" }]) {
    await assert.rejects(firecrawl.execute("builtin_firecrawl_search", args, settings), /^Error: Firecrawl: /);
  }
  await assert.rejects(firecrawl.execute("builtin_firecrawl_search", { query: "q" }, { firecrawlApiKey: "" }), /not configured/);
  assert.equal(mock.calls.length, 0);
});

test("errors start with the provider name, cut the reason at a word, and redact the key", async () => {
  mock.queue.push(reply(`bad FC-KEY ${"e".repeat(400)}`, { status: 402, statusText: "Payment Required" }));
  await assert.rejects(firecrawl.execute("builtin_firecrawl_search", { query: "q" }, settings), (err) => {
    assert.match(err.message, /^Firecrawl returned an error \(HTTP 402\)\. bad \[redacted\] e+…$/);
    assert.ok(err.message.length < 260);
    assert.equal(err.status, 402);
    return true;
  });
});

test("retries once on 503 and times out", async () => {
  mock.queue.push(reply("x", { status: 503, statusText: "Unavailable" }), reply(web(1)));
  assert.equal((await firecrawl.execute("builtin_firecrawl_search", { query: "q" }, settings)).results.length, 1);
  assert.equal(mock.calls.length, 2);
  const { webHttp } = await import("../shared/web/http.js");
  webHttp.timeoutMs = 20;
  mock.queue.push((url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" })))));
  await assert.rejects(firecrawl.execute("builtin_firecrawl_search", { query: "q" }, settings), /Firecrawl request timed out/);
});

test("testConnection", async () => {
  assert.equal((await firecrawl.testConnection({ firecrawlApiKey: "" })).ok, false);
  mock.queue.push(reply(web(1)));
  const ok = await firecrawl.testConnection(settings);
  assert.equal(ok.ok, true);
  assert.equal(mock.calls.at(-1).body.limit, 1);
});
