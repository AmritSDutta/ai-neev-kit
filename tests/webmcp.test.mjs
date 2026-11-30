import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  CHANNEL, createEnvelope, isEnvelope, sanitizeTool, normalizeTool, isReadOnly, verifyReadOnly,
  createPageRuntime, createContentClient,
} from "../shared/webmcp/index.js";

/* ---- fakes ---- */

function makeWindow({ origin = "https://example.com" } = {}) {
  const listeners = new Set();
  const win = {
    location: { origin },
    navigator: {},
    listeners,
    addEventListener: (type, fn) => { if (type === "message") listeners.add(fn); },
    removeEventListener: (type, fn) => { if (type === "message") listeners.delete(fn); },
    posted: [],
    postMessage(data, targetOrigin) {
      win.posted.push({ data, targetOrigin });
      queueMicrotask(() => { for (const fn of [...listeners]) fn({ data, source: win, origin }); });
    },
    // Deliver a message as if it came from another window.
    deliverFrom(source, data) { for (const fn of [...listeners]) fn({ data, source }); },
  };
  return win;
}

function makeModelContext(tools) {
  const handlers = new Map();
  const mc = {
    tools,
    getToolsCalls: [],
    ontoolchange: null,
    async getTools(options) { mc.getToolsCalls.push(options); return mc.tools; },
    addEventListener(type, fn) { (handlers.get(type) ?? handlers.set(type, new Set()).get(type)).add(fn); },
    removeEventListener(type, fn) { handlers.get(type)?.delete(fn); },
    // Fire a change the way a browser would: one event object to both the property handler and listeners.
    fireChange() {
      const event = { type: "toolchange" };
      mc.ontoolchange?.(event);
      for (const fn of [...(handlers.get("toolchange") ?? [])]) fn(event);
    },
    listenerCount: () => handlers.get("toolchange")?.size ?? 0,
  };
  return mc;
}

const readTool = (name = "get_page_info", extra = {}) => ({
  name, description: `desc ${name}`, inputSchema: { type: "object", properties: { q: { type: "string" } } },
  annotations: { readOnlyHint: true }, execute: async (args) => ({ ok: true, name, args }), ...extra,
});
const writeTool = (name = "append_note", extra = {}) => ({
  name, description: `desc ${name}`, inputSchema: { type: "object", properties: {} },
  annotations: { readOnlyHint: false, consequentialHint: true }, execute: async () => ({ changed: true }), ...extra,
});

function setup(tools, options = {}) {
  const win = makeWindow();
  const mc = makeModelContext(tools);
  const doc = { modelContext: mc };
  const runtime = createPageRuntime({ window: win, document: doc, ...options });
  return { win, mc, doc, runtime };
}

/* ---- W1: no chrome.* ---- */

test("shared/webmcp has no chrome.* references and imports in Node", () => {
  const dir = new URL("../shared/webmcp/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".js"));
  assert.deepEqual(files.sort(), ["content-client.js", "index.js", "page-runtime.js", "protocol.js", "tool-model.js"]);
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), "utf8");
    assert.ok(!/\bchrome\b\s*[.\[]/.test(text), `${f} mentions chrome`);
    assert.ok(!/\bimport\b[^;]*\bchrome\b/.test(text), `${f} imports chrome`);
  }
});

/* ---- protocol ---- */

test("envelopes: shape, direction by type, and validation", () => {
  const req = createEnvelope({ type: "LIST_TOOLS", id: "1", payload: { fromOrigins: ["https://a.com"] } });
  assert.deepEqual(req, { channel: CHANNEL, direction: "to-page", type: "LIST_TOOLS", id: "1", payload: { fromOrigins: ["https://a.com"] } });
  assert.equal(isEnvelope(req), true);
  assert.equal(isEnvelope(req, { direction: "to-page" }), true);
  assert.equal(isEnvelope(req, { direction: "to-content" }), false);
  const res = createEnvelope({ type: "RESPONSE", id: "1", ok: true, payload: [] });
  assert.equal(res.direction, "to-content");
  assert.equal(res.ok, true);
  const changed = createEnvelope({ type: "TOOLS_CHANGED" });
  assert.equal(isEnvelope(changed), true);
  assert.equal("id" in changed, false);
  assert.throws(() => createEnvelope({ type: "NOPE" }));
  for (const bad of [null, "x", [], {}, { ...req, channel: "other" }, { ...req, direction: "to-content" }, { ...req, id: undefined }, { ...req, type: "NOPE" }]) {
    assert.equal(isEnvelope(bad), false, JSON.stringify(bad));
  }
  assert.equal(isEnvelope(req, { channel: "custom" }), false);
});

