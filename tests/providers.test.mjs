import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  sendChat, suggestPrompt, assertSecureBaseUrl, capToolResult, http, MAX_TOOL_STEPS,
} from "../shared/llm/providers.js";
import { encodeToolName } from "../shared/llm/schema.js";

const realFetch = globalThis.fetch;
let calls;
let queue;

function reply(body, init = {}) {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: init.statusText ?? (status === 200 ? "OK" : "Error"),
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  };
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
    return typeof next === "function" ? next(url, init) : next;
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const gemini = { llmProvider: "gemini", geminiApiKey: "G-KEY", geminiModel: "gemini-3.8-flash" };
const openai = { llmProvider: "openai", openaiApiKey: "O-KEY", openaiModel: "gpt-6-luna" };
const custom = { llmProvider: "custom", customApiKey: "C-KEY", customBaseUrl: "http://localhost:11434/v1/", customModel: "local" };

const geminiText = (text, usageMetadata) => reply({ candidates: [{ content: { role: "model", parts: [{ text }] } }], usageMetadata });
const geminiCall = (name, args) => reply({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name, args } }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } });
const openaiText = (content, usage) => reply({ choices: [{ message: { role: "assistant", content } }], usage });
const openaiCall = (name, args, id = "call_1") => reply({
  choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } }] } }],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
});

const echoTool = { name: "echo", description: "Echo", inputSchema: { type: "object", properties: { text: { type: "string" } } } };

/* ---- assertSecureBaseUrl ---- */

test("assertSecureBaseUrl accepts https and loopback http, strips trailing slash", () => {
  assert.equal(assertSecureBaseUrl("https://api.openai.com/v1/"), "https://api.openai.com/v1");
  assert.equal(assertSecureBaseUrl("http://localhost:11434/v1"), "http://localhost:11434/v1");
  assert.equal(assertSecureBaseUrl("http://127.0.0.1:8080/v1"), "http://127.0.0.1:8080/v1");
  assert.equal(assertSecureBaseUrl("http://[::1]:8080/v1"), "http://[::1]:8080/v1");
});

test("assertSecureBaseUrl rejects insecure, malformed, and credentialed URLs", () => {
  for (const bad of ["http://example.com/v1", "ftp://example.com", "javascript:alert(1)", "not a url", "", "https://u:p@example.com/v1", "http://localhost.evil.com/v1"]) {
    assert.throws(() => assertSecureBaseUrl(bad), Error, bad);
  }
});

test("sendChat refuses an insecure base URL before any request", async () => {
  await assert.rejects(
    sendChat({ settings: { ...custom, customBaseUrl: "http://example.com/v1" }, message: "hi" }),
    /https/,
  );
  assert.equal(calls.length, 0);
});

test("sendChat requires a configured provider", async () => {
  await assert.rejects(sendChat({ settings: { llmProvider: "gemini", geminiApiKey: "" }, message: "hi" }), /not configured/);
  await assert.rejects(sendChat({ settings: { ...custom, customBaseUrl: "" }, message: "hi" }), /not configured/);
  assert.equal(calls.length, 0);
});

/* ---- Gemini ---- */

test("Gemini request: URL, header-only key, body, history, usage", async () => {
  queue.push(geminiText("hello", { promptTokenCount: 10, candidatesTokenCount: 3, thoughtsTokenCount: 2, totalTokenCount: 15, cachedContentTokenCount: 4 }));
  const result = await sendChat({
    settings: gemini, message: "hi", systemInstruction: "be brief",
    history: [{ role: "user", text: "a" }, { role: "assistant", text: "b" }],
  });
  assert.equal(result.text, "hello");
  assert.deepEqual(result.usage, { promptTokens: 10, completionTokens: 5, totalTokens: 15, cachedTokens: 4 });
  const [c] = calls;
  assert.equal(c.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers["x-goog-api-key"], "G-KEY");
  assert.ok(!c.url.includes("G-KEY"));
  assert.deepEqual(c.body.systemInstruction, { parts: [{ text: "be brief" }] });
  assert.deepEqual(c.body.contents, [
    { role: "user", parts: [{ text: "a" }] },
    { role: "model", parts: [{ text: "b" }] },
    { role: "user", parts: [{ text: "hi" }] },
  ]);
  assert.equal("tools" in c.body, false);
});

test("usage omits cachedTokens when the provider does not report it", async () => {
  queue.push(geminiText("x", { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 }));
  const { usage } = await sendChat({ settings: gemini, message: "hi" });
  assert.deepEqual(usage, { promptTokens: 1, completionTokens: 1, totalTokens: 2 });
});

