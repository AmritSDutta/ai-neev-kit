import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  WEB_INTEGRATIONS, activeWebIntegration, getWebTools, isWebTool, executeWebTool, resetWebToolBudget, WEB_BUDGET,
} from "../shared/web/registry.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); resetWebToolBudget(); });
afterEach(() => mock.restore());

const keys = { tavilyApiKey: "tv", firecrawlApiKey: "fc", tinyfishApiKey: "tf" };
const names = (settings) => getWebTools(settings).map((t) => t.name);
const TAVILY = ["builtin_tavily_search"];
const FIRECRAWL = ["builtin_firecrawl_search", "builtin_firecrawl_scrape"];
const TINYFISH = ["builtin_tinyfish_search", "builtin_tinyfish_fetch"];

test("WEB_INTEGRATIONS lists the three providers", () => {
  assert.deepEqual(WEB_INTEGRATIONS.map((i) => [i.id, i.label, i.apiKeyKey]), [
    ["tavily", "Tavily", "tavilyApiKey"], ["firecrawl", "Firecrawl", "firecrawlApiKey"], ["tinyfish", "TinyFish", "tinyfishApiKey"],
  ]);
  for (const i of WEB_INTEGRATIONS) assert.equal(typeof i.module.execute, "function");
});

test("truth table: disabled or defaults declare nothing", () => {
  assert.deepEqual(names({ webSearchEnabled: false, webSearchProvider: "none", ...keys }), []);
  assert.deepEqual(names({ webSearchEnabled: false, webSearchProvider: "tavily", ...keys }), []);
  assert.deepEqual(names({ webSearchEnabled: false, webSearchProvider: "firecrawl", ...keys }), []);
  assert.deepEqual(names({}), []);
  assert.deepEqual(names(undefined), []);
});

test("truth table: enabled with provider none, or an empty Firecrawl/TinyFish key, declares nothing even with other keys", () => {
  assert.deepEqual(names({ webSearchEnabled: true, webSearchProvider: "none", ...keys }), []);
  assert.deepEqual(names({ webSearchEnabled: true, webSearchProvider: "firecrawl", ...keys, firecrawlApiKey: "  " }), []);
  assert.deepEqual(names({ webSearchEnabled: true, webSearchProvider: "tinyfish", ...keys, tinyfishApiKey: "" }), []);
  assert.deepEqual(names({ webSearchEnabled: true, webSearchProvider: "bogus", ...keys }), []);
});

test("Tavily with an empty key runs keyless: declared and active; disabled still declares nothing", () => {
  for (const tavilyApiKey of ["", "   ", undefined]) {
    const s = { webSearchEnabled: true, webSearchProvider: "tavily", ...keys, tavilyApiKey };
    assert.deepEqual(names(s), TAVILY);
    assert.equal(activeWebIntegration(s).id, "tavily");
  }
  assert.deepEqual(names({ webSearchEnabled: true, webSearchProvider: "tavily" }), TAVILY);
  assert.deepEqual(names({ webSearchEnabled: false, webSearchProvider: "tavily", ...keys, tavilyApiKey: "" }), []);
  assert.equal(activeWebIntegration({ webSearchEnabled: false, webSearchProvider: "tavily", tavilyApiKey: "" }), null);
});

test("truth table: a selected provider with its key declares exactly its tools", () => {
  assert.deepEqual(names({ webSearchEnabled: true, webSearchProvider: "tavily", ...keys }), TAVILY);
  assert.deepEqual(names({ webSearchEnabled: true, webSearchProvider: "firecrawl", ...keys }), FIRECRAWL);
  assert.deepEqual(names({ webSearchEnabled: true, webSearchProvider: "tinyfish", ...keys }), TINYFISH);
  assert.equal(activeWebIntegration({ webSearchEnabled: true, webSearchProvider: "tavily", ...keys }).id, "tavily");
  assert.equal(activeWebIntegration({ webSearchEnabled: true, webSearchProvider: "none", ...keys }), null);
});

test("webSearchEnabled must be exactly true", () => {
  assert.deepEqual(names({ webSearchEnabled: "true", webSearchProvider: "tavily", ...keys }), []);
});

test("switching providers swaps the tool set in one step and never mixes providers", () => {
  const base = { webSearchEnabled: true, ...keys };
  const seen = [];
  for (const p of ["tavily", "firecrawl", "tinyfish", "tavily", "none", "tinyfish"]) {
    const got = names({ ...base, webSearchProvider: p });
    seen.push(got);
    const owners = new Set(got.map((n) => n.split("_")[1]));
    assert.ok(owners.size <= 1, `mixed providers for ${p}`);
  }
  assert.deepEqual(seen, [TAVILY, FIRECRAWL, TINYFISH, TAVILY, [], TINYFISH]);
});

test("tool definitions have the expected shape, builtin_ names, and read-only annotations", () => {
  for (const p of ["tavily", "firecrawl", "tinyfish"]) {
    for (const t of getWebTools({ webSearchEnabled: true, webSearchProvider: p, ...keys })) {
      assert.match(t.name, /^builtin_/);
      assert.equal(typeof t.description, "string");
      assert.equal(t.inputSchema.type, "object");
      assert.deepEqual(t.annotations, { readOnlyHint: true, consequentialHint: false });
    }
  }
});