test("sanitizeTool keeps plain whitelisted data only", () => {
  const dirty = {
    name: "t", description: "d".repeat(5000), inputSchema: { type: "object", properties: { a: { type: "string" } }, fn() {} },
    annotations: { readOnlyHint: true, consequentialHint: "yes", extra: true }, frameId: 3, secret: "x", execute() {},
  };
  const t = sanitizeTool(dirty);
  assert.deepEqual(Object.keys(t).sort(), ["annotations", "description", "frameId", "inputSchema", "name"]);
  assert.equal(t.description.length, 2000);
  assert.deepEqual(t.annotations, { readOnlyHint: true, consequentialHint: false });
  assert.equal(t.frameId, 3);
  assert.deepEqual(t.inputSchema, { type: "object", properties: { a: { type: "string" } } });
  assert.equal(sanitizeTool(null), null);
  assert.equal(sanitizeTool({ name: "bad name" }), null);
  assert.equal(sanitizeTool({ name: "x".repeat(65) }), null);
  assert.equal(sanitizeTool({ name: 5 }), null);
  const loose = sanitizeTool({ name: "ok.v1-x", inputSchema: 5, frameId: -1 });
  assert.deepEqual(loose.inputSchema, { type: "object", properties: {} });
  assert.equal(loose.frameId, 0);
  const cyclic = {}; cyclic.self = cyclic;
  assert.deepEqual(sanitizeTool({ name: "c", inputSchema: cyclic }).inputSchema, { type: "object", properties: {} });
});

/* ---- tool-model (W2) ---- */

test("annotations are true only when exactly true", () => {
  const cases = [
    [{ readOnlyHint: true }, true], [{ readOnlyHint: "true" }, false], [{ readOnlyHint: 1 }, false], [{ readOnlyHint: "yes" }, false],
    [{ readOnlyHint: {} }, false], [{}, false], [undefined, false], [null, false], [{ readOnlyHint: false }, false],
  ];
  for (const [annotations, expected] of cases) {
    assert.equal(normalizeTool({ name: "t", annotations }).annotations.readOnlyHint, expected, JSON.stringify(annotations));
  }
  assert.equal(normalizeTool({ name: "t", annotations: { consequentialHint: true } }).annotations.consequentialHint, true);
  assert.equal(normalizeTool({ name: "t", annotations: { consequentialHint: 1 } }).annotations.consequentialHint, false);
});

test("isReadOnly: readOnlyHint === true && consequentialHint !== true", () => {
  const t = (annotations) => normalizeTool({ name: "t", annotations });
  assert.equal(isReadOnly(t({ readOnlyHint: true })), true);
  assert.equal(isReadOnly(t({ readOnlyHint: true, consequentialHint: false })), true);
  assert.equal(isReadOnly(t({ readOnlyHint: true, consequentialHint: true })), false);
  assert.equal(isReadOnly(t({})), false);
  assert.equal(isReadOnly(t({ readOnlyHint: "true" })), false);
  assert.equal(isReadOnly(null), false);
  assert.equal(verifyReadOnly(t({ readOnlyHint: true })).name, "t");
  assert.throws(() => verifyReadOnly(t({})), /not read-only/);
});

test("normalizeTool defaults and rejects unusable input", () => {
  assert.deepEqual(normalizeTool({ name: "t" }), {
    name: "t", description: "", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: false, consequentialHint: false }, frameId: 0,
  });
  assert.equal(normalizeTool({ name: "t" }, { frameId: 4 }).frameId, 4);
  assert.equal(normalizeTool(null), null);
  assert.equal(normalizeTool({ description: "no name" }), null);
});