test("Gemini tool loop resolves names through nameOf and passes the original tool", async () => {
  const pageTool = { ...echoTool, frameId: 4 };
  const nameOf = (t) => encodeToolName(t.frameId, t.name);
  queue.push(geminiCall("_4_echo", { text: "yo" }));
  queue.push(geminiText("done", { promptTokenCount: 5, candidatesTokenCount: 1, totalTokenCount: 6 }));
  const seen = [];
  const result = await sendChat({
    settings: gemini, message: "go", tools: [pageTool], nameOf,
    executeTool: async (tool, args) => { seen.push([tool, args]); return { echoed: args.text }; },
  });
  assert.equal(result.text, "done");
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], pageTool);
  assert.deepEqual(seen[0][1], { text: "yo" });
  assert.equal(calls[0].body.tools[0].functionDeclarations[0].name, "_4_echo");
  const second = calls[1].body.contents;
  assert.deepEqual(second.at(-1), { role: "user", parts: [{ functionResponse: { name: "_4_echo", response: { result: { echoed: "yo" } } } }] });
  assert.equal(result.usage.totalTokens, 8);
});

test("Gemini: executeTool errors go back to the model and the loop continues", async () => {
  queue.push(geminiCall("echo", {}));
  queue.push(geminiText("sorry", {}));
  const result = await sendChat({ settings: gemini, message: "go", tools: [echoTool], executeTool: async () => { throw new Error("denied"); } });
  assert.equal(result.text, "sorry");
  assert.deepEqual(calls[1].body.contents.at(-1).parts[0].functionResponse.response, { error: "denied" });
});

test("an unknown tool name returns an error to the model without calling executeTool", async () => {
  queue.push(geminiCall("nope", {}));
  queue.push(geminiText("ok", {}));
  let ran = false;
  await sendChat({ settings: gemini, message: "go", tools: [echoTool], executeTool: async () => { ran = true; } });
  assert.equal(ran, false);
  assert.match(calls[1].body.contents.at(-1).parts[0].functionResponse.response.error, /Unknown tool: nope/);
});

test("Gemini: tool results over 32,000 characters are truncated with a marker", async () => {
  queue.push(geminiCall("echo", {}));
  queue.push(geminiText("ok", {}));
  await sendChat({ settings: gemini, message: "go", tools: [echoTool], executeTool: async () => "a".repeat(40000) });
  const sent = calls[1].body.contents.at(-1).parts[0].functionResponse.response.result;
  assert.equal(sent, `${"a".repeat(32000)}[truncated 8000 chars]`);
});

test("capToolResult stringifies objects and leaves small results alone", () => {
  assert.equal(capToolResult({ a: 1 }).text, '{"a":1}');
  assert.equal(capToolResult("x").truncated, false);
  assert.equal(capToolResult(undefined).text, "null");
  const big = capToolResult({ s: "b".repeat(33000) });
  assert.equal(big.truncated, true);
  assert.match(big.text, /\[truncated \d+ chars\]$/);
});

test("Gemini: the tool loop stops after 8 steps and the last step runs no tool", async () => {
  for (let i = 0; i < 20; i++) queue.push(geminiCall("echo", {}));
  let executed = 0;
  const result = await sendChat({ settings: gemini, message: "go", tools: [echoTool], executeTool: async () => { executed++; return "ok"; } });
  assert.equal(calls.length, MAX_TOOL_STEPS);
  assert.equal(executed, MAX_TOOL_STEPS - 1);
  assert.match(result.text, /Stopped after 8 tool steps/);
});

test("tool declarations sent are capped at the two budgets together (23)", async () => {
  const tools = Array.from({ length: 30 }, (_, i) => ({ ...echoTool, name: `t${i}` }));
  queue.push(geminiText("x", {}));
  await sendChat({ settings: gemini, message: "go", tools, executeTool: async () => "" });
  assert.equal(calls[0].body.tools[0].functionDeclarations.length, 23);
});

test("log receives tool_call and tool_result events", async () => {
  queue.push(geminiCall("echo", { text: "a" }));
  queue.push(geminiText("ok", {}));
  const events = [];
  await sendChat({ settings: gemini, message: "go", tools: [echoTool], executeTool: async () => "r", log: (e) => events.push(e.kind) });
  assert.deepEqual(events, ["tool_call", "tool_result"]);
});

/* ---- OpenAI-compatible ---- */

