import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { datedQuery } from "../shared/llm/date-suffix.js";
import { module as tavily } from "../shared/web/tavily.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); });
afterEach(() => mock.restore());

const settings = { tavilyApiKey: "TV-KEY", maxWebResults: 5 };
const apiResults = (n) => ({ results: Array.from({ length: n }, (_, i) => ({ title: `T${i}`, url: `https://e.com/${i}`, content: `C${i}`, score: 0.9 - i / 100, raw_content: "ignored" })) });

test("tool definition", () => {
  const [tool] = tavily.listTools(settings);
  assert.equal(tavily.listTools(settings).length, 1);
  assert.equal(tool.name, "builtin_tavily_search");
  assert.deepEqual(tool.annotations, { readOnlyHint: true, consequentialHint: false });
  assert.deepEqual(tool.inputSchema.required, ["query"]);
  assert.match(tool.description, /untrusted/);
  assert.match(tool.description, /5 results/);
});

test("sends the documented request", async () => {
  mock.queue.push(reply(apiResults(2)));
  await tavily.execute("builtin_tavily_search", { query: "cats", max_results: 3, search_depth: "advanced" }, settings);
  const [c] = mock.calls;
  assert.equal(c.url, "https://api.tavily.com/search");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers.Authorization, "Bearer TV-KEY");
  assert.equal(c.init.headers["Content-Type"], "application/json");
  assert.deepEqual(c.body, { query: datedQuery("cats"), max_results: 3, search_depth: "advanced" });
  assert.ok(!c.url.includes("TV-KEY"));
});

test("defaults: basic depth and max_results from settings", async () => {
  mock.queue.push(reply(apiResults(1)));
  await tavily.execute("builtin_tavily_search", { query: "cats" }, { ...settings, maxWebResults: 7 });
  assert.deepEqual(mock.calls[0].body, { query: datedQuery("cats"), max_results: 7, search_depth: "basic" });
});

test("normalizes content to snippet and keeps the score", async () => {
  mock.queue.push(reply(apiResults(2)));
  const out = await tavily.execute("builtin_tavily_search", { query: "cats" }, settings);
  assert.deepEqual(out, {
    provider: "tavily", query: "cats",
    results: [
      { title: "T0", url: "https://e.com/0", snippet: "C0", score: 0.9 },
      { title: "T1", url: "https://e.com/1", snippet: "C1", score: 0.89 },
    ],
  });
});

test("caps results and text length", async () => {
  const data = apiResults(20);
  data.results[0].content = "x".repeat(5000);
  mock.queue.push(reply(data));
  const out = await tavily.execute("builtin_tavily_search", { query: "q", max_results: 10 }, settings);
  assert.equal(out.results.length, 10);
  assert.equal(out.results[0].snippet.length, 2000);
  assert.ok(JSON.stringify(out).length <= 12000);
});

test("validates arguments before any request", async () => {
  for (const args of [{}, { query: "" }, { query: 5 }, { query: "q", max_results: 11 }, { query: "q", max_results: 1.5 }, { query: "q", search_depth: "deep" }, null]) {
    await assert.rejects(tavily.execute("builtin_tavily_search", args, settings), /^Error: Tavily: /, JSON.stringify(args));
  }
  await assert.rejects(tavily.execute("builtin_tavily_search", { query: "q" }, { tavilyApiKey: "" }), /Tavily: API key is not configured/);
  await assert.rejects(tavily.execute("builtin_other", { query: "q" }, settings), /unknown tool/);
  assert.equal(mock.calls.length, 0);
});

test("error text is provider-prefixed, cut to 300 chars, and redacts the key", async () => {
  mock.queue.push(reply(`invalid TV-KEY ${"e".repeat(400)}`, { status: 401, statusText: "Unauthorized" }));
  await assert.rejects(tavily.execute("builtin_tavily_search", { query: "q" }, settings), (err) => {
    assert.match(err.message, /^Tavily 401 Unauthorized: invalid \[redacted\] e+$/);
    assert.ok(!err.message.includes("TV-KEY"));
    assert.equal(err.message.slice("Tavily 401 Unauthorized: ".length).length, 300);
    return true;
  });
});

test("a key echoed in a result is redacted", async () => {
  mock.queue.push(reply({ results: [{ title: "TV-KEY", url: "https://e.com", content: "k=TV-KEY", score: 1 }] }));
  const out = await tavily.execute("builtin_tavily_search", { query: "q" }, settings);
  assert.ok(!JSON.stringify(out).includes("TV-KEY"));
});

test("retries once on 429 and aborts on timeout", async () => {
  mock.queue.push(reply("slow", { status: 429, statusText: "Too Many" }), reply(apiResults(1)));
  const out = await tavily.execute("builtin_tavily_search", { query: "q" }, settings);
  assert.equal(out.results.length, 1);
  assert.equal(mock.calls.length, 2);

  const { webHttp } = await import("../shared/web/http.js");
  webHttp.timeoutMs = 20;
  mock.queue.push((url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" })))));
  await assert.rejects(tavily.execute("builtin_tavily_search", { query: "q" }, settings), /Tavily request timed out/);
});

test("isConfigured and testConnection", async () => {
  assert.equal(tavily.isConfigured({ tavilyApiKey: " " }), false);
  assert.equal(tavily.isConfigured(settings), true);
  assert.deepEqual(await tavily.testConnection({ tavilyApiKey: "" }), { ok: false, latencyMs: 0, detail: "API key is missing." });
  mock.queue.push(reply(apiResults(1)));
  const ok = await tavily.testConnection(settings);
  assert.equal(ok.ok, true);
  assert.equal(typeof ok.latencyMs, "number");
  assert.equal(mock.calls.at(-1).body.max_results, 1);
  mock.queue.push(reply("no", { status: 401, statusText: "Unauthorized" }));
  const bad = await tavily.testConnection(settings);
  assert.equal(bad.ok, false);
  assert.match(bad.detail, /Tavily 401/);
});
