// Bugfix: OpenAI 400 "Function tools with reasoning_effort are not supported for gpt-6-luna ..." whenever a turn
// declares at least one tool. chatOpenAI never set reasoning_effort, so OpenAI applied its own incompatible
// default. See .kiro/specs/openai-reasoning-effort-tools/.
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { sendChat, http } from "../shared/llm/providers.js";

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

const openai = { llmProvider: "openai", openaiApiKey: "O-KEY", openaiBaseUrl: "https://api.openai.com/v1", openaiModel: "gpt-6-luna" };
const custom = { llmProvider: "custom", customApiKey: "C-KEY", customBaseUrl: "http://localhost:11434/v1/", customModel: "local" };
const echoTool = { name: "echo", description: "Echo", inputSchema: { type: "object", properties: { text: { type: "string" } } } };

const openaiText = (content, usage = {}) => reply({ choices: [{ message: { role: "assistant", content } }], usage });

/** The exact body OpenAI returns for the reported bug, trimmed to what matters for the match. */
const REASONING_EFFORT_400 = reply(
  { error: { message: "Function tools with reasoning_effort are not supported for gpt-6-luna in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.", type: "invalid_request_error", param: "reasoning_effort", code: null } },
  { status: 400, statusText: "Bad Request" },
);
const OTHER_400 = reply({ error: { message: "Invalid value for 'model'.", type: "invalid_request_error", param: "model", code: null } }, { status: 400, statusText: "Bad Request" });

/* ---------- bug reproduction (also doubles as the no-tools / custom preservation checks) ---------- */

test("the reported scenario: with the fix, the request already carries reasoning_effort: none and never hits the 400", async () => {
  // Confirmed against unfixed code first: queuing only REASONING_EFFORT_400 (as OpenAI actually replied, with no
  // retry possible) reproduced `OpenAI 400 Bad Request: ... reasoning_effort ...` and showed the sent body had
  // no reasoning_effort key, matching the bug report exactly. With the fix, the first request already includes
  // it, so this single successful reply (no second queued response) is enough.
  queue.push(openaiText("hello, with tools available", {}));
  const result = await sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => ({}) });
  assert.equal(result.text, "hello, with tools available");
  assert.equal(calls.length, 1, "no 400, so no retry was needed");
  assert.equal(calls[0].body.reasoning_effort, "none");
});

/* ---------- P1: reasoning_effort: "none" is added only for openai + declared tools ---------- */

test("P1: OpenAI with declared tools sends reasoning_effort: none", async () => {
  queue.push(openaiText("done", {}));
  await sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => ({}) });
  assert.equal(calls[0].body.reasoning_effort, "none");
  assert.ok(Array.isArray(calls[0].body.tools) && calls[0].body.tools.length === 1);
});

test("P1 negative: OpenAI with no declared tools sends no reasoning_effort, body unchanged from today", async () => {
  queue.push(openaiText("hello", { prompt_tokens: 9, completion_tokens: 2, total_tokens: 11 }));
  await sendChat({ settings: openai, message: "hi", systemInstruction: "sys", history: [{ role: "assistant", text: "prev" }] });
  const body = calls[0].body;
  assert.equal("reasoning_effort" in body, false);
  assert.equal("tools" in body, false);
  assert.deepEqual(Object.keys(body).sort(), ["messages", "model"]);
  assert.deepEqual(body.messages, [
    { role: "system", content: "sys" },
    { role: "assistant", content: "prev" },
    { role: "user", content: "hi" },
  ]);
});

test("P1 negative: an OpenAI-compatible (custom) endpoint never gets reasoning_effort, with or without tools", async () => {
  queue.push(openaiText("ok", {}));
  await sendChat({ settings: custom, message: "hi", tools: [echoTool], executeTool: async () => ({}) });
  assert.equal("reasoning_effort" in calls[0].body, false);
  assert.ok(Array.isArray(calls[0].body.tools));

  queue.push(openaiText("ok2", {}));
  await sendChat({ settings: custom, message: "hi" });
  assert.equal("reasoning_effort" in calls[1].body, false);
});

/* ---------- P2: a 400 naming reasoning_effort is retried once, with the field removed ---------- */

test("P2: a 400 naming reasoning_effort retries once, with reasoning_effort removed, and the retry succeeds", async () => {
  queue.push(REASONING_EFFORT_400, openaiText("it worked", { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }));
  const result = await sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => ({}) });
  assert.equal(result.text, "it worked");
  assert.equal(calls.length, 2, "exactly one retry");
  assert.equal(calls[0].body.reasoning_effort, "none");
  assert.equal("reasoning_effort" in calls[1].body, false, "removed on the retry");
  assert.deepEqual({ ...calls[0].body, reasoning_effort: undefined }, { ...calls[1].body, reasoning_effort: undefined }, "otherwise identical to the first attempt");
});

test("P2 negative: a 400 on an unrelated param is not retried; the original error is thrown", async () => {
  queue.push(OTHER_400);
  await assert.rejects(sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => ({}) }), /Invalid value for 'model'/);
  assert.equal(calls.length, 1, "no retry");
});

test("P2 negative: when the first response succeeds, no retry is attempted at all", async () => {
  queue.push(openaiText("done", {}));
  await sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => ({}) });
  assert.equal(calls.length, 1);
});

test("P2: a second failure (still naming reasoning_effort, or anything else) propagates, not retried again", async () => {
  queue.push(REASONING_EFFORT_400, REASONING_EFFORT_400);
  await assert.rejects(sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => ({}) }), /reasoning_effort/);
  assert.equal(calls.length, 2, "only one retry attempt, ever");
});

/* ---------- composition with the existing 429/503 retry ---------- */

test("composition: a 429 then the reasoning_effort 400 still resolves within 2 fetches, then the retry succeeds in a 3rd", async () => {
  queue.push(reply({}, { status: 429, statusText: "Too Many Requests" }), REASONING_EFFORT_400, openaiText("ok after retries", {}));
  const result = await sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => ({}) });
  assert.equal(result.text, "ok after retries");
  // 1: 429 (consumed by postJson's own 429 retry, which resends the SAME body and does not count against the
  //    reasoning_effort retry budget) -> 2: the resend, which is the 400 -> 3: the reasoning_effort retry.
  assert.equal(calls.length, 3);
  assert.equal("reasoning_effort" in calls[0].body, true);
  assert.equal("reasoning_effort" in calls[1].body, true, "the 429 retry resends the identical body");
  assert.equal("reasoning_effort" in calls[2].body, false, "the reasoning_effort retry strips it");
});

/* ---------- regression: untouched paths ---------- */

test("regression: a plain OpenAI call with no tools and a 429 still retries once as before", async () => {
  queue.push(reply({}, { status: 429, statusText: "Too Many Requests" }), openaiText("ok", {}));
  const result = await sendChat({ settings: openai, message: "hi" });
  assert.equal(result.text, "ok");
  assert.equal(calls.length, 2);
  assert.equal("reasoning_effort" in calls[0].body, false);
});

test("regression: redaction, timeout, and key handling are untouched (smoke check)", async () => {
  queue.push(reply("Authorization: Bearer O-KEY failed", { status: 500, statusText: "Server Error" }));
  await assert.rejects(sendChat({ settings: openai, message: "go", tools: [echoTool], executeTool: async () => ({}) }), (err) => {
    assert.ok(!err.message.includes("O-KEY"));
    assert.match(err.message, /\[redacted\]/);
    return true;
  });
});