test("OpenAI request: URL, bearer header, body, usage with cached tokens", async () => {
  queue.push(openaiText("hello", { prompt_tokens: 9, completion_tokens: 2, total_tokens: 11, prompt_tokens_details: { cached_tokens: 6 } }));
  const result = await sendChat({ settings: openai, message: "hi", systemInstruction: "sys", history: [{ role: "assistant", text: "prev" }] });
  assert.equal(result.text, "hello");
  assert.deepEqual(result.usage, { promptTokens: 9, completionTokens: 2, totalTokens: 11, cachedTokens: 6 });
  const [c] = calls;
  assert.equal(c.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(c.init.headers.Authorization, "Bearer O-KEY");
  assert.equal(c.body.model, "gpt-6-luna");
  assert.deepEqual(c.body.messages, [
    { role: "system", content: "sys" },
    { role: "assistant", content: "prev" },
    { role: "user", content: "hi" },
  ]);
});

test("custom provider posts to its own loopback base URL with its own key", async () => {
  queue.push(openaiText("ok", {}));
  await sendChat({ settings: custom, message: "hi" });
  assert.equal(calls[0].url, "http://localhost:11434/v1/chat/completions");
  assert.equal(calls[0].init.headers.Authorization, "Bearer C-KEY");
  assert.equal(calls[0].body.model, "local");
});

test("OpenAI tool loop uses nameOf and sends tool messages", async () => {
  const pageTool = { ...echoTool, frameId: 2 };
  const nameOf = (t) => encodeToolName(t.frameId, t.name);
  queue.push(openaiCall("_2_echo", { text: "yo" }, "call_9"));
  queue.push(openaiText("done", { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 }));
  const seen = [];
  const result = await sendChat({
    settings: openai, message: "go", tools: [pageTool], nameOf,
    executeTool: async (tool, args) => { seen.push([tool, args]); return { ok: true }; },
  });
  assert.equal(result.text, "done");
  assert.equal(seen[0][0], pageTool);
  assert.equal(calls[0].body.tools[0].function.name, "_2_echo");
  const last = calls[1].body.messages.at(-1);
  assert.deepEqual(last, { role: "tool", tool_call_id: "call_9", content: '{"ok":true}' });
  assert.equal(calls[1].body.messages.at(-2).tool_calls[0].id, "call_9");
  assert.equal(result.usage.totalTokens, 6);
});

test("OpenAI: errors, bad arguments, and oversize results", async () => {
  queue.push(openaiCall("echo", "{not json"));
  queue.push(openaiCall("echo", {}));
  queue.push(openaiCall("echo", {}));
  queue.push(openaiText("end", {}));
  const outcomes = [() => { throw new Error("boom"); }, () => "z".repeat(33000)];
  await sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => outcomes.shift()() });
  assert.equal(calls[1].body.messages.at(-1).content, '{"error":"Tool arguments were not valid JSON."}');
  assert.equal(calls[2].body.messages.at(-1).content, '{"error":"boom"}');
  assert.equal(calls[3].body.messages.at(-1).content, `${"z".repeat(32000)}[truncated 1000 chars]`);
});

test("OpenAI: the tool loop stops after 8 steps", async () => {
  for (let i = 0; i < 20; i++) queue.push(openaiCall("echo", {}));
  const result = await sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => "ok" });
  assert.equal(calls.length, MAX_TOOL_STEPS);
  assert.match(result.text, /Stopped after 8 tool steps/);
});

/* ---- Errors, retry, timeout ---- */

test("non-2xx throws a plain error that starts with the provider, redacts the key, and cuts the reason", async () => {
  queue.push(reply(`bad key O-KEY ${"x".repeat(500)}`, { status: 401, statusText: "Unauthorized" }));
  await assert.rejects(sendChat({ settings: openai, message: "hi" }), (err) => {
    assert.match(err.message, /^OpenAI rejected the API key \(HTTP 401\)\. bad key \[redacted\] x+… Check the key in Settings\.$/);
    assert.ok(!err.message.includes("O-KEY"));
    assert.ok(err.message.length < 300);
    assert.equal(err.status, 401);
    return true;
  });
  assert.equal(calls.length, 1);
});

test("retries once on 429 and on 503, not on other statuses", async () => {
  queue.push(reply("slow", { status: 429, statusText: "Too Many" }), openaiText("ok", {}));
  assert.equal((await sendChat({ settings: openai, message: "hi" })).text, "ok");
  assert.equal(calls.length, 2);

  calls.length = 0;
  queue.push(reply("down", { status: 503, statusText: "Unavailable" }), reply("still", { status: 503, statusText: "Unavailable" }));
  await assert.rejects(sendChat({ settings: openai, message: "hi" }), /^Error: OpenAI is busy or unavailable right now \(HTTP 503\)\. still\.$/);
  assert.equal(calls.length, 2);

  calls.length = 0;
  queue.push(reply("nope", { status: 500, statusText: "Server" }));
  await assert.rejects(sendChat({ settings: openai, message: "hi" }), /500/);
  assert.equal(calls.length, 1);
});