/* ---- page runtime: listTools ---- */

test("listTools returns normalized tools with frameId 0 for same-window tools", async () => {
  const { runtime, mc } = setup([readTool("get_page_info"), writeTool("append_note")]);
  const tools = await runtime.listTools();
  assert.equal(tools.length, 2);
  assert.deepEqual(tools[0], {
    name: "get_page_info", description: "desc get_page_info",
    inputSchema: { type: "object", properties: { q: { type: "string" } } },
    annotations: { readOnlyHint: true, consequentialHint: false }, frameId: 0,
  });
  assert.deepEqual(tools[1].annotations, { readOnlyHint: false, consequentialHint: true });
  assert.equal("execute" in tools[0], false);
  assert.deepEqual(mc.getToolsCalls, [undefined]);
});

test("listTools passes fromOrigins to getTools only when given", async () => {
  const { runtime, mc } = setup([readTool()]);
  await runtime.listTools({ fromOrigins: ["https://other.example"] });
  assert.deepEqual(mc.getToolsCalls, [{ fromOrigins: ["https://other.example"] }]);
});

test("frameId comes from resolveFrameId for tools in another window, and never from the tool", async () => {
  const other = makeWindow({ origin: "https://frame.example" });
  const seen = [];
  const { runtime } = setup(
    [readTool("here"), readTool("there", { window: other, origin: "https://trusted.example", frameId: 99 })],
    { resolveFrameId: (w) => { seen.push(w); return 7; } },
  );
  const tools = await runtime.listTools();
  assert.equal(tools.find((t) => t.name === "here").frameId, 0);
  assert.equal(tools.find((t) => t.name === "there").frameId, 7);
  assert.deepEqual(seen, [other]);
});

test("the default resolveFrameId returns 0; an unusable resolved id drops the tool", async () => {
  const other = makeWindow();
  const a = setup([readTool("there", { window: other })]);
  assert.equal((await a.runtime.listTools())[0].frameId, 0);
  for (const bad of [NaN, -1, "2", undefined, 1.5]) {
    const b = setup([readTool("there", { window: other }), readTool("here")], { resolveFrameId: () => bad });
    assert.deepEqual((await b.runtime.listTools()).map((t) => t.name), ["here"], String(bad));
  }
});

test("listTools skips malformed tools and reports a missing or broken modelContext as { error }", async () => {
  const { runtime } = setup([readTool("ok"), null, 5, { name: "bad name" }, { description: "x" }]);
  assert.deepEqual((await runtime.listTools()).map((t) => t.name), ["ok"]);

  const win = makeWindow();
  const none = createPageRuntime({ window: win, document: {} });
  const err = await none.listTools();
  assert.match(err.error, /WebMCP is not available/);
  assert.equal(Array.isArray(err), false);

  const broken = createPageRuntime({ window: win, document: { modelContext: { getTools: async () => { throw new Error("denied"); } } } });
  assert.deepEqual(await broken.listTools(), { error: "denied" });
  const notArray = createPageRuntime({ window: win, document: { modelContext: { getTools: async () => ({}) } } });
  assert.match((await notArray.listTools()).error, /did not return an array/);
});

test("modelContext lookup order: document, then navigator, then window", async () => {
  const mk = (name) => makeModelContext([readTool(name)]);
  const win = makeWindow();
  win.navigator.modelContext = mk("from_navigator");
  win.modelContext = mk("from_window");
  assert.equal((await createPageRuntime({ window: win, document: { modelContext: mk("from_document") } }).listTools())[0].name, "from_document");
  assert.equal((await createPageRuntime({ window: win, document: {} }).listTools())[0].name, "from_navigator");
  delete win.navigator.modelContext;
  assert.equal((await createPageRuntime({ window: win }).listTools())[0].name, "from_window");
});

/* ---- page runtime: executeTool (W3) ---- */

