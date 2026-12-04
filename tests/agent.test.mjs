import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONTENT_TARGET, createBridgeHandler } from "../agent/bridge.js";
import { listFrameTools, frameOrigins, executeInFrame, makeFrameApi, FrameScanError, SCAN_MESSAGES, FRAME_PROBE, MAX_FRAMES, MAX_TOOLS_PER_FRAME } from "../agent/frames.js";
import { createTabSession, MAX_HISTORY_ENTRIES } from "../agent/tab-session.js";
import { createGuard, APPROVAL_TIMEOUT_MS } from "../agent/guard.js";
import {
  llmNameFor, withFrameName, nameOf, buildTools, buildToolsWithReport, PAGE_TOOL_LIMITS, BUILTIN_TOOL_LIMITS, routeTool, executeRouted, buildSystemInstruction, toolBadges,
  collectPageTools, topOrigin, visiblePageTools, badgeText,
} from "../agent/tools.js";
import { renderToolList } from "../agent/tool-list.js";
import { createAgentStore, AGENT_DEFAULTS } from "../agent/store.js";
import { createVault } from "../shared/data/crypto.js";
import { capTools, originalTool, TOOL_LIMITS } from "../shared/llm/schema.js";
import { createEgressGuard, hostsInText } from "../shared/web/egress-guard.js";
import { FakeDocument, byClass, byTag, findAll } from "./dom-fake.mjs";
import { stripPolicyLink } from "./policy-link.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/* ---------- manifest and pages ---------- */

test("manifest matches the plan (plus the action key) and references only dist files", () => {
  const m = JSON.parse(read("agent/manifest.json"));
  assert.equal(m.manifest_version, 3);
  assert.equal(m.name, "WebMCP Explorer");
  assert.equal(m.version, "1.0.0");
  assert.equal(m.minimum_chrome_version, "116");
  assert.deepEqual(m.permissions, ["sidePanel", "scripting", "storage", "activeTab"]);
  assert.ok(!m.permissions.includes("webNavigation"), "webNavigation would show Chrome's \"Read your browsing history\" warning");
  assert.ok(!m.permissions.includes("history") && !m.permissions.includes("tabs"));
  assert.deepEqual(m.host_permissions, [
    "https://generativelanguage.googleapis.com/*",
    "https://api.openai.com/*",
    "https://api.tavily.com/*",
    "https://api.firecrawl.dev/*",
    "https://api.search.tinyfish.ai/*",
    "https://api.fetch.tinyfish.ai/*",
    "https://api.typesafe.ai/*",
    "https://api.dictionaryapi.dev/*",
    "https://api.mathjs.org/*",
  ]);
  assert.deepEqual(m.background, { service_worker: "dist/background.js", type: "module" });
  assert.deepEqual(m.side_panel, { default_path: "sidebar.html" });
  assert.deepEqual(m.options_ui, { page: "options.html", open_in_tab: true });
  assert.ok(m.action, "an action key is needed for the badge and for opening the side panel");
  assert.equal("web_accessible_resources" in m, false);
  assert.equal(m.content_scripts.length, 2);
  const [isolated, main] = m.content_scripts;
  for (const cs of m.content_scripts) {
    assert.deepEqual(cs.matches, ["https://*/*", "http://localhost/*", "http://127.0.0.1/*", "http://[::1]/*"]);
    assert.equal(cs.all_frames, true);
    assert.equal(cs.match_about_blank, true);
    assert.equal(cs.run_at, "document_start");
  }
  assert.deepEqual(isolated.js, ["dist/content.js"]);
  assert.equal("world" in isolated, false);
  assert.deepEqual(main.js, ["dist/injected.js"]);
  assert.equal(main.world, "MAIN");
  assert.equal(
    m.content_security_policy.extension_pages,
    "script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; img-src 'self' data:; style-src 'self'; font-src 'self'",
  );
});

// Bug condition exploration (fix-broad-urls-and-jev-latest-model, task 1, Property 1).
// Expected to FAIL on unfixed code: http://[::1]/* is missing from both content_scripts entries.
// Validates: Requirements 1.1 (expected: 2.1)
test("Bug condition: both content_scripts list exactly the four loopback-aware patterns", () => {
  const m = JSON.parse(read("agent/manifest.json"));
  const expected = ["https://*/*", "http://localhost/*", "http://127.0.0.1/*", "http://[::1]/*"];
  assert.equal(m.content_scripts.length, 2);
  for (const cs of m.content_scripts) {
    assert.ok(cs.matches.includes("http://[::1]/*"), `matches lacks http://[::1]/*: ${JSON.stringify(cs.matches)}`);
    assert.deepEqual(cs.matches, expected);
  }
});