test("a request that exceeds the timeout is aborted", async () => {
  http.timeoutMs = 20;
  queue.push((url, init) => new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
  }));
  await assert.rejects(sendChat({ settings: gemini, message: "hi" }), /Gemini request timed out/);
});

test("network errors never include the key", async () => {
  queue.push(() => { throw new Error("connect failed for G-KEY"); });
  await assert.rejects(sendChat({ settings: gemini, message: "hi" }), (err) => !err.message.includes("G-KEY") && /redacted/.test(err.message));
});

/* ---- suggestPrompt ---- */

test("suggestPrompt calls Gemini and returns one short query", async () => {
  queue.push(geminiText('"Find the latest notes"\nextra line'));
  const text = await suggestPrompt({ settings: gemini, tools: [echoTool] });
  assert.equal(text, "Find the latest notes");
  assert.equal(calls[0].init.headers["x-goog-api-key"], "G-KEY");
  assert.match(calls[0].body.contents[0].parts[0].text, /echo/);
});

test("suggestPrompt returns an empty string for non-Gemini providers, missing keys, and failures", async () => {
  assert.equal(await suggestPrompt({ settings: openai, tools: [] }), "");
  assert.equal(await suggestPrompt({ settings: { ...gemini, geminiApiKey: "" }, tools: [] }), "");
  assert.equal(calls.length, 0);
  queue.push(reply("fail", { status: 500, statusText: "Server" }));
  assert.equal(await suggestPrompt({ settings: gemini, tools: [] }), "");
});

/* ---- B1: the timeout covers the response body ---- */

const stalled = (honorsAbort) => (url, init) => ({
  ok: true, status: 200, statusText: "OK",
  json: () => new Promise(() => {}),
  text: () => new Promise((_, reject) => { if (honorsAbort) init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))); }),
});

test("B1: a Gemini response whose body stalls fails with the timeout error", async () => {
  for (const honorsAbort of [true, false]) {
    http.timeoutMs = 40;
    queue.push(stalled(honorsAbort));
    await assert.rejects(sendChat({ settings: gemini, message: "hi" }), /^Error: Gemini request timed out after 0\.04 s\.$/, `honorsAbort=${honorsAbort}`);
  }
});

test("B1: an OpenAI-compatible response whose body stalls fails with the timeout error", async () => {
  http.timeoutMs = 40;
  queue.push(stalled(false));
  await assert.rejects(sendChat({ settings: openai, message: "hi" }), /^Error: OpenAI request timed out after 0\.04 s\.$/);
});

test("B1: a stall in a later tool-loop step also times out, and the tool ran once", async () => {
  http.timeoutMs = 40;
  let ran = 0;
  queue.push(geminiCall("echo", {}));
  queue.push(stalled(false));
  await assert.rejects(
    sendChat({ settings: gemini, message: "go", tools: [echoTool], executeTool: async () => { ran++; return "ok"; } }),
    /timed out/,
  );
  assert.equal(ran, 1);
  assert.equal(calls.length, 2);
});

test("B1: a 429 followed by a stalled body times out, with no extra attempt", async () => {
  http.timeoutMs = 40;
  queue.push(reply("slow", { status: 429, statusText: "Too Many" }), stalled(false));
  await assert.rejects(sendChat({ settings: openai, message: "hi" }), /timed out/);
  assert.equal(calls.length, 2);
});

test("B1: suggestPrompt gives up quietly when the body stalls", async () => {
  http.timeoutMs = 40;
  queue.push(stalled(false));
  assert.equal(await suggestPrompt({ settings: gemini, tools: [] }), "");
});

/* ---- B2: cancelling a turn with a signal ---- */

const isCancelled = (err) => err?.cancelled === true && err.name === "AbortError" && /cancelled/.test(err.message) && !/timed out/.test(err.message);

test("B2: a signal that is already aborted stops the turn before any request", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(sendChat({ settings: gemini, message: "hi", signal: controller.signal }), isCancelled);
  await assert.rejects(sendChat({ settings: openai, message: "hi", signal: controller.signal }), isCancelled);
  assert.equal(calls.length, 0);
});