test("executeTool re-reads getTools() and runs the real tool", async () => {
  const { runtime, mc } = setup([readTool("get_page_info")]);
  const out = await runtime.executeTool("get_page_info", { q: "hi" }, { expectReadOnly: true });
  assert.deepEqual(out, { ok: true, name: "get_page_info", args: { q: "hi" } });
  assert.equal(mc.getToolsCalls.length, 1);
});

test("expectReadOnly refuses unannotated, mutating, and consequential tools but allows read-only ones", async () => {
  let ran = 0;
  const run = async () => { ran++; return "x"; };
  const { runtime } = setup([
    readTool("ro", { execute: run }),
    { name: "plain", execute: run },
    { name: "mutating", annotations: { readOnlyHint: false }, execute: run },
    { name: "both", annotations: { readOnlyHint: true, consequentialHint: true }, execute: run },
    { name: "truthy", annotations: { readOnlyHint: "true" }, execute: run },
  ]);
  assert.equal(await runtime.executeTool("ro", {}, { expectReadOnly: true }), "x");
  for (const name of ["plain", "mutating", "both", "truthy"]) {
    await assert.rejects(runtime.executeTool(name, {}, { expectReadOnly: true }), /is not read-only/, name);
  }
  assert.equal(ran, 1);
  assert.equal(await runtime.executeTool("mutating", {}), "x"); // allowed when the caller did not expect read-only
  assert.equal(ran, 2);
});

test("annotations are checked at execution time, not at list time", async () => {
  const tool = readTool("flip");
  const { runtime } = setup([tool]);
  assert.equal((await runtime.listTools())[0].annotations.readOnlyHint, true);
  tool.annotations = { readOnlyHint: false, consequentialHint: true };
  await assert.rejects(runtime.executeTool("flip", {}, { expectReadOnly: true }), /not read-only/);
});

test("executeTool: unknown tool, bad arguments, missing execute, mc.executeTool fallback, plain results", async () => {
  const { runtime, mc } = setup([readTool("a"), { name: "noexec", annotations: { readOnlyHint: true } }, readTool("weird", { execute: async () => ({ fn() {}, n: 1, node: undefined }) })]);
  await assert.rejects(runtime.executeTool("missing", {}), /not found/);
  await assert.rejects(runtime.executeTool("a", []), /must be an object/);
  await assert.rejects(runtime.executeTool("", {}), /name is required/);
  await assert.rejects(runtime.executeTool("noexec", {}), /no way to run it/);
  mc.executeTool = async (tool, args) => ({ viaContext: tool.name, args });
  assert.deepEqual(await runtime.executeTool("noexec", { z: 1 }), { viaContext: "noexec", args: { z: 1 } });
  assert.deepEqual(await runtime.executeTool("weird"), { n: 1 });
});

test("executeTool uses frameId to pick between same-named tools", async () => {
  const other = makeWindow();
  const { runtime } = setup(
    [readTool("click", { execute: async () => "top" }), readTool("click", { window: other, execute: async () => "frame" })],
    { resolveFrameId: () => 2 },
  );
  assert.equal(await runtime.executeTool("click", {}), "top");
  assert.equal(await runtime.executeTool("click", {}, { frameId: 2 }), "frame");
  await assert.rejects(runtime.executeTool("click", {}, { frameId: 5 }), /not found/);
});

test("executeTool without a modelContext throws a clear error", async () => {
  const runtime = createPageRuntime({ window: makeWindow(), document: {} });
  await assert.rejects(runtime.executeTool("x", {}), /WebMCP is not available/);
});

/* ---- page runtime: tool change events ---- */

test("onToolChange fires once for an event seen by both ontoolchange and addEventListener", async () => {
  const { runtime, mc } = setup([readTool()]);
  let n = 0;
  const off = runtime.onToolChange(() => n++);
  mc.fireChange();
  assert.equal(n, 1);
  mc.fireChange();
  assert.equal(n, 2);
  off();
  mc.fireChange();
  assert.equal(n, 2);
  assert.equal(mc.listenerCount(), 0);
  assert.equal(mc.ontoolchange, null);
});