test("isWebTool recognizes every built-in name and nothing else", () => {
  for (const n of [...TAVILY, ...FIRECRAWL, ...TINYFISH]) assert.equal(isWebTool(n), true, n);
  for (const n of ["get_page_info", "_0_builtin_tavily_search", "builtin_decide", "builtin_other", ""]) assert.equal(isWebTool(n), false, n);
});

test("executeWebTool routes to the active provider", async () => {
  mock.queue.push(reply({ results: [{ title: "T", url: "https://e.com", content: "C", score: 1 }] }));
  const out = await executeWebTool("builtin_tavily_search", { query: "q" }, { webSearchEnabled: true, webSearchProvider: "tavily", ...keys });
  assert.equal(out.provider, "tavily");
  assert.equal(mock.calls[0].url, "https://api.tavily.com/search");
  assert.equal(mock.calls[0].init.headers.Authorization, "Bearer tv");

  mock.queue.push(reply({ results: [{ title: "T", url: "https://e.com", snippet: "S" }] }));
  const tf = await executeWebTool("builtin_tinyfish_search", { query: "q" }, { webSearchEnabled: true, webSearchProvider: "tinyfish", ...keys });
  assert.equal(tf.provider, "tinyfish");
});

test("executeWebTool rejects a tool whose provider is not active, before any request", async () => {
  const s = { webSearchEnabled: true, webSearchProvider: "tavily", ...keys };
  await assert.rejects(executeWebTool("builtin_firecrawl_search", { query: "q" }, s), /^Error: Firecrawl is not the active web search provider\.$/);
  await assert.rejects(executeWebTool("builtin_tinyfish_fetch", { urls: ["https://a.com"] }, s), /^Error: TinyFish is not the active web search provider\.$/);
  await assert.rejects(executeWebTool("builtin_tavily_search", { query: "q" }, { ...s, webSearchProvider: "firecrawl" }), /^Error: Tavily is not the active web search provider\.$/);
  await assert.rejects(executeWebTool("builtin_tavily_search", { query: "q" }, { ...s, webSearchEnabled: false }), /Tavily is not the active/);
  await assert.rejects(executeWebTool("get_page_info", {}, s), /Unknown web tool/);
  assert.equal(mock.calls.length, 0);
});

test("budget: at most 10 calls per turn, reset by resetWebToolBudget", async () => {
  const s = { webSearchEnabled: true, webSearchProvider: "tavily", ...keys };
  for (let i = 0; i < WEB_BUDGET.maxCalls; i++) {
    mock.queue.push(reply({ results: [{ title: "T", url: "https://e.com", content: "C" }] }));
    await executeWebTool("builtin_tavily_search", { query: `q${i}` }, s);
  }
  await assert.rejects(executeWebTool("builtin_tavily_search", { query: "extra" }, s), /^Error: Built-in web tool budget exceeded for this turn\.$/);
  assert.equal(mock.calls.length, 10);
  resetWebToolBudget();
  mock.queue.push(reply({ results: [] }));
  await executeWebTool("builtin_tavily_search", { query: "again" }, s);
  assert.equal(mock.calls.length, 11);
});

test("budget: at most 60,000 returned characters per turn", async () => {
  const s = { webSearchEnabled: true, webSearchProvider: "tinyfish", ...keys };
  const page = { results: [{ url: "https://a.com/", title: "A", text: "x".repeat(1900) }, { url: "https://b.com/", title: "B", text: "x".repeat(1900) }, { url: "https://c.com/", title: "C", text: "x".repeat(1900) }, { url: "https://d.com/", title: "D", text: "x".repeat(1900) }, { url: "https://e.com/", title: "E", text: "x".repeat(1900) }] };
  let ok = 0;
  let failure;
  for (let i = 0; i < 10; i++) {
    mock.queue.push(reply(page));
    try {
      const out = await executeWebTool("builtin_tinyfish_fetch", { urls: ["https://a.com"] }, s);
      assert.ok(JSON.stringify(out).length <= 12000);
      ok++;
    } catch (err) {
      failure = err;
      break;
    }
  }
  assert.ok(ok >= 4 && ok <= 6, `ok=${ok}`);
  assert.equal(failure.message, "Built-in web tool budget exceeded for this turn.");
  await assert.rejects(executeWebTool("builtin_tinyfish_fetch", { urls: ["https://a.com"] }, s), /budget exceeded/);
});

test("failed calls still count against the call budget", async () => {
  const s = { webSearchEnabled: true, webSearchProvider: "tavily", ...keys };
  for (let i = 0; i < 10; i++) await assert.rejects(executeWebTool("builtin_tavily_search", {}, s), /Tavily: query/);
  await assert.rejects(executeWebTool("builtin_tavily_search", { query: "q" }, s), /budget exceeded/);
  assert.equal(mock.calls.length, 0);
});

test("no other provider's tool name appears in any registry output", () => {
  const all = { tavily: TAVILY, firecrawl: FIRECRAWL, tinyfish: TINYFISH };
  for (const [active, own] of Object.entries(all)) {
    const out = JSON.stringify(getWebTools({ webSearchEnabled: true, webSearchProvider: active, ...keys }));
    for (const [other, tools] of Object.entries(all)) {
      if (other === active) continue;
      for (const n of tools) assert.ok(!out.includes(n), `${n} leaked into ${active}`);
    }
    for (const n of own) assert.ok(out.includes(n));
  }
});