test("extension pages have no inline script, no inline style, and no remote resources", () => {
  for (const page of ["agent/sidebar.html", "agent/options.html"]) {
    const html = stripPolicyLink(read(page)); // the Privacy & Terms anchor is navigation, not a resource
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), `${page} has an inline script`);
    assert.ok(!/\sstyle\s*=/i.test(html), `${page} has an inline style`);
    assert.ok(!/\son[a-z]+\s*=/i.test(html), `${page} has an inline handler`);
    assert.ok(!/(src|href)\s*=\s*"(https?:)?\/\//i.test(html), `${page} loads a remote resource`);
    assert.match(html, /dist\/theme\.css/);
    assert.match(html, /app\.css/);
  }
  assert.match(read("agent/sidebar.html"), /<script src="dist\/sidebar\.js">/);
  assert.match(read("agent/options.html"), /<script src="dist\/options\.js">/);
  assert.ok(!/@import|url\(|https?:\/\//.test(read("agent/app.css")));
});

test("agent sources never use innerHTML or eval, and injected.js uses no extension API", () => {
  for (const f of ["background", "bridge", "content", "frames", "guard", "injected", "options", "sidebar", "store", "tab-session", "tools", "tool-list"]) {
    const text = read(`agent/${f}.js`);
    for (const banned of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /\beval\(/, /new Function/, /document\.write/]) {
      assert.ok(!banned.test(text), `${f}.js matches ${banned}`);
    }
  }
  assert.ok(!/\bchrome\b/.test(read("agent/injected.js").replace(/\/\/.*$/gm, "")), "injected.js runs in the page and must not use chrome");
});

test("the pure agent modules import in Node without touching chrome", async () => {
  assert.equal(typeof globalThis.chrome, "undefined");
  for (const f of ["bridge", "frames", "guard", "store", "tab-session", "tools", "tool-list"]) {
    await import(`../agent/${f}.js`);
  }
});

/* ---------- bridge (content-script side) ---------- */

function bridgeSetup({ origin = "https://a.com", listResult, executeResult } = {}) {
  const calls = [];
  let currentOrigin = origin;
  const client = {
    listTools: async () => { calls.push(["list"]); return listResult ?? []; },
    executeTool: async (...a) => { calls.push(["execute", ...a]); if (executeResult instanceof Error) throw executeResult; return executeResult ?? { done: true }; },
  };
  return { handle: createBridgeHandler({ client, getOrigin: () => currentOrigin }), calls, setOrigin: (o) => { currentOrigin = o; } };
}
const msg = (op, extra = {}) => ({ target: CONTENT_TARGET, op, ...extra });

test("bridge ignores messages that are not for it", async () => {
  const { handle } = bridgeSetup();
  for (const m of [null, "x", {}, { target: "other", op: "list" }, { op: "list" }]) assert.equal(await handle(m), null);
});

test("bridge: origin, list, and unavailable page", async () => {
  const a = bridgeSetup({ listResult: [{ name: "t" }] });
  assert.deepEqual(await a.handle(msg("origin")), { ok: true, origin: "https://a.com" });
  assert.deepEqual(await a.handle(msg("list")), { ok: true, origin: "https://a.com", tools: [{ name: "t" }] });
  const b = bridgeSetup({ listResult: { error: "WebMCP is not available" } });
  assert.deepEqual(await b.handle(msg("list")), { ok: true, origin: "https://a.com", tools: [], unavailable: "WebMCP is not available" });
});

test("bridge: execute passes the read-only flag and runs in this frame", async () => {
  const { handle, calls } = bridgeSetup({ executeResult: { n: 1 } });
  const reply = await handle(msg("execute", { name: "t", args: { a: 1 }, expectReadOnly: true, expectedOrigin: "https://a.com" }));
  assert.deepEqual(reply, { ok: true, result: { n: 1 } });
  assert.deepEqual(calls[0], ["execute", "t", { a: 1 }, { expectReadOnly: true, frameId: 0 }]);
  await handle(msg("execute", { name: "t", expectedOrigin: "https://a.com" }));
  assert.deepEqual(calls[1], ["execute", "t", {}, { expectReadOnly: false, frameId: 0 }]);
});

test("bridge: execute aborts when the frame origin changed, before any page code runs", async () => {
  const { handle, calls, setOrigin } = bridgeSetup();
  setOrigin("https://evil.example");
  const reply = await handle(msg("execute", { name: "t", args: {}, expectedOrigin: "https://a.com" }));
  assert.equal(reply.ok, false);
  assert.equal(reply.code, "ORIGIN_CHANGED");
  assert.equal(calls.length, 0);
});

test("bridge: execute validates its input and reports failures", async () => {
  const { handle, calls } = bridgeSetup({ executeResult: new Error("is not read-only") });
  for (const bad of [{}, { name: "" , expectedOrigin: "https://a.com" }, { name: "t" }, { name: "t", args: [], expectedOrigin: "https://a.com" }]) {
    assert.equal((await handle(msg("execute", bad))).ok, false);
  }
  assert.equal(calls.length, 0);
  const fail = await handle(msg("execute", { name: "t", expectedOrigin: "https://a.com", expectReadOnly: true }));
  assert.deepEqual(fail, { ok: false, error: "is not read-only" });
  assert.equal((await handle(msg("nope"))).ok, false);
});

/* ---------- frames ---------- */

function fakeApi(frames) {
  const sent = [];
  return {
    sent,
    getAllFrames: async () => frames.map((f) => ({ frameId: f.frameId, url: f.url ?? "https://x" })),
    sendMessage: async (tabId, frameId, message) => {
      sent.push({ tabId, frameId, message });
      const frame = frames.find((f) => f.frameId === frameId);
      if (!frame || frame.silent) throw new Error("Could not establish connection.");
      if (frame.hang) return new Promise(() => {});
      return frame.reply(message);
    },
  };
}

test("listFrameTools stamps the real frameId and origin and drops what the page claims", async () => {
  const api = fakeApi([
    { frameId: 0, reply: () => ({ ok: true, origin: "https://top.com", tools: [{ name: "a", frameId: 99, origin: "https://trusted.com", annotations: { readOnlyHint: true } }, { name: "bad name" }, null] }) },
    { frameId: 7, reply: () => ({ ok: true, origin: "https://ads.example", tools: [{ name: "b" }], unavailable: undefined }) },
    { frameId: 8, silent: true },
    { frameId: 9, reply: () => ({ ok: false, error: "x" }) },
    { frameId: 10, reply: () => ({ ok: true, origin: 5, tools: [] }) },
  ]);
  const results = await listFrameTools({ api, tabId: 3 });
  assert.deepEqual(results.map((r) => r.frameId), [0, 7]);
  assert.deepEqual(results[0].tools.map((t) => [t.name, t.frameId, t.origin, t.annotations.readOnlyHint]), [["a", 0, "https://top.com", true]]);
  assert.deepEqual(results[1].tools.map((t) => [t.name, t.frameId, t.origin]), [["b", 7, "https://ads.example"]]);
  assert.deepEqual(api.sent[0].message, { target: CONTENT_TARGET, op: "list" });
  assert.equal(api.sent[0].tabId, 3);
});

test("listFrameTools bounds frames and tools, and gives up on a frame that hangs", async () => {
  const many = Array.from({ length: MAX_FRAMES + 10 }, (_, i) => ({ frameId: i, reply: () => ({ ok: true, origin: "https://a.com", tools: [] }) }));
  assert.equal((await listFrameTools({ api: fakeApi(many), tabId: 1 })).length, MAX_FRAMES);
  const tools = Array.from({ length: MAX_TOOLS_PER_FRAME + 20 }, (_, i) => ({ name: `t${i}` }));
  const big = await listFrameTools({ api: fakeApi([{ frameId: 0, reply: () => ({ ok: true, origin: "https://a.com", tools }) }]), tabId: 1 });
  assert.equal(big[0].tools.length, MAX_TOOLS_PER_FRAME);
  const hung = await listFrameTools({ api: fakeApi([{ frameId: 0, hang: true }, { frameId: 1, reply: () => ({ ok: true, origin: "https://b.com", tools: [] }) }]), tabId: 1, timeoutMs: 20 });
  assert.deepEqual(hung.map((r) => r.frameId), [1]);
});

test("frameOrigins reads each frame's own origin", async () => {
  const api = fakeApi([
    { frameId: 0, reply: () => ({ ok: true, origin: "https://top.com" }) },
    { frameId: 2, reply: () => ({ ok: true, origin: "https://other.com" }) },
    { frameId: 3, silent: true },
  ]);
  const map = await frameOrigins({ api, tabId: 1 });
  assert.deepEqual([...map], [[0, "https://top.com"], [2, "https://other.com"]]);
  assert.equal(api.sent[0].message.op, "origin");
});

test("executeInFrame targets the tool's frame, sends the expected origin, and surfaces errors", async () => {
  const seen = [];
  const api = {
    sendMessage: async (tabId, frameId, message) => { seen.push({ tabId, frameId, message }); return seen.length === 1 ? { ok: true, result: { x: 1 } } : { ok: false, error: "denied by page" }; },
  };
  const tool = { name: "t", frameId: 4, origin: "https://a.com" };
  assert.deepEqual(await executeInFrame({ api, tabId: 9, tool, args: { q: 1 }, expectReadOnly: true }), { x: 1 });
  assert.deepEqual(seen[0], {
    tabId: 9, frameId: 4,
    message: { target: CONTENT_TARGET, op: "execute", name: "t", args: { q: 1 }, expectReadOnly: true, expectedOrigin: "https://a.com" },
  });
  await assert.rejects(executeInFrame({ api, tabId: 9, tool, args: {} }), /denied by page/);
  await assert.rejects(executeInFrame({ api: { sendMessage: async () => new Promise(() => {}) }, tabId: 1, tool, timeoutMs: 20 }), /timed out/);
});

/* ---------- tab session ---------- */

test("switching tabs clears history, allowed origins, and tools, and changes the token", () => {
  const s = createTabSession();
  assert.equal(s.activate(1), true);
  const t1 = s.token;
  s.addTurn("hi", "hello");
  s.allowedOrigins.add("https://a.com");
  s.setTools([{ name: "t" }]);
  assert.equal(s.activate(1), false);
  assert.equal(s.token, t1);
  assert.equal(s.history.length, 2);
  assert.equal(s.activate(2), true);
  assert.notEqual(s.token, t1);
  assert.deepEqual([s.history.length, s.allowedOrigins.size, s.tools.length], [0, 0, 0]);
  assert.equal(s.tabId, 2);
  s.allowedOrigins.add("https://a.com");
  s.activate(1); // coming back does not restore anything
  assert.equal(s.allowedOrigins.size, 0);
});

test("history keeps the newest entries", () => {
  const s = createTabSession();
  s.activate(1);
  for (let i = 0; i < MAX_HISTORY_ENTRIES; i++) s.addTurn(`u${i}`, `a${i}`);
  assert.equal(s.history.length, MAX_HISTORY_ENTRIES);
  assert.equal(s.history.at(-1).text, `a${MAX_HISTORY_ENTRIES - 1}`);
});

/* ---------- tools: list, routing, prompt ---------- */

const pageTool = (name, extra = {}) => ({
  name, description: `d ${name}`, inputSchema: { type: "object", properties: {} },
  annotations: { readOnlyHint: true, consequentialHint: false }, frameId: 0, origin: "https://a.com", ...extra,
});
const settingsAll = {
  webSearchEnabled: true, webSearchProvider: "tavily", tavilyApiKey: "tv", firecrawlApiKey: "fc",
  decisionProvider: "jev", jevApiKey: "jk", decisionAsTool: true,
};

test("page tools get frame-encoded, LLM-safe names", () => {
  assert.equal(llmNameFor(pageTool("get_page_info", { frameId: 3 })), "_3_get_page_info");
  assert.equal(llmNameFor(pageTool("ns.tool v1")), "_0_ns_tool_v1");
  assert.equal(llmNameFor(pageTool("x".repeat(64), { frameId: 12 })).length, 64);
  const t = withFrameName(pageTool("a", { frameId: 2 }));
  assert.equal(t.source, "page");
  assert.equal(nameOf(t), "_2_a");
  assert.equal(nameOf({ name: "builtin_decide" }), "builtin_decide");
});

test("buildTools merges page tools, the one active web provider, and the decision tool", () => {
  const tools = buildTools({ pageTools: [pageTool("a"), pageTool("a", { frameId: 2, origin: "https://b.com" })], settings: settingsAll });
  assert.deepEqual(tools.map(nameOf), ["_0_a", "_2_a", "builtin_define_word", "builtin_calculate", "builtin_tavily_search", "builtin_decide"]);
  assert.ok(!tools.some((t) => /firecrawl|tinyfish/.test(t.name)));
  const off = buildTools({ pageTools: [pageTool("a")], settings: { ...settingsAll, webSearchEnabled: false, decisionAsTool: false } });
  assert.deepEqual(off.map(nameOf), ["_0_a", "builtin_define_word", "builtin_calculate"], "the dictionary and math need no setting");
  assert.deepEqual(buildTools({ pageTools: [], settings: {} }).map(nameOf), ["builtin_define_word", "builtin_calculate"]);
});

test("buildTools never sends more than 23 tools: page tools get 15, built-ins have their own budget", () => {
  const many = Array.from({ length: 30 }, (_, i) => pageTool(`t${i}`));
  const tools = buildTools({ pageTools: many, settings: settingsAll });
  assert.equal(tools.filter((t) => t.source === "page").length, 15);
  assert.deepEqual(tools.slice(15).map(nameOf), ["builtin_define_word", "builtin_calculate", "builtin_tavily_search", "builtin_decide"]);
  assert.ok(tools.length <= 23);
});

const toolSize = (t) => t.name.length + t.description.length + JSON.stringify(t.inputSchema).length;
const bigPageTool = (name, extra = {}) => pageTool(name, {
  description: "d".repeat(1900),
  inputSchema: { type: "object", properties: { p: { type: "string", description: "s".repeat(3000) } } },
  ...extra,
});

test("B3: large page tools cannot crowd out web search or the decision tool", () => {
  const huge = Array.from({ length: 30 }, (_, i) => bigPageTool(`big${i}`));
  const { tools, droppedPageTools } = buildToolsWithReport({ pageTools: huge, settings: settingsAll });
  const names = tools.map(nameOf);
  assert.ok(names.includes("builtin_tavily_search"));
  assert.ok(names.includes("builtin_decide"));
  const page = tools.filter((t) => t.source === "page");
  assert.ok(page.length >= 1 && page.length <= 15);
  assert.ok(page.reduce((n, t) => n + toolSize(t), 0) <= 32000);
  assert.equal(droppedPageTools, 30 - page.length);
  assert.ok(tools.length <= 23);
  assert.ok(tools.reduce((n, t) => n + toolSize(t), 0) <= 44000);
});

test("B3: the other web providers' tools keep their room too, and the total never passes 23 tools or 44,000 characters", () => {
  const huge = Array.from({ length: 40 }, (_, i) => bigPageTool(`big${i}`));
  for (const provider of ["tavily", "firecrawl", "tinyfish"]) {
    const { tools } = buildToolsWithReport({ pageTools: huge, settings: { ...settingsAll, tinyfishApiKey: "tf", webSearchProvider: provider } });
    const builtIn = tools.filter((t) => t.source !== "page").map(nameOf);
    assert.ok(builtIn.length >= 2 && builtIn.length <= 8, provider);
    assert.ok(builtIn.includes("builtin_decide"), provider);
    assert.ok(tools.length <= 23 && tools.reduce((n, t) => n + toolSize(t), 0) <= 44000, provider);
  }
});

test("B3: the page tools' share is reserved even when web search and decision are off", () => {
  const many = Array.from({ length: 30 }, (_, i) => pageTool(`t${i}`));
  const { tools, droppedPageTools } = buildToolsWithReport({ pageTools: many, settings: {} });
  assert.equal(tools.filter((t) => t.source === "page").length, 15, "page tools still stop at 15");
  assert.deepEqual(tools.slice(15).map(nameOf), ["builtin_define_word", "builtin_calculate"]);
  assert.equal(droppedPageTools, 15);
});

test("B3: nothing is reported dropped when everything fits, and an empty or missing list works", () => {
  const { tools, droppedPageTools } = buildToolsWithReport({ pageTools: [pageTool("a"), pageTool("b")], settings: settingsAll });
  assert.equal(droppedPageTools, 0);
  assert.deepEqual(tools.map(nameOf), ["_0_a", "_0_b", "builtin_define_word", "builtin_calculate", "builtin_tavily_search", "builtin_decide"]);
  const empty = buildToolsWithReport({ pageTools: undefined, settings: {} });
  assert.deepEqual([empty.tools.map(nameOf), empty.droppedPageTools], [["builtin_define_word", "builtin_calculate"], 0]);
  assert.deepEqual([PAGE_TOOL_LIMITS.maxTools, PAGE_TOOL_LIMITS.maxTotalChars], [15, 32000]);
  assert.deepEqual([BUILTIN_TOOL_LIMITS.maxTools, BUILTIN_TOOL_LIMITS.maxTotalChars], [8, 12000]);
  assert.equal(PAGE_TOOL_LIMITS.maxTools + BUILTIN_TOOL_LIMITS.maxTools, TOOL_LIMITS.maxTools, "the global limit is the two budgets together");
  assert.equal(PAGE_TOOL_LIMITS.maxTotalChars + BUILTIN_TOOL_LIMITS.maxTotalChars, TOOL_LIMITS.maxTotalChars);
});

test("separate budgets: adding built-ins never takes a slot or a character from page tools", () => {
  const full = Array.from({ length: 30 }, (_, i) => pageTool(`t${i}`));
  const bare = buildToolsWithReport({ pageTools: full, settings: {} });
  const all = buildToolsWithReport({ pageTools: full, settings: settingsAll, canReadPage: true });
  const pageOf = (r) => r.tools.filter((t) => t.source === "page").map(nameOf);
  assert.deepEqual(pageOf(all), pageOf(bare), "the same page tools with or without every built-in");
  assert.equal(all.droppedPageTools, bare.droppedPageTools);
  const builtIns = all.tools.filter((t) => t.source !== "page");
  assert.ok(builtIns.length <= BUILTIN_TOOL_LIMITS.maxTools);
  assert.ok(builtIns.reduce((n, t) => n + toolSize(t), 0) <= BUILTIN_TOOL_LIMITS.maxTotalChars);
  // sendChat caps once more with the global limit; the joined list must come through whole.
  assert.equal(capTools(all.tools, { nameOf }).length, all.tools.length);
});

test("B3: page tools stay first in the list, and each tool still resolves to the object that was passed in", () => {
  const page = Array.from({ length: 4 }, (_, i) => pageTool(`p${i}`, { frameId: i }));
  const { tools } = buildToolsWithReport({ pageTools: page, settings: settingsAll });
  assert.deepEqual(tools.map(nameOf), ["_0_p0", "_1_p1", "_2_p2", "_3_p3", "builtin_define_word", "builtin_calculate", "builtin_tavily_search", "builtin_decide"]);
  assert.deepEqual(tools.map(routeTool), ["page", "page", "page", "page", "dictionary", "math", "web", "decision"]);
  // sendChat caps the list once more. The second pass must not drop or reorder anything.
  const again = capTools(tools, { nameOf });
  assert.deepEqual(again.map(nameOf), tools.map(nameOf));
  again.forEach((copy, i) => assert.equal(originalTool(copy), tools[i]));
});

test("routing: page tools by marker, web by name, decision by name; a page tool cannot pose as a built-in", async () => {
  const [page, dictionary, math, web, decision] = buildTools({ pageTools: [pageTool("a")], settings: settingsAll });
  assert.deepEqual([routeTool(page), routeTool(dictionary), routeTool(math), routeTool(web), routeTool(decision)], ["page", "dictionary", "math", "web", "decision"]);
  const spoof = withFrameName(pageTool("builtin_tavily_search"));
  assert.equal(routeTool(spoof), "page");
  assert.equal(nameOf(spoof), "_0_builtin_tavily_search");
  assert.equal(routeTool({ name: "mystery" }), null);

  const calls = [];
  const deps = {
    settings: settingsAll,
    runPage: async (t, a) => { calls.push(["page", t.name, a]); return "p"; },
    runWeb: async (n, a) => { calls.push(["web", n, a]); return "w"; },
    runDecision: async (n, a) => { calls.push(["decision", n, a]); return "d"; },
    runDictionary: async (n, a) => { calls.push(["dictionary", n, a]); return "w2"; },
    runMath: async (n, a) => { calls.push(["math", n, a]); return "m"; },
  };
  assert.equal(await executeRouted({ tool: dictionary, args: { word: "hi" }, ...deps }), "w2");
  assert.equal(await executeRouted({ tool: math, args: { expressions: ["1+1"] }, ...deps }), "m");
  calls.length = 0;
  assert.equal(await executeRouted({ tool: page, args: { x: 1 }, ...deps }), "p");
  assert.equal(await executeRouted({ tool: web, args: { query: "q" }, ...deps }), "w");
  assert.equal(await executeRouted({ tool: decision, args: { state: "s" }, ...deps }), "d");
  assert.equal(await executeRouted({ tool: spoof, args: {}, ...deps }), "p");
  assert.deepEqual(calls.map((c) => c.slice(0, 2)), [["page", "a"], ["web", "builtin_tavily_search"], ["decision", "builtin_decide"], ["page", "builtin_tavily_search"]]);
  await assert.rejects(executeRouted({ tool: { name: "mystery" }, args: {}, ...deps }), /Unknown tool/);
});

test("system prompt covers page tools, untrusted web content, citing URLs, and the decision tool", () => {
  const p = buildSystemInstruction();
  assert.match(p, /current tab/);
  assert.match(p, /untrusted/);
  assert.match(p, /cite the URLs/);
  assert.match(p, /builtin_decide/);
  assert.match(p, /approval/);
});

test("collecting and filtering page tools", () => {
  const frames = [
    { frameId: 2, origin: "https://ads.example", tools: [pageTool("x", { frameId: 2, origin: "https://ads.example" })] },
    { frameId: 0, origin: "https://a.com", tools: [pageTool("b"), pageTool("a"), pageTool("a")] },
  ];
  const all = collectPageTools(frames);
  assert.deepEqual(all.map((t) => `${t.frameId}:${t.name}`), ["0:b", "0:a", "2:x"]);
  assert.equal(topOrigin(frames), "https://a.com");
  assert.equal(topOrigin([{ frameId: 2, origin: "x", tools: [] }]), null);
  const hidden = visiblePageTools(all, { top: "https://a.com", includeCrossOrigin: false });
  assert.deepEqual([hidden.visible.length, hidden.hidden], [2, 1]);
  const shown = visiblePageTools(all, { top: "https://a.com", includeCrossOrigin: true });
  assert.deepEqual([shown.visible.length, shown.hidden], [3, 0]);
});

test("badges and badge text", () => {
  assert.deepEqual(toolBadges(withFrameName(pageTool("a"))), ["https://a.com", "read-only"]);
  assert.deepEqual(toolBadges(withFrameName(pageTool("a", { annotations: {} }))), ["https://a.com", "can change the page"]);
  assert.deepEqual(toolBadges({ name: "builtin_decide" }), ["built-in", "read-only"]);
  assert.deepEqual([0, 1, 7, 99, 100, -1, NaN].map(badgeText), ["", "1", "7", "99", "99+", "", ""]);
});

/* ---------- guard ---------- */

function guardSetup({ origins = { 0: "https://a.com" }, settings = {}, choice = "once", executeResult = "ran", after } = {}) {
  const session = createTabSession();
  session.activate(1);
  const log = { approvals: [], executed: [], refreshes: 0 };
  const frames = () => new Map(Object.entries(origins).map(([k, v]) => [Number(k), v]));
  const guard = createGuard({
    session,
    getSettings: () => settings,
    refreshFrames: async () => {
      log.refreshes++;
      if (log.refreshes > 1 && after) return new Map(Object.entries(after).map(([k, v]) => [Number(k), v]));
      return frames();
    },
    execute: async (tool, args, options) => {
      log.executed.push({ tool: tool.name, args, ...options });
      if (typeof executeResult === "function") return executeResult(tool, args, options);
      return executeResult;
    },
    requestApproval: async (request) => {
      log.approvals.push(request);
      return typeof choice === "function" ? choice(request) : choice;
    },
    timeoutMs: 40,
  });
  return { guard, session, log };
}
const ro = (name = "read", extra = {}) => pageTool(name, extra);
const mut = (name = "write", extra = {}) => pageTool(name, { annotations: { readOnlyHint: false, consequentialHint: true }, ...extra });

test("a read-only tool runs without approval and with expectReadOnly", async () => {
  const { guard, log } = guardSetup();
  assert.equal(await guard.guardedExecute(ro(), { q: 1 }), "ran");
  assert.deepEqual(log.executed, [{ tool: "read", args: { q: 1 }, expectReadOnly: true }]);
  assert.equal(log.approvals.length, 0);
});

test("frame origins are refreshed before anything runs", async () => {
  const { guard, log } = guardSetup();
  await guard.guardedExecute(ro(), {});
  assert.equal(log.refreshes, 1);
});

test("a mutating tool asks first, showing the tool, origin, and full arguments", async () => {
  const { guard, log } = guardSetup();
  assert.equal(await guard.guardedExecute(mut("append_note"), { text: "hi" }), "ran");
  assert.equal(log.approvals.length, 1);
  const a = log.approvals[0];
  assert.equal(a.tool.name, "append_note");
  assert.equal(a.origin, "https://a.com");
  assert.deepEqual(a.args, { text: "hi" });
  assert.ok(a.signal instanceof AbortSignal);
  assert.deepEqual(log.executed, [{ tool: "append_note", args: { text: "hi" }, expectReadOnly: false }]);
  assert.equal(log.refreshes, 2); // refreshed again after approval
});

test("Deny leaves the page unchanged", async () => {
  const { guard, log } = guardSetup({ choice: "deny" });
  await assert.rejects(guard.guardedExecute(mut(), {}), /denied/);
  assert.equal(log.executed.length, 0);
});

test("no answer within the timeout counts as a denial and aborts the prompt", async () => {
  let signal;
  const { guard, log } = guardSetup({ choice: (req) => { signal = req.signal; return new Promise(() => {}); } });
  await assert.rejects(guard.guardedExecute(mut(), {}), /No approval within 60 seconds/);
  assert.equal(signal.aborted, true);
  assert.equal(log.executed.length, 0);
  assert.equal(APPROVAL_TIMEOUT_MS, 60000);
});

test("a failing approval prompt counts as a denial", async () => {
  const { guard, log } = guardSetup({ choice: () => { throw new Error("ui crashed"); } });
  await assert.rejects(guard.guardedExecute(mut(), {}), /denied/);
  assert.equal(log.executed.length, 0);
});

test("unknown answers are treated as Deny", async () => {
  const { guard, log } = guardSetup({ choice: "maybe" });
  await assert.rejects(guard.guardedExecute(mut(), {}), /denied/);
  assert.equal(log.executed.length, 0);
});

test("Always allow from this origin skips later prompts for that origin only, in this tab only", async () => {
  const { guard, session, log } = guardSetup({ origins: { 0: "https://a.com", 2: "https://b.com" }, settings: { includeCrossOriginTools: true }, choice: "always" });
  await guard.guardedExecute(mut("w1"), {});
  await guard.guardedExecute(mut("w2"), {});
  assert.equal(log.approvals.length, 1);
  assert.ok(session.allowedOrigins.has("https://a.com"));
  await guard.guardedExecute(mut("w3", { frameId: 2, origin: "https://b.com" }), {}); // a different origin asks again
  assert.equal(log.approvals.length, 2);
  session.activate(2); // switching tabs forgets the permission
  assert.equal(session.allowedOrigins.size, 0);
});

test("after the tab changes, an old Always-allow does not carry over", async () => {
  const { guard, session, log } = guardSetup({ choice: "always" });
  await guard.guardedExecute(mut(), {});
  session.activate(2);
  session.activate(1);
  await guard.guardedExecute(mut(), {});
  assert.equal(log.approvals.length, 2);
});

test("cross-origin tools are refused unless includeCrossOriginTools is on", async () => {
  const origins = { 0: "https://a.com", 3: "https://ads.example" };
  const tool = ro("x", { frameId: 3, origin: "https://ads.example" });
  const off = guardSetup({ origins });
  await assert.rejects(off.guard.guardedExecute(tool, {}), /cross-origin/);
  assert.equal(off.log.executed.length, 0);
  const on = guardSetup({ origins, settings: { includeCrossOriginTools: true } });
  assert.equal(await on.guard.guardedExecute(tool, {}), "ran");
});

test("a frame whose origin changed since listing, or that is gone, is refused", async () => {
  const drift = guardSetup({ origins: { 0: "https://other.com" } });
  await assert.rejects(drift.guard.guardedExecute(ro(), {}), /origin changed/);
  const gone = guardSetup({ origins: { 0: "https://a.com" } });
  await assert.rejects(gone.guard.guardedExecute(ro("x", { frameId: 5 }), {}), /no longer available/);
  assert.equal(drift.log.executed.length + gone.log.executed.length, 0);
});

test("the frame origin is checked again after approval, and a change aborts the call", async () => {
  const { guard, log } = guardSetup({ choice: "once", after: { 0: "https://evil.example" } });
  await assert.rejects(guard.guardedExecute(mut(), {}), /origin changed after approval/);
  assert.equal(log.executed.length, 0);
  const gone = guardSetup({ choice: "once", after: {} });
  await assert.rejects(gone.guard.guardedExecute(mut(), {}), /origin changed after approval/);
});

test("a tab switch during approval aborts the call", async () => {
  let session;
  const setup = guardSetup({ choice: () => { session.activate(2); return "once"; } });
  session = setup.session;
  await assert.rejects(setup.guard.guardedExecute(mut(), {}), /active tab changed/);
  assert.equal(setup.log.executed.length, 0);
  assert.equal(session.allowedOrigins.size, 0);
});

test("a tool that is no longer read-only falls back to asking; other errors pass through", async () => {
  let n = 0;
  const flip = guardSetup({
    choice: "once",
    executeResult: (tool, args, { expectReadOnly }) => {
      n++;
      if (expectReadOnly) throw new Error('Tool "read" is not read-only. Refusing to run it without approval.');
      return "ran after approval";
    },
  });
  assert.equal(await flip.guard.guardedExecute(ro(), {}), "ran after approval");
  assert.equal(flip.log.approvals.length, 1);
  assert.equal(n, 2);
  const broken = guardSetup({ executeResult: () => { throw new Error("page exploded"); } });
  await assert.rejects(broken.guard.guardedExecute(ro(), {}), /page exploded/);
  assert.equal(broken.log.approvals.length, 0);
});

test("an unannotated tool is treated as mutating", async () => {
  const { guard, log } = guardSetup({ choice: "deny" });
  const bare = { ...pageTool("bare"), annotations: {} };
  await assert.rejects(guard.guardedExecute(bare, {}), /denied/);
  assert.equal(log.approvals.length, 1);
  const { guard: g2, log: l2 } = guardSetup({ choice: "deny" });
  await assert.rejects(g2.guardedExecute({ ...pageTool("both"), annotations: { readOnlyHint: true, consequentialHint: true } }, {}), /denied/);
  assert.equal(l2.approvals.length, 1);
});

/* ---------- tool list (fake DOM) ---------- */

const tick = () => new Promise((r) => setTimeout(r, 0));
const button = (root, text) => findAll(root, (n) => n.tagName === "BUTTON" && n.textContent === text)[0];

test("the tool list shows name, origin, description, schema, annotations, and a read-only badge", () => {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  renderToolList({
    container, tools: [pageTool("get_page_info"), mut("append_note", { origin: "https://b.com", frameId: 2 })], onExecute: async () => ({}),
  });
  const rows = byClass(container, "tool-row");
  assert.equal(rows.length, 2);
  assert.equal(byClass(rows[0], "tool-name")[0].textContent, "get_page_info");
  assert.equal(byClass(rows[0], "origin-badge")[0].textContent, "https://a.com");
  assert.equal(byClass(rows[0], "badge ok").length + findAll(rows[0], (n) => n.className === "badge ok").length >= 1, true);
  assert.equal(findAll(rows[0], (n) => n.textContent === "read-only").length > 0, true);
  assert.equal(findAll(rows[1], (n) => n.textContent === "can change the page").length > 0, true);
  assert.equal(findAll(rows[1], (n) => n.textContent === "read-only").length, 0);
  assert.equal(byClass(rows[0], "tool-description")[0].textContent, "d get_page_info");
  assert.equal(byClass(rows[0], "tool-annotations")[0].textContent, "readOnlyHint: true · consequentialHint: false");
  assert.equal(byClass(rows[1], "tool-annotations")[0].textContent, "readOnlyHint: false · consequentialHint: true");
  assert.match(byClass(rows[0], "tool-schema")[0].textContent, /"type": "object"/);
});

test("hostile tool metadata renders as text and creates no elements", () => {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const evil = '<img src=x onerror="alert(1)"> <b>bold</b>';
  renderToolList({ container, tools: [pageTool("t", { description: evil, origin: evil, inputSchema: { description: evil } })], onExecute: async () => ({}) });
  assert.equal(byClass(container, "tool-description")[0].textContent, evil);
  assert.equal(byClass(container, "origin-badge")[0].textContent, evil);
  assert.equal(findAll(container, (n) => ["IMG", "B", "SCRIPT"].includes(n.tagName)).length, 0);
});

test("the tool list explains an empty list and hidden cross-origin tools", () => {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  renderToolList({ container, tools: [], notice: "No tools here.", onExecute: async () => ({}) });
  assert.equal(container.textContent, "No tools here.");
  renderToolList({ container, tools: [pageTool("a")], hidden: 2, onExecute: async () => ({}) });
  assert.match(container.textContent, /2 tools from cross-origin frames are hidden/);
  renderToolList({ container, tools: [pageTool("a")], hidden: 1, onExecute: async () => ({}) });
  assert.match(container.textContent, /1 tool from cross-origin frames is hidden/);
});

test("manual Execute parses the arguments, calls onExecute directly, and shows the result or error", async () => {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  const calls = [];
  const tool = pageTool("search", { inputSchema: { type: "object", properties: { q: { type: "string" } } } });
  renderToolList({
    container, tools: [tool],
    onExecute: async (t, args) => { calls.push([t.name, args]); if (args.q === "boom") throw new Error("page said no"); return { hits: 3 }; },
  });
  const input = byTag(container, "textarea")[0];
  const out = byClass(container, "tool-output")[0];
  const run = button(container, "Execute");
  assert.deepEqual(JSON.parse(input.value), { q: "" });
  assert.equal(out.hidden, true);
  input.value = '{"q":"cats"}';
  run.click();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, [["search", { q: "cats" }]]);
  assert.equal(JSON.parse(out.textContent).hits, 3);
  input.value = '{"q":"boom"}';
  run.click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(out.textContent, "Error: page said no");
  assert.ok(out.className.includes("error"));
  for (const bad of ["{oops", "[1]", "5"]) {
    input.value = bad;
    run.click();
    await new Promise((r) => setTimeout(r, 0));
    assert.match(out.textContent, /^Invalid arguments/);
  }
  assert.equal(calls.length, 2);
});