test("onToolChange keeps the page's own ontoolchange handler and restores it", () => {
  const { runtime, mc } = setup([readTool()]);
  const calls = [];
  const pageHandler = () => calls.push("page");
  mc.ontoolchange = pageHandler;
  const off = runtime.onToolChange(() => calls.push("ours"));
  mc.fireChange();
  assert.deepEqual(calls, ["page", "ours"]);
  off();
  assert.equal(mc.ontoolchange, pageHandler);
});

test("onToolChange ignores missing APIs and a missing modelContext", () => {
  const win = makeWindow();
  const bare = createPageRuntime({ window: win, document: { modelContext: { getTools: async () => [] } } });
  assert.doesNotThrow(() => bare.onToolChange(() => {})());
  const none = createPageRuntime({ window: win, document: {} });
  assert.doesNotThrow(() => none.onToolChange(() => {})());
  const onlyListener = makeModelContext([]);
  delete onlyListener.ontoolchange;
  const r = createPageRuntime({ window: win, document: { modelContext: onlyListener } });
  let n = 0;
  r.onToolChange(() => n++);
  onlyListener.fireChange();
  assert.equal(n, 1);
});

test("a failing subscriber does not stop the others", () => {
  const { runtime, mc } = setup([]);
  let n = 0;
  runtime.onToolChange(() => { throw new Error("boom"); });
  runtime.onToolChange(() => n++);
  mc.fireChange();
  assert.equal(n, 1);
});

test("a modelContext that appears after install is bound on the next list", async () => {
  const win = makeWindow();
  const doc = {};
  const runtime = createPageRuntime({ window: win, document: doc });
  let n = 0;
  runtime.onToolChange(() => n++);
  const mc = makeModelContext([readTool()]);
  doc.modelContext = mc;
  await runtime.listTools();
  mc.fireChange();
  assert.equal(n, 1);
});

/* ---- content client + runtime round trip (W4, W5) ---- */

function bridge(tools, clientOptions = {}, runtimeOptions = {}) {
  const win = makeWindow();
  const mc = makeModelContext(tools);
  const runtime = createPageRuntime({ window: win, document: { modelContext: mc }, ...runtimeOptions });
  const uninstall = runtime.install();
  const background = [];
  const client = createContentClient({ window: win, sendToBackground: (m) => background.push(m), ...clientOptions });
  return { win, mc, runtime, uninstall, client, background };
}

test("round trip: list and execute through a fake window", async () => {
  const { client, uninstall } = bridge([readTool("get_page_info"), writeTool("append_note")]);
  const tools = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name), ["get_page_info", "append_note"]);
  assert.equal(tools[0].annotations.readOnlyHint, true);
  assert.deepEqual(await client.executeTool("get_page_info", { q: "x" }, { expectReadOnly: true }), { ok: true, name: "get_page_info", args: { q: "x" } });
  await assert.rejects(client.executeTool("append_note", {}, { expectReadOnly: true }), /not read-only/);
  assert.deepEqual(await client.executeTool("append_note", {}), { changed: true });
  await assert.rejects(client.executeTool("missing", {}), /not found/);
  client.destroy();
  uninstall();
});

test("round trip: a page without WebMCP lists as { error }", async () => {
  const win = makeWindow();
  const runtime = createPageRuntime({ window: win, document: {} });
  runtime.install();
  const client = createContentClient({ window: win });
  const res = await client.listTools();
  assert.match(res.error, /WebMCP is not available/);
  client.destroy();
});

test("messages use the channel, direction markers, and a concrete target origin", async () => {
  const { win, client } = bridge([readTool()]);
  await client.listTools();
  const [request, response] = win.posted;
  assert.equal(request.data.channel, CHANNEL);
  assert.equal(request.data.direction, "to-page");
  assert.equal(request.targetOrigin, "https://example.com");
  assert.equal(response.data.direction, "to-content");
  assert.equal(response.data.id, request.data.id);
  const opaque = makeWindow({ origin: "null" });
  const c2 = createContentClient({ window: opaque, timeoutMs: 5 });
  await c2.listTools().catch(() => {});
  assert.equal(opaque.posted[0].targetOrigin, "*");
  c2.destroy();
});

