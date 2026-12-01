// Code review fixes: redirects, tool-call budgets, the opaque origin, rescan limit, and storage access.
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { sendChat, http, MAX_TOOL_CALLS_PER_STEP } from "../shared/llm/providers.js";
import { fetchText } from "../shared/web/http.js";
import { createGuard } from "../agent/guard.js";
import { createTabSession } from "../agent/tab-session.js";
import { createPageBudget, PAGE_READ_BUDGET, PAGE_TOOL_BUDGET } from "../agent/budget.js";
import { nextRescanDelay } from "../agent/rescan.js";
import { restrictStorageAccess } from "../agent/storage-access.js";
import { OPAQUE_ORIGIN } from "../shared/webmcp/protocol.js";
import { createApprovalBar } from "../shared/ui/approval.js";
import { FakeDocument, findAll } from "./dom-fake.mjs";

const realFetch = globalThis.fetch;
let calls;
let queue;

function reply(body, status = 200) {
  return { ok: status < 300, status, statusText: "OK", json: async () => body, text: async () => JSON.stringify(body) };
}

beforeEach(() => {
  calls = [];
  queue = [];
  http.retryDelayMs = 1;
  http.timeoutMs = 30000;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init, body: init?.body ? JSON.parse(init.body) : undefined });
    const next = queue.shift();
    if (!next) throw new Error("unexpected fetch");
    return next;
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const gemini = { llmProvider: "gemini", geminiApiKey: "G-KEY", geminiModel: "gemini-3.8-flash" };
const openai = { llmProvider: "openai", openaiApiKey: "O-KEY", openaiBaseUrl: "https://api.openai.com/v1", openaiModel: "gpt-6-luna" };
const custom = { llmProvider: "custom", customApiKey: "C-KEY", customBaseUrl: "http://localhost:11434/v1/", customModel: "local" };
const echoTool = { name: "echo", description: "Echo", inputSchema: { type: "object", properties: {} } };

const geminiText = (text) => reply({ candidates: [{ content: { role: "model", parts: [{ text }] } }], usageMetadata: {} });
const openaiText = (content) => reply({ choices: [{ message: { role: "assistant", content } }], usage: {} });
const geminiCalls = (n) => reply({
  candidates: [{ content: { role: "model", parts: Array.from({ length: n }, () => ({ functionCall: { name: "echo", args: {} } })) } }],
  usageMetadata: {},
});
const openaiCalls = (n) => reply({
  choices: [{ message: { role: "assistant", content: null, tool_calls: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, type: "function", function: { name: "echo", arguments: "{}" } })) } }],
  usage: {},
});

/* ---------- 1. redirects ---------- */

test("model requests refuse redirects: Gemini, OpenAI, and a custom endpoint", async () => {
  for (const [settings, text] of [[gemini, geminiText], [openai, openaiText], [custom, openaiText]]) {
    queue.push(text("hi"));
    await sendChat({ settings, message: "hello" });
  }
  assert.equal(calls.length, 3);
  for (const c of calls) assert.equal(c.init.redirect, "error");
});

test("fetchText sets redirect to error even when the caller asks to follow", async () => {
  queue.push(reply({ ok: true }));
  await fetchText("https://example.com/", { method: "POST", redirect: "follow" }, 1000);
  assert.equal(calls[0].init.redirect, "error");
});

/* ---------- 2. budgets ---------- */

test("a step with more than 16 Gemini tool calls runs 16 and answers the rest with an error", async () => {
  assert.equal(MAX_TOOL_CALLS_PER_STEP, 16);
  queue.push(geminiCalls(17), geminiText("done"));
  let ran = 0;
  const result = await sendChat({ settings: gemini, message: "go", tools: [echoTool], executeTool: async () => { ran++; return "ok"; } });
  assert.equal(result.text, "done");
  assert.equal(ran, 16);
  const responses = calls[1].body.contents.at(-1).parts;
  assert.equal(responses.length, 17, "every call still gets a response");
  assert.match(responses[16].functionResponse.response.error, /Too many tool calls in one step/);
  assert.equal(responses[15].functionResponse.response.result, "ok");
});

test("a step with more than 16 OpenAI tool calls runs 16 and answers the rest with an error", async () => {
  queue.push(openaiCalls(17), openaiText("done"));
  let ran = 0;
  const result = await sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => { ran++; return "ok"; } });
  assert.equal(result.text, "done");
  assert.equal(ran, 16);
  const toolMessages = calls[1].body.messages.filter((m) => m.role === "tool");
  assert.equal(toolMessages.length, 17, "every tool_call_id gets a tool message");
  assert.equal(toolMessages[16].tool_call_id, "c16");
  assert.match(JSON.parse(toolMessages[16].content).error, /Too many tool calls in one step/);
});

test("exactly 16 tool calls in a step all run", async () => {
  queue.push(geminiCalls(16), geminiText("done"));
  let ran = 0;
  await sendChat({ settings: gemini, message: "go", tools: [echoTool], executeTool: async () => { ran++; return "ok"; } });
  assert.equal(ran, 16);
  assert.ok(calls[1].body.contents.at(-1).parts.every((p) => !p.functionResponse.response.error));
});