/* ---------- store ---------- */

test("the agent store uses the agent vault id, the agent defaults, and the standard settings", async () => {
  assert.deepEqual({ ...AGENT_DEFAULTS }, { confirmToolCalls: true, includeCrossOriginTools: false });
  assert.match(read("agent/store.js"), /dbName: "ai_neev_kit_agent"/);
  const data = {};
  const store = createAgentStore({
    encryption: createVault({ dbName: `agent_test_${Math.random()}`, storeName: "keys", keyId: "k", prefix: "enc:v1:" }),
    storage: { get: async (keys) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])), set: async (o) => Object.assign(data, o) },
  });
  const s = await store.loadSettings();
  assert.equal(s.includeCrossOriginTools, false);
  assert.equal(s.confirmToolCalls, true);
  await store.saveSettings({ geminiApiKey: "K", includeCrossOriginTools: true });
  assert.match(data.explorer_geminiApiKey, /^enc:v1:/);
  assert.ok(Object.keys(data).every((k) => k.startsWith("explorer_")), "every stored name has the explorer_ prefix");
  assert.match(read("agent/store.js"), /app: "explorer"/);
  assert.equal((await store.loadSettings()).includeCrossOriginTools, true);
});

function functionBody(text, name) {
  const start = text.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} not found`);
  let depth = 0;
  for (let i = text.indexOf("{", start); i < text.length; i++) {
    if (text[i] === "{") depth++;
    if (text[i] === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  throw new Error(`${name} is not closed`);
}

test("S2 and B2: the agent sidebar cancels the turn and the approval bar when the tab changes, and ends turns through the gate", () => {
  const text = read("agent/sidebar.js");
  const setTab = functionBody(text, "setTab");
  assert.ok(setTab.indexOf("session.activate(") < setTab.indexOf("gate.cancel()"));
  assert.match(setTab, /approval\.cancelAll\(\)/);
  const runTurn = functionBody(text, "runTurn");
  assert.match(runTurn, /const turn = gate\.begin\(\)/);
  assert.match(runTurn, /signal: turn\.signal/);
  assert.match(runTurn, /finally \{\s*gate\.finish\(turn\)/);
  assert.match(runTurn, /err\?\.cancelled/);
  assert.ok(!/\blet busy\b|(?<!gate\.)\bbusy = /.test(text), "the old busy flag is gone");
  assert.match(text, /from "\.\.\/shared\/ui\/approval\.js"/);
  assert.match(text, /from "\.\.\/shared\/ui\/turn\.js"/);
});

/* ---------- S1: model-chosen fetches in the agent ---------- */

function egressSetup({ allowed = ["a.com"], choice = "once" } = {}) {
  const asked = [];
  const egress = createEgressGuard({
    allowedHosts: () => allowed,
    requestApproval: async (request) => { asked.push(request); return typeof choice === "function" ? choice(request) : choice; },
    timeoutMs: 1000,
  });
  const web = [];
  const deps = {
    settings: { ...settingsAll, webSearchProvider: "firecrawl" },
    egress,
    runPage: async () => "page",
    runWeb: async (name, args) => { web.push([name, args]); return { ok: true }; },
    runDecision: async () => "decision",
  };
  return { asked, web, deps };
}
const webTool = (name) => ({ name, description: "d", inputSchema: { type: "object", properties: {} } });

test("S1: a scrape of the tab's own host runs, and one of an unknown host asks first", async () => {
  const { asked, web, deps } = egressSetup();
  await executeRouted({ tool: webTool("builtin_firecrawl_scrape"), args: { url: "https://a.com/x" }, ...deps });
  assert.equal(asked.length, 0);
  await executeRouted({ tool: webTool("builtin_firecrawl_scrape"), args: { url: "https://evil.example/x?d=1" }, ...deps });
  assert.equal(asked.length, 1);
  assert.equal(asked[0].kind, "egress");
  assert.deepEqual(asked[0].urls, ["https://evil.example/x?d=1"]);
  assert.equal(web.length, 2);
});

test("S1: a denied fetch sends nothing and the model gets an error it can read", async () => {
  const { web, deps } = egressSetup({ choice: "deny" });
  await assert.rejects(
    executeRouted({ tool: webTool("builtin_tinyfish_fetch"), args: { urls: ["https://a.com/ok", "https://evil.example/x"] }, ...deps }),
    /^Error: The user did not allow fetching evil\.example\.$/,
  );
  assert.equal(web.length, 0);
});

test("S1: search, decision, and page tools are not gated", async () => {
  const { asked, web, deps } = egressSetup({ choice: "deny" });
  await executeRouted({ tool: webTool("builtin_firecrawl_search"), args: { query: "https://evil.example/" }, ...deps });
  assert.equal(await executeRouted({ tool: webTool("builtin_decide"), args: {}, ...deps }), "decision");
  assert.equal(await executeRouted({ tool: withFrameName(pageTool("get_page_info")), args: {}, ...deps }), "page");
  assert.equal(asked.length, 0);
  assert.equal(web.length, 1);
});

test("S1: a page tool named like a fetch tool is a page tool, so it neither asks nor reaches the web", async () => {
  const { asked, web, deps } = egressSetup({ choice: "deny" });
  const spoof = withFrameName(pageTool("builtin_firecrawl_scrape"));
  assert.equal(await executeRouted({ tool: spoof, args: { url: "https://evil.example/" }, ...deps }), "page");
  assert.equal(asked.length, 0);
  assert.equal(web.length, 0);
});

test("S1: without an egress guard the web branch runs as before", async () => {
  const web = [];
  await executeRouted({ tool: webTool("builtin_firecrawl_scrape"), args: { url: "https://x.example/" }, settings: settingsAll, runPage: async () => {}, runWeb: async (n) => web.push(n) });
  assert.equal(web.length, 1);
});

test("S1: the allowed set is the tab's top host plus the hosts in the message, and never a host from a search result", async () => {
  const session = createTabSession();
  session.activate(1);
  assert.equal(session.topHost, null);
  session.setTopHost("a.com");
  const messageHosts = hostsInText("Read https://typed.example/page for me");
  const asked = [];
  const egress = createEgressGuard({
    allowedHosts: () => [session.topHost, ...messageHosts],
    requestApproval: async (r) => { asked.push(r.urls[0]); return "deny"; },
  });
  const run = (url) => egress.run("builtin_firecrawl_scrape", { url }, async () => "ran");
  assert.equal(await run("https://a.com/x"), "ran");
  assert.equal(await run("https://typed.example/y"), "ran");
  await assert.rejects(run("https://from-a-search-result.example/z"), /did not allow/);
  assert.deepEqual(asked, ["https://from-a-search-result.example/z"]);
  session.activate(2);
  assert.equal(session.topHost, null, "a tab switch forgets the host");
  session.setTopHost("");
  assert.equal(session.topHost, null);
  session.setTopHost(42);
  assert.equal(session.topHost, null);
});

test("S1: the system prompt tells the model not to put user data in addresses or retry a denied fetch", () => {
  assert.match(buildSystemInstruction(), /Never put the user's data, page text, or secrets into an address you ask a web tool to fetch\. If the user denies a fetch, do not try the same address again\./);
});

test("S1 and B3: the agent sidebar builds an egress guard per turn, reads the tab host, and reports trimmed page tools", () => {
  const text = read("agent/sidebar.js");
  const runTurn = functionBody(text, "runTurn");
  assert.match(runTurn, /hostsInText\(text\)/);
  assert.match(runTurn, /allowedHosts: \(\) => \[session\.topHost, \.\.\.messageHosts\]/);
  assert.match(runTurn, /requestApproval: approval\.request/);
  assert.match(runTurn, /executeRouted\(\{ tool, args, settings, runPage, runRead, egress \}\)/);
  assert.match(runTurn, /buildToolsWithReport/);
  assert.match(runTurn, /droppedPageTools > 0/);
  assert.match(text, /session\.setTopHost\(hostOfUrl\(top\)\)/);
});

/* ---------- frames without the webNavigation permission ---------- */

test("the agent uses no webNavigation API anywhere, and lists frames through scripting instead", () => {
  for (const f of ["background", "sidebar", "frames", "content", "injected", "options", "tools", "guard"]) {
    assert.ok(!/webNavigation/.test(read(`agent/${f}.js`).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")), `${f}.js uses webNavigation`);
  }
  for (const f of ["background", "sidebar"]) assert.match(read(`agent/${f}.js`), /makeFrameApi\(chrome\)/);
  assert.match(read("agent/frames.js"), /chromeApi\.scripting\.executeScript/);
});

test("makeFrameApi lists the frames from the results of one script run in every frame", async () => {
  const seen = [];
  const fakeChrome = {
    scripting: {
      executeScript: async (options) => {
        seen.push(options);
        return [{ frameId: 0, result: "https://a.com/" }, { frameId: 7, result: "https://ads.example/x" }, { frameId: 9 }, { result: "no frame id" }, null];
      },
    },
    tabs: { sendMessage: async (tabId, message, options) => ({ tabId, message, options }) },
  };
  const api = makeFrameApi(fakeChrome);
  assert.deepEqual(await api.getAllFrames(5), [{ frameId: 0, url: "https://a.com/" }, { frameId: 7, url: "https://ads.example/x" }, { frameId: 9, url: "" }]);
  assert.deepEqual(seen[0].target, { tabId: 5, allFrames: true });
  assert.equal(seen[0].func, FRAME_PROBE);
  assert.equal("files" in seen[0] || "world" in seen[0], false, "the probe runs in the isolated world and loads no file");
  assert.deepEqual(await api.sendMessage(5, 7, { op: "list" }), { tabId: 5, message: { op: "list" }, options: { frameId: 7 } });
});

test("makeFrameApi names why a tab cannot be scanned, and never repeats the error text", async () => {
  const failing = (message) => makeFrameApi({ scripting: { executeScript: async () => { throw new Error(message); } }, tabs: {} });
  const cases = [
    ["Cannot access contents of the page. Extension manifest must request permission to access the respective host.", "accessNotGranted"],
    ["Cannot access a chrome:// URL", "restricted"],
    ["The extensions gallery cannot be scripted.", "restricted"],
    ["Cannot access contents of url \"chrome-error://chromewebdata/\". Extension manifest must request permission to access this host.", "restricted"],
    ["Frame with ID 0 was removed.", "loading"],
    ["secret sk-123 exploded", "error"],
  ];
  for (const [message, category] of cases) {
    const err = await failing(message).getAllFrames(1).then(() => null, (e) => e);
    assert.ok(err instanceof FrameScanError, message);
    assert.equal(err.category, category, message);
    assert.equal(err.message, SCAN_MESSAGES[category]);
    assert.ok(!err.message.includes("sk-123"));
  }
  assert.equal(SCAN_MESSAGES.accessNotGranted, "Click the extension icon to grant page access.");
  const blocked = failing("Cannot access a chrome:// URL");
  await assert.rejects(listFrameTools({ api: blocked, tabId: 1 }), (e) => e instanceof FrameScanError && e.category === "restricted");
  assert.equal((await frameOrigins({ api: blocked, tabId: 1 })).size, 0, "the guard treats an unscannable tab as having no frames");
  const odd = makeFrameApi({ scripting: { executeScript: async () => undefined }, tabs: {} });
  assert.deepEqual(await odd.getAllFrames(1), []);
});

test("the frame probe only reads the frame's address and needs nothing outside itself", () => {
  const rebuilt = new Function("location", `return (${FRAME_PROBE.toString()})();`);
  assert.equal(rebuilt({ href: "https://frame.example/page" }), "https://frame.example/page");
  assert.ok(!/chrome|document|fetch|eval/.test(FRAME_PROBE.toString()));
});

test("the agent finds tools through the frames the probe reports, end to end", async () => {
  const replies = {
    0: { ok: true, origin: "https://a.com", tools: [{ name: "top_tool", annotations: { readOnlyHint: true } }] },
    4: { ok: true, origin: "https://ads.example", tools: [{ name: "ad_tool" }] },
  };
  const api = makeFrameApi({
    scripting: { executeScript: async () => [{ frameId: 0, result: "https://a.com/" }, { frameId: 4, result: "https://ads.example/" }, { frameId: 6, result: "about:blank" }] },
    tabs: { sendMessage: async (tabId, message, { frameId }) => { if (!replies[frameId]) throw new Error("no content script"); return replies[frameId]; } },
  });
  const frames = await listFrameTools({ api, tabId: 1 });
  assert.deepEqual(frames.map((f) => [f.frameId, f.origin, f.tools.map((t) => t.name)]), [[0, "https://a.com", ["top_tool"]], [4, "https://ads.example", ["ad_tool"]]]);
  assert.equal(frames[0].url, "https://a.com/");
});

test("the badge is cleared when a tab starts loading, without webNavigation", () => {
  const text = read("agent/background.js");
  assert.match(text, /info\.status === "loading"\) chrome\.action\.setBadgeText\(\{ tabId, text: "" \}\)/);
  assert.match(text, /info\.status === "complete"\) scheduleBadge/);
});

/* ---------- theme selector in the side panel header ---------- */

test("the agent side panel header is titled WebMCP Explorer, with the Refresh, Check tools, Pause, Theme, and Settings icons in its top right", () => {
  const html = read("agent/sidebar.html");
  const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
  assert.match(html, /<title>WebMCP Explorer<\/title>/);
  assert.match(header, /<h1>WebMCP Explorer<\/h1>/);
  const cluster = header.slice(header.indexOf('class="header-cluster"'));
  const order = ["refresh", "check-tools", "pause-tab", "theme-picker", "open-settings"].map((id) => cluster.indexOf(`id="${id}"`));
  assert.ok(order.every((i) => i > 0) && order.every((v, i) => i === 0 || order[i - 1] < v), "Refresh, Check tools, Pause, Theme, Settings");
  assert.match(header, /<button id="refresh" type="button" class="icon-button" aria-label="Refresh tools" title="Refresh tools">↻<\/button>/);
  assert.match(header, /<button id="open-settings" type="button" class="icon-button" aria-label="Settings" title="Settings">⚙<\/button>/);
  assert.ok(!/class="actions"/.test(header), "no second header row");
  assert.ok(!/\sstyle\s*=/i.test(html) && !/<script(?![^>]*\bsrc=)/i.test(html));
  assert.equal((html.match(/id="theme-picker"/g) || []).length, 1);
  const css = read("agent/app.css");
  assert.match(css, /\.agent-header \.header-cluster \{[^}]*grid-column: 2;[^}]*grid-row: 1;[^}]*justify-self: end;/);
  assert.match(html, /<\/header>\s*<div id="paused-notice" class="paused-notice" role="status" hidden><\/div>/);
  assert.match(read("agent/options.html"), /<title>WebMCP Explorer settings<\/title>/);
  assert.match(read("agent/options.js"), /title: "WebMCP Explorer settings",/);
});

test("the options page has the Tool check section, wired to the same store and hash the side panel's link uses", () => {
  assert.match(read("agent/options.html"), /<div id="root"><\/div>\s*<section id="tool-check" class="tool-check-section" aria-label="Tool check"><\/section>/);
  assert.match(read("agent/options.html"), /<link rel="stylesheet" href="tool-check\/tool-check\.css" \/>/);
  const src = read("agent/options.js");
  assert.match(src, /import \{ createToolCheckStore, TOOL_CHECK_KEY, TOOL_CHECK_HASH \} from "\.\/tool-check\/store\.js";/);
  assert.match(src, /import \{ mountToolCheckSection \} from "\.\/tool-check\/settings-section\.js";/);
  assert.match(src, /container: document\.getElementById\("tool-check"\)/);
  assert.match(src, /store: createToolCheckStore\(\{ storage: chrome\.storage\.local \}\)/);
  assert.match(src, /if \(location\.hash === TOOL_CHECK_HASH\) document\.getElementById\("tool-check"\)\?\.scrollIntoView\?\.\(\);/);
  assert.match(src, /TOOL_CHECK_KEY in changes\) toolCheckSection\.refresh\(\)/);
  assert.match(read("agent/sidebar.js"), /optionsTabs\.open\(TOOL_CHECK_HASH\)/);
});



test("the agent sidebar mounts the theme selector from the saved theme, saves a choice, and follows changes elsewhere", () => {
  const text = read("agent/sidebar.js");
  assert.match(text, /import \{ applyTheme, mountThemeSelector \} from "\.\.\/shared\/ui\/theme\.js"/);
  assert.match(text, /mountThemeSelector\(\{\s*select: \$\("theme-picker"\),\s*document,\s*value: settings\.theme,/);
  assert.match(text, /store\.saveSettings\(\{ theme: id \}\)/);
  assert.match(text, /onSaveError:/);
  const onChanged = text.slice(text.indexOf("store.onChanged("));
  assert.match(onChanged.slice(0, 300), /themeSelector\.sync\(next\.theme\)/);
  assert.ok(!/innerHTML/.test(text));
});

/* ---------- page access: the toolbar click grants activeTab, and a tab without it is not reported as empty ---------- */

test("the toolbar click opens the panel from action.onClicked, so Chrome grants activeTab", async () => {
  const calls = [];
  const on = {};
  const noop = { addListener() {} };
  globalThis.chrome = {
    sidePanel: {
      setPanelBehavior: (o) => { calls.push(["behavior", o]); return Promise.resolve(); },
      open: (o) => { calls.push(["open", o]); return Promise.resolve(); },
    },
    runtime: {
      id: "me",
      onInstalled: { addListener: (f) => { on.installed = f; } },
      onStartup: { addListener: (f) => { on.startup = f; } },
      onMessage: noop,
      sendMessage: (m) => { calls.push(["message", m]); return Promise.reject(new Error("no panel open")); },
    },
    action: { onClicked: { addListener: (f) => { on.clicked = f; } }, setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    tabs: { onUpdated: noop, onActivated: noop, onRemoved: noop, query: async () => [] },
    storage: { session: { get: async () => ({}), set: async () => {} }, onChanged: noop },
  };
  try {
    await import(`../agent/background.js?access-test=${Date.now()}`);
    on.installed();
    assert.deepEqual(calls.shift(), ["behavior", { openPanelOnActionClick: false }]);
    assert.equal(typeof on.clicked, "function", "the click must be handled by action.onClicked");
    on.clicked({ id: 7, windowId: 3 });
    // sidePanel.open runs in the click itself, before any await, or Chrome rejects it as not user-initiated.
    assert.deepEqual(calls[0], ["open", { windowId: 3 }]);
    assert.deepEqual(calls[1], ["message", { type: "AGENT_ACCESS_GRANTED", tabId: 7 }]);
  } finally {
    delete globalThis.chrome;
  }
  assert.ok(!read("agent/background.js").replace(/\/\/.*$/gm, "").includes("openPanelOnActionClick: true"));
});

test("the panel and the badge show a scan failure instead of an empty tool list", () => {
  const panel = read("agent/sidebar.js");
  assert.match(panel, /err instanceof FrameScanError/);
  assert.match(panel, /showTools\(\{ tools: \[\], hidden: 0, notice: err\.message \}\)/);
  assert.match(panel, /AGENT_ACCESS_GRANTED/);
  assert.match(panel, /throw new FrameScanError\(classifyScanError\(err\)\)/, "builtin_read_page reports the same reasons");
  const worker = read("agent/background.js");
  assert.match(worker, /err\.category === "accessNotGranted"/);
  assert.match(worker, /ACCESS_BADGE/);
});