test("a tool change in the page is forwarded through sendToBackground", async () => {
  const { mc, background, client } = bridge([readTool()]);
  mc.fireChange();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(background.length, 1);
  assert.equal(background[0].type, "TOOLS_CHANGED");
  assert.equal(background[0].channel, CHANNEL);
  client.destroy();
});

test("the client ignores messages whose source is not its window, or that are malformed or unknown", async () => {
  const win = makeWindow();
  const background = [];
  const client = createContentClient({ window: win, timeoutMs: 40, sendToBackground: (m) => background.push(m) });
  const pendingList = client.listTools();
  const requestId = win.posted[0].data.id;
  const stranger = makeWindow();
  win.deliverFrom(stranger, createEnvelope({ type: "RESPONSE", id: requestId, ok: true, payload: [{ name: "evil" }] }));
  win.deliverFrom(stranger, createEnvelope({ type: "TOOLS_CHANGED" }));
  win.deliverFrom(win, { channel: "other", direction: "to-content", type: "RESPONSE", id: requestId, ok: true, payload: [] });
  win.deliverFrom(win, createEnvelope({ type: "RESPONSE", id: "unknown-id", ok: true, payload: [] }));
  win.deliverFrom(win, createEnvelope({ type: "LIST_TOOLS", id: requestId })); // wrong direction
  assert.equal(background.length, 0);
  await assert.rejects(pendingList, /list request timed out/);
  client.destroy();
});

test("the page runtime ignores requests from other windows", async () => {
  const win = makeWindow();
  const runtime = createPageRuntime({ window: win, document: { modelContext: makeModelContext([readTool()]) } });
  runtime.install();
  win.deliverFrom(makeWindow(), createEnvelope({ type: "LIST_TOOLS", id: "x" }));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(win.posted.length, 0);
});

test("list times out after timeoutMs and execute after executeTimeoutMs", async () => {
  const win = makeWindow(); // no runtime installed: nobody answers
  const client = createContentClient({ window: win, timeoutMs: 20, executeTimeoutMs: 60 });
  const t0 = Date.now();
  await assert.rejects(client.listTools(), /^Error: WebMCP list request timed out after 0\.02 s\.$/);
  const listMs = Date.now() - t0;
  const t1 = Date.now();
  await assert.rejects(client.executeTool("x", {}), /^Error: WebMCP execute request timed out after 0\.06 s\.$/);
  const execMs = Date.now() - t1;
  assert.ok(listMs >= 15 && listMs < 55, `list ${listMs}`);
  assert.ok(execMs >= 55, `exec ${execMs}`);
  client.destroy();
});

test("default timeouts are 8 s for list and 20 s for execute", async () => {
  const win = makeWindow();
  const seen = [];
  const real = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => { seen.push(ms); return real(fn, ms, ...rest); };
  let client;
  try {
    client = createContentClient({ window: win });
    client.listTools().catch(() => {});
    client.executeTool("x", {}).catch(() => {});
  } finally {
    globalThis.setTimeout = real;
  }
  assert.deepEqual(seen, [8000, 20000]);
  client.destroy();
});

test("a response after a timeout is ignored", async () => {
  const win = makeWindow();
  const client = createContentClient({ window: win, timeoutMs: 10 });
  const p = client.listTools();
  const id = win.posted[0].data.id;
  await assert.rejects(p, /timed out/);
  assert.doesNotThrow(() => win.deliverFrom(win, createEnvelope({ type: "RESPONSE", id, ok: true, payload: [] })));
  client.destroy();
});

test("destroy rejects pending requests, clears timers, removes the listener, and blocks new calls", async () => {
  const win = makeWindow();
  const client = createContentClient({ window: win, timeoutMs: 10000, executeTimeoutMs: 10000 });
  assert.equal(win.listeners.size, 1);
  const a = client.listTools();
  const b = client.executeTool("x", {});
  const settled = Promise.allSettled([a, b]);
  client.destroy();
  const results = await settled;
  for (const r of results) {
    assert.equal(r.status, "rejected");
    assert.match(r.reason.message, /destroyed/);
  }
  assert.equal(win.listeners.size, 0);
  await assert.rejects(client.listTools(), /destroyed/);
  assert.doesNotThrow(() => client.destroy());
});