test("the page budget allows 10 page reads and 20 page tool calls, then refuses", () => {
  assert.equal(PAGE_READ_BUDGET, 10);
  assert.equal(PAGE_TOOL_BUDGET, 20);
  const budget = createPageBudget();
  for (let i = 0; i < 10; i++) budget.useRead();
  assert.throws(() => budget.useRead(), /Page read budget exceeded for this turn/);
  for (let i = 0; i < 20; i++) budget.useTool();
  assert.throws(() => budget.useTool(), /Page tool budget exceeded for this turn/);
});

test("a new turn gets a new, empty budget", () => {
  const first = createPageBudget();
  for (let i = 0; i < 10; i++) first.useRead();
  assert.throws(() => first.useRead());
  const second = createPageBudget();
  assert.doesNotThrow(() => second.useRead());
});

/* ---------- 3. the opaque origin ---------- */

function guardFor({ origin, choice = "always" }) {
  const session = createTabSession();
  session.activate(1);
  const approvals = [];
  const guard = createGuard({
    session,
    getSettings: () => ({ includeCrossOriginTools: true }),
    refreshFrames: async () => new Map([[0, origin]]),
    execute: async () => "ran",
    requestApproval: async (request) => { approvals.push(request); return choice; },
    timeoutMs: 40,
  });
  const tool = { name: "write", frameId: 0, origin, annotations: { readOnlyHint: false, consequentialHint: true }, inputSchema: { type: "object" } };
  return { guard, session, approvals, tool };
}

test("the opaque origin is the string null", () => {
  assert.equal(OPAQUE_ORIGIN, "null");
});

test('"Always allow" is not remembered for the opaque origin, so every call asks', async () => {
  const { guard, session, approvals, tool } = guardFor({ origin: OPAQUE_ORIGIN });
  assert.equal(await guard.guardedExecute(tool, {}), "ran");
  assert.equal(await guard.guardedExecute(tool, {}), "ran");
  assert.equal(approvals.length, 2);
  assert.equal(session.allowedOrigins.size, 0);
});

test('"Always allow" is still remembered for a normal origin', async () => {
  const { guard, session, approvals, tool } = guardFor({ origin: "https://a.com" });
  await guard.guardedExecute(tool, {});
  await guard.guardedExecute(tool, {});
  assert.equal(approvals.length, 1);
  assert.ok(session.allowedOrigins.has("https://a.com"));
});

const tick = () => new Promise((r) => setTimeout(r, 0));
const buttons = (host) => findAll(host, (n) => n.tagName === "BUTTON").map((b) => b.textContent);

test("the approval bar offers Allow once and Deny only for the opaque origin", async () => {
  const doc = new FakeDocument();
  const host = doc.createElement("div");
  const bar = createApprovalBar({ container: host });
  const pending = bar.request({ tool: { name: "write" }, origin: OPAQUE_ORIGIN, args: {} });
  await tick();
  assert.deepEqual(buttons(host), ["Allow once", "Deny"]);
  assert.ok(host.textContent.includes("no named origin"));
  findAll(host, (n) => n.tagName === "BUTTON" && n.textContent === "Deny")[0].click();
  assert.equal(await pending, "deny");
});

test("the approval bar still offers Always allow for a normal origin", async () => {
  const doc = new FakeDocument();
  const host = doc.createElement("div");
  const bar = createApprovalBar({ container: host });
  const pending = bar.request({ tool: { name: "write" }, origin: "https://a.com", args: {} });
  await tick();
  assert.deepEqual(buttons(host), ["Allow once", "Always allow from this origin", "Deny"]);
  findAll(host, (n) => n.tagName === "BUTTON" && n.textContent === "Deny")[0].click();
  await pending;
});

/* ---------- 4. rescan limit and storage access ---------- */

test("the first rescan waits only for the debounce", () => {
  assert.equal(nextRescanDelay({ now: 10_000, lastRun: undefined }), 300);
});

test("a burst is spread out: no more than one rescan every 1,500 ms", () => {
  assert.equal(nextRescanDelay({ now: 1_100, lastRun: 1_000 }), 1_400);
  assert.equal(nextRescanDelay({ now: 2_000, lastRun: 1_000 }), 500);
});

test("after a quiet period the debounce applies again", () => {
  assert.equal(nextRescanDelay({ now: 5_000, lastRun: 1_000 }), 300);
  assert.equal(nextRescanDelay({ now: 5_000, lastRun: 1_000, debounceMs: 500 }), 500);
});

test("restrictStorageAccess limits local storage to trusted contexts", async () => {
  const seen = [];
  const fake = { storage: { local: { setAccessLevel: async (options) => { seen.push(options); } } } };
  assert.equal(await restrictStorageAccess(fake), true);
  assert.deepEqual(seen, [{ accessLevel: "TRUSTED_CONTEXTS" }]);
});

test("restrictStorageAccess ignores a failure, whether it rejects or throws", async () => {
  assert.equal(await restrictStorageAccess({ storage: { local: { setAccessLevel: async () => { throw new Error("no"); } } } }), false);
  assert.equal(await restrictStorageAccess({ storage: { local: { setAccessLevel: () => { throw new Error("no"); } } } }), false);
  assert.equal(await restrictStorageAccess({ storage: { local: {} } }), false);
  assert.equal(await restrictStorageAccess(undefined), false);
});