test("B2: aborting during a tool gives no second model call, for Gemini and for OpenAI", async () => {
  for (const [settings, callReply, textReply] of [[gemini, geminiCall("echo", {}), geminiText("never", {})], [openai, openaiCall("echo", {}), openaiText("never", {})]]) {
    calls.length = 0;
    queue.length = 0;
    queue.push(callReply, textReply);
    const controller = new AbortController();
    let ran = 0;
    await assert.rejects(
      sendChat({ settings, message: "go", tools: [echoTool], signal: controller.signal, executeTool: async () => { ran++; controller.abort(); return "ok"; } }),
      isCancelled,
    );
    assert.equal(ran, 1);
    assert.equal(calls.length, 1, "no further model call");
  }
});

test("B2: aborting during one tool of several starts no further tool", async () => {
  const twoCalls = reply({ candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "echo", args: { n: 1 } } }, { functionCall: { name: "echo", args: { n: 2 } } }] } }] });
  queue.push(twoCalls);
  const controller = new AbortController();
  const seen = [];
  await assert.rejects(
    sendChat({ settings: gemini, message: "go", tools: [echoTool], signal: controller.signal, executeTool: async (t, a) => { seen.push(a.n); controller.abort(); return "ok"; } }),
    isCancelled,
  );
  assert.deepEqual(seen, [1]);
  const openaiTwo = reply({ choices: [{ message: { role: "assistant", content: null, tool_calls: [
    { id: "a", type: "function", function: { name: "echo", arguments: '{"n":1}' } }, { id: "b", type: "function", function: { name: "echo", arguments: '{"n":2}' } },
  ] } }] });
  queue.push(openaiTwo);
  const second = new AbortController();
  const seenOpenai = [];
  await assert.rejects(
    sendChat({ settings: openai, message: "go", tools: [echoTool], signal: second.signal, executeTool: async (t, a) => { seenOpenai.push(a.n); second.abort(); return "ok"; } }),
    isCancelled,
  );
  assert.deepEqual(seenOpenai, [1]);
});

test("B2: aborting during a request in flight rejects at once with a cancel error, not a timeout", async () => {
  for (const settings of [gemini, openai]) {
    http.timeoutMs = 30000;
    const controller = new AbortController();
    queue.push(() => new Promise(() => {})); // headers never arrive
    const pending = sendChat({ settings, message: "hi", signal: controller.signal });
    setTimeout(() => controller.abort(), 10);
    const started = Date.now();
    await assert.rejects(pending, isCancelled);
    assert.ok(Date.now() - started < 1000);
  }
});

test("B2: aborting during a stalled body also cancels", async () => {
  const controller = new AbortController();
  queue.push(() => ({ ok: true, status: 200, statusText: "OK", text: () => new Promise(() => {}) }));
  const pending = sendChat({ settings: gemini, message: "hi", signal: controller.signal });
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(pending, isCancelled);
});

test("B2: a turn cancelled between a 429 and its retry makes no second request", async () => {
  const controller = new AbortController();
  queue.push(() => { controller.abort(); return reply("slow", { status: 429, statusText: "Too Many" }); }, openaiText("never", {}));
  await assert.rejects(sendChat({ settings: openai, message: "hi", signal: controller.signal }), isCancelled);
  assert.equal(calls.length, 1);
});

test("B2: without a signal nothing changes, and a signal that never aborts is harmless", async () => {
  queue.push(openaiText("ok", {}), openaiText("ok2", {}));
  assert.equal((await sendChat({ settings: openai, message: "hi" })).text, "ok");
  assert.equal((await sendChat({ settings: openai, message: "hi", signal: new AbortController().signal })).text, "ok2");
});

/* ---- who answered: provider and model ---- */

test("sendChat reports the provider ID and the model the response names, else the configured model", async () => {
  queue.push(reply({ candidates: [{ content: { role: "model", parts: [{ text: "a" }] } }], modelVersion: "gemini-3.8-flash-001" }));
  assert.deepEqual(await sendChat({ settings: gemini, message: "hi" }).then(({ provider, model }) => ({ provider, model })), { provider: "gemini", model: "gemini-3.8-flash-001" });
  queue.push(geminiText("a", {}));
  assert.equal((await sendChat({ settings: gemini, message: "hi" })).model, "gemini-3.8-flash", "no modelVersion: the configured model");
  queue.push(reply({ choices: [{ message: { role: "assistant", content: "b" } }], model: "gpt-6-luna-2026-11-01" }));
  assert.deepEqual(await sendChat({ settings: openai, message: "hi" }).then(({ provider, model }) => ({ provider, model })), { provider: "openai", model: "gpt-6-luna-2026-11-01" });
  queue.push(openaiText("c", {}));
  assert.deepEqual(await sendChat({ settings: custom, message: "hi" }).then(({ provider, model }) => ({ provider, model })), { provider: "custom", model: "local" });
});