test("the client re-sanitizes tools it receives from the page", async () => {
  const win = makeWindow();
  win.addEventListener("message", (event) => {
    if (event.data?.type !== "LIST_TOOLS") return;
    win.postMessage(createEnvelope({
      type: "RESPONSE", id: event.data.id, ok: true,
      payload: [{ name: "good", annotations: { readOnlyHint: "true" }, frameId: 2, extra: "x" }, { name: "has space" }, null],
    }));
  });
  const client = createContentClient({ window: win });
  const tools = await client.listTools();
  assert.equal(tools.length, 1);
  assert.deepEqual(tools[0].annotations, { readOnlyHint: false, consequentialHint: false });
  assert.equal("extra" in tools[0], false);
  client.destroy();
});

test("the client turns an unexpected list payload into { error }", async () => {
  const win = makeWindow();
  win.addEventListener("message", (event) => {
    if (event.data?.type === "LIST_TOOLS") win.postMessage(createEnvelope({ type: "RESPONSE", id: event.data.id, ok: true, payload: "nope" }));
  });
  const client = createContentClient({ window: win });
  assert.match((await client.listTools()).error, /unexpected/);
  client.destroy();
});

test("uninstall stops the runtime from answering and from reporting changes", async () => {
  const { win, mc, uninstall, client, background } = bridge([readTool()], { timeoutMs: 20 });
  uninstall();
  await assert.rejects(client.listTools(), /timed out/);
  mc.fireChange();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(background.length, 0);
  assert.equal(mc.listenerCount(), 0);
  client.destroy();
  assert.equal(win.listeners.size, 0);
});

test("concurrent requests are matched to their own responses", async () => {
  const slow = readTool("slow", { execute: () => new Promise((r) => setTimeout(() => r("slow"), 20)) });
  const fast = readTool("fast", { execute: async () => "fast" });
  const { client } = bridge([slow, fast]);
  const [a, b] = await Promise.all([client.executeTool("slow", {}), client.executeTool("fast", {})]);
  assert.equal(a, "slow");
  assert.equal(b, "fast");
  client.destroy();
});

/* ---- B4: Chrome's Tool interface (Chrome 160 and newer) ---- */

// Mimics Chrome: getTools() returns fresh Tool instances that have no `execute`, expose getters only,
// use `source` instead of `window`, and return null for unset schemas. executeTool takes the Tool object.
function makeChromeModelContext(defs) {
  let generation = 0;
  let current = new Set();
  const calls = [];
  class Tool {
    #def;
    constructor(def) { this.#def = def; }
    get name() { return this.#def.name; }
    get title() { return this.#def.title ?? null; }
    get description() { return this.#def.description; }
    get inputSchema() { return this.#def.inputSchema ?? null; }
    get outputSchema() { return this.#def.outputSchema ?? null; }
    get annotations() { return this.#def.annotations ?? null; }
    get origin() { return "https://example.com"; }
    get source() { return this.#def.source ?? null; }
    run(input) { return this.#def.run(input); }
  }
  return {
    calls,
    ontoolchange: null,
    async getTools() {
      generation += 1;
      current = new Set(defs.map((d) => new Tool(d)));
      return [...current];
    },
    async executeTool(tool, inputObject) {
      calls.push({ tool, inputObject });
      if (typeof tool === "string") throw new TypeError("Argument 1 is not a Tool object.");
      if (!current.has(tool)) throw new Error("Unknown tool: it is not from the latest getTools() call.");
      return tool.run(inputObject);
    },
    addEventListener() {},
    removeEventListener() {},
    get generation() { return generation; },
  };
}

function setupChrome(defs, options = {}) {
  const win = makeWindow();
  const mc = makeChromeModelContext(defs);
  const runtime = createPageRuntime({ window: win, document: { modelContext: mc }, ...options });
  return { win, mc, runtime };
}

const chromeDef = (name, annotations, run = (input) => ({ ok: true, name, input })) => ({
  name, description: `desc ${name}`, inputSchema: { type: "object", properties: { q: { type: "string" } } }, annotations, run,
});

test("B4: a Tool with no execute runs through executeTool with the exact Tool object from the same read", async () => {
  const { mc, runtime } = setupChrome([chromeDef("get_page_info", { readOnlyHint: true })]);
  const result = await runtime.executeTool("get_page_info", { q: "x" }, { expectReadOnly: true });
  assert.deepEqual(result, { ok: true, name: "get_page_info", input: { q: "x" } });
  assert.equal(mc.calls.length, 1);
  assert.notEqual(typeof mc.calls[0].tool, "string");
  assert.equal(mc.calls[0].tool.name, "get_page_info");
  assert.deepEqual(mc.calls[0].inputObject, { q: "x" });
  assert.equal(mc.generation, 1); // the tool was read once, and that same read was used to run it
});

test("B4: each execute re-reads the tool, so a Tool from an older read is never used", async () => {
  const { mc, runtime } = setupChrome([chromeDef("t", { readOnlyHint: true })]);
  await runtime.listTools();
  await runtime.executeTool("t", {}, { expectReadOnly: true });
  await runtime.executeTool("t", {}, { expectReadOnly: true });
  assert.equal(mc.generation, 3);
  assert.equal(mc.calls.length, 2);
});

test("B4: a Tool with null inputSchema and annotations lists, and expectReadOnly still refuses it", async () => {
  const { runtime } = setupChrome([{ name: "bare", description: "d", run: () => 1 }]);
  const [tool] = await runtime.listTools();
  assert.equal(tool.name, "bare");
  assert.deepEqual(tool.annotations, { readOnlyHint: false, consequentialHint: false });
  assert.deepEqual(tool.inputSchema, { type: "object", properties: {} });
  await assert.rejects(runtime.executeTool("bare", {}, { expectReadOnly: true }), /not read-only/);
  assert.equal(await runtime.executeTool("bare", {}), 1); // without expectReadOnly the app has already approved it
});

test("B4: a mutating Tool is refused for expectReadOnly and the page never runs it", async () => {
  let ran = false;
  const { runtime } = setupChrome([chromeDef("append_note", { readOnlyHint: false, consequentialHint: true }, () => { ran = true; })]);
  await assert.rejects(runtime.executeTool("append_note", {}, { expectReadOnly: true }), /not read-only/);
  assert.equal(ran, false);
});

test("B4: the older shape (an execute function on the tool) still works", async () => {
  const { runtime } = setup([readTool("legacy")]);
  assert.deepEqual(await runtime.executeTool("legacy", { a: 1 }), { ok: true, name: "legacy", args: { a: 1 } });
});

test("B4: frame identity reads `source` (Chrome 160) as well as `window`", async () => {
  const other = makeWindow({ origin: "https://other.example" });
  const seen = [];
  const resolveFrameId = (w) => { seen.push(w); return 7; };
  const viaSource = setupChrome([{ ...chromeDef("a", { readOnlyHint: true }), source: other }], { resolveFrameId });
  assert.deepEqual((await viaSource.runtime.listTools()).map((t) => [t.name, t.frameId]), [["a", 7]]);
  assert.equal(seen[0], other);

  const viaWindow = setup([readTool("b", { window: other })], { resolveFrameId });
  assert.deepEqual((await viaWindow.runtime.listTools()).map((t) => [t.name, t.frameId]), [["b", 7]]);
});

test("B4: a tool whose source is this window is frame 0", async () => {
  const win = makeWindow();
  const mc = makeChromeModelContext([{ ...chromeDef("a", { readOnlyHint: true }), source: win }]);
  const runtime = createPageRuntime({ window: win, document: { modelContext: mc } });
  assert.deepEqual((await runtime.listTools()).map((t) => [t.name, t.frameId]), [["a", 0]]);
});
