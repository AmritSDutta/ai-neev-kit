import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { decideWithJev, decideManyJev } from "../shared/decision/jev.js";
import { decideWithGemini, decideManyGemini } from "../shared/decision/gemini.js";
import { decideWithOpenAI, decideManyWithOpenAI } from "../shared/decision/openai.js";
import { validateQuestion } from "../shared/decision/common.js";
import { webHttp } from "../shared/web/http.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); });
afterEach(() => mock.restore());

const settings = {
  jevApiKey: "JEV-KEY", jevDecisionModel: "jev-latest",
  geminiApiKey: "G-KEY", decisionGeminiModel: "gemini-3.8-flash",
  openaiApiKey: "O-KEY", decisionOpenaiModel: "gpt-6-luna",
};
const yesNo = validateQuestion({ type: "yes_no", instructions: "Is it safe?" });
const choice = validateQuestion({ type: "choice", instructions: "Which?", options: [{ value: "a", description: "Option A" }, { value: "b", description: "Option B" }] });
const score = validateQuestion({ type: "score", instructions: "How risky?", tiers: ["low", "medium", "high"] });

/* ---- questions ---- */

test("validateQuestion accepts the three shapes and rejects bad ones", () => {
  assert.deepEqual(yesNo, { type: "yes_no", instructions: "Is it safe?" });
  assert.deepEqual(validateQuestion({ type: "yes_no" }), { type: "yes_no" });
  const many = (n) => Array.from({ length: n }, (_, i) => ({ value: `v${i}`, description: "d" }));
  assert.equal(validateQuestion({ type: "choice", options: many(24) }).options.length, 24);
  for (const bad of [
    null, [], { type: "free_text" }, { type: "choice", options: many(1) }, { type: "choice", options: many(25) },
    { type: "choice", options: [{ value: "a", description: "x" }, { value: "a", description: "y" }] },
    { type: "choice", options: [{ value: "", description: "x" }, { value: "b", description: "y" }] },
    { type: "choice", options: [{ value: "a" }, { value: "b", description: "y" }] },
    { type: "score", tiers: ["one"] }, { type: "score", tiers: Array.from({ length: 11 }, (_, i) => `t${i}`) }, { type: "score", tiers: ["a", 2] },
    { type: "yes_no", instructions: 5 },
  ]) assert.throws(() => validateQuestion(bad), /^Error: Decision: /, JSON.stringify(bad));
  assert.equal(validateQuestion({ type: "score", tiers: Array.from({ length: 10 }, (_, i) => `t${i}`) }).tiers.length, 10);
});

/* ---- Jev ---- */

test("Jev yes_no: request mapping to noul, trailing slash, header, model", async () => {
  mock.queue.push(reply({ answers: { decision: { noul: 0.83 } } }));
  const out = await decideWithJev({ settings, state: "facts", question: yesNo });
  const [c] = mock.calls;
  assert.equal(c.url, "https://api.typesafe.ai/v1/systemone");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers.Authorization, "Bearer JEV-KEY");
  assert.equal(c.init.headers["Content-Type"], "application/json");
  assert.deepEqual(c.body, { model: "jev-latest", state: "facts", questions: { decision: { type: "noul", instructions: "Is it safe?" } } });
  assert.deepEqual(out, { model: "jev-latest", value: true });
});

test("Jev noul threshold: 0.5 is yes, just below is no", async () => {
  mock.queue.push(reply({ answers: { decision: { noul: 0.5 } } }), reply({ answers: { decision: { noul: 0.4999 } } }), reply({ answers: { decision: { noul: 0 } } }));
  assert.equal((await decideWithJev({ settings, state: "s", question: yesNo })).value, true);
  assert.equal((await decideWithJev({ settings, state: "s", question: yesNo })).value, false);
  assert.equal((await decideWithJev({ settings, state: "s", question: yesNo })).value, false);
});

test("Jev choice: criteria map and parsed choice, confidence, probabilities", async () => {
  mock.queue.push(reply({ answers: { decision: { choice: "b", confidence: 0.7, probabilities: { a: 0.3, b: 0.7, zzz: 1 } } } }));
  const out = await decideWithJev({ settings, state: "s", question: choice });
  assert.deepEqual(mock.calls[0].body.questions.decision, { type: "choice", instructions: "Which?", criteria: { a: "Option A", b: "Option B" } });
  assert.deepEqual(out, { model: "jev-latest", value: "b", confidence: 0.7, probabilities: { a: 0.3, b: 0.7 } });
});

test("Jev score: criteria are the tiers, the 0-based score becomes a 1-based tier, and it is not rounded", async () => {
  mock.queue.push(reply({ answers: { decision: { score: 1.25, legend: { 0: "low", 1: "medium", 2: "high" }, confidence: 0.9 } } }));
  const out = await decideWithJev({ settings, state: "s", question: score });
  assert.deepEqual(mock.calls[0].body.questions.decision, { type: "score", instructions: "How risky?", criteria: ["low", "medium", "high"] });
  assert.equal(out.value, 2.25);
  assert.deepEqual(out.legend, { 1: "low", 2: "medium", 3: "high" });
  assert.equal(out.confidence, 0.9);
});

test("Jev score outside 0 to N-1 is an error", async () => {
  for (const bad of [-0.5, 2.01]) {
    mock.queue.push(reply({ answers: { decision: { score: bad, confidence: 1 } } }));
    await assert.rejects(decideWithJev({ settings, state: "s", question: score }), /"score" must be a number from 0 to 2/);
  }
});

test("Jev omits instructions when none are given", async () => {
  mock.queue.push(reply({ answers: { decision: { noul: 1 } } }));
  await decideWithJev({ settings, state: "s", question: validateQuestion({ type: "yes_no" }) });
  assert.deepEqual(mock.calls[0].body.questions.decision, { type: "noul" });
});

test("Jev rejects malformed answers and an oversize state before any request", async () => {
  for (const [question, decision] of [[yesNo, { noul: 2 }], [yesNo, {}], [choice, { choice: "zzz" }], [score, { score: "high" }], [yesNo, undefined]]) {
    mock.queue.push(reply({ answers: { decision } }));
    await assert.rejects(decideWithJev({ settings, state: "s", question }), /^Error: Jev: /);
  }
  mock.calls.length = 0;
  await assert.rejects(decideWithJev({ settings, state: "x".repeat(100001), question: yesNo }), /Decision: state must be at most 100000/);
  assert.equal(mock.calls.length, 0);
  mock.queue.push(reply({ answers: { decision: { noul: 1 } } }));
  await decideWithJev({ settings, state: "x".repeat(100000), question: yesNo });
  assert.equal(mock.calls.length, 1);
});

/* ---- Gemini ---- */
// gemini-decision-1 does not support :generateContent; Gemini decisions go through Google's own
// Decisions API (POST .../v1beta/decisions), the same questions/answers shape Jev already uses.

test("Gemini yes_no: request mapping to noul, URL, key header, model", async () => {
  mock.queue.push(reply({ answers: { decision: { type: "noul", noul: 0.99, confidence: 0.99 } } }));
  const out = await decideWithGemini({ settings, state: "the state text", question: yesNo });
  const [c] = mock.calls;
  assert.equal(c.url, "https://generativelanguage.googleapis.com/v1beta/decisions");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers["x-goog-api-key"], "G-KEY");
  assert.ok(!c.url.includes("G-KEY"));
  assert.deepEqual(c.body, { model: "gemini-3.8-flash", input: "the state text", questions: { decision: { type: "noul", instructions: "Is it safe?" } } });
  assert.deepEqual(out, { model: "gemini-3.8-flash", value: true, confidence: 0.99 });
});

test("Gemini noul threshold: 0.5 is yes, just below is no", async () => {
  mock.queue.push(reply({ answers: { decision: { noul: 0.5 } } }), reply({ answers: { decision: { noul: 0.4999 } } }));
  assert.equal((await decideWithGemini({ settings, state: "s", question: yesNo })).value, true);
  assert.equal((await decideWithGemini({ settings, state: "s", question: yesNo })).value, false);
});

test("Gemini choice and score: criteria map and tiers in the request, validated output", async () => {
  mock.queue.push(reply({ answers: { decision: { choice: "a", confidence: 0.6, probabilities: { a: 0.6, b: 0.4 } } } }));
  const c1 = await decideWithGemini({ settings, state: "s", question: choice });
  assert.deepEqual(mock.calls[0].body.questions.decision, { type: "choice", instructions: "Which?", criteria: { a: "Option A", b: "Option B" } });
  assert.deepEqual(c1, { model: "gemini-3.8-flash", value: "a", confidence: 0.6, probabilities: { a: 0.6, b: 0.4 } });
  mock.queue.push(reply({ answers: { decision: { score: 1.5, confidence: 0.5 } } }));
  const s1 = await decideWithGemini({ settings, state: "s", question: score });
  assert.deepEqual(mock.calls[1].body.questions.decision, { type: "score", instructions: "How risky?", criteria: ["low", "medium", "high"] });
  assert.equal(s1.value, 2.5);
  assert.deepEqual(s1.legend, { 1: "low", 2: "medium", 3: "high" });
});

test("Gemini rejects malformed or out-of-range answers", async () => {
  mock.queue.push(reply({ answers: { decision: { noul: 2 } } }));
  await assert.rejects(decideWithGemini({ settings, state: "s", question: yesNo }), /"noul" must be a number from 0 to 1/);
  mock.queue.push(reply({ answers: { decision: { choice: "c" } } }));
  await assert.rejects(decideWithGemini({ settings, state: "s", question: choice }), /not one of the options/);
  mock.queue.push(reply({ answers: { decision: { score: 9 } } }));
  await assert.rejects(decideWithGemini({ settings, state: "s", question: score }), /"score" must be a number from 0 to 2/);
  mock.queue.push(reply({ answers: {} }));
  await assert.rejects(decideWithGemini({ settings, state: "s", question: yesNo }), /no decision answer/);
});

/* ---- OpenAI ---- */

const predicate = (probability, extra = {}) => reply({ model: "gpt-6-luna", answers: [{ type: "predicate", name: "decision", probability, ...extra }], usage: {} });

test("OpenAI yes_no uses the Decisions API: POST <base>/decisions with a predicate question", async () => {
  mock.queue.push(predicate(0.95));
  const out = await decideWithOpenAI({ settings, state: "The package arrived with a broken screen.", question: yesNo });
  const [c] = mock.calls;
  assert.equal(mock.calls.length, 1);
  assert.equal(c.url, "https://api.openai.com/v1/decisions");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers.Authorization, "Bearer O-KEY");
  assert.deepEqual(c.body, { model: "gpt-6-luna", input: "The package arrived with a broken screen.", questions: [{ type: "predicate", name: "q0", instructions: "Is it safe?" }] });
  assert.deepEqual(out, { model: "gpt-6-luna", value: true });
});

test("OpenAI Decisions predicate: 0.5 is the cut-off, a missing question gets a default instruction", async () => {
  mock.queue.push(predicate(0.49), predicate(0.5));
  assert.equal((await decideWithOpenAI({ settings, state: "s", question: yesNo })).value, false);
  const bare = validateQuestion({ type: "yes_no" });
  assert.equal((await decideWithOpenAI({ settings, state: "s", question: bare })).value, true);
  assert.match(mock.calls[1].body.questions[0].instructions, /condition described in the input/);
});

test("OpenAI Decisions predicate: refusals and malformed answers are errors", async () => {
  mock.queue.push(reply({ answers: [{ type: "refusal", name: "decision" }] }));
  await assert.rejects(decideWithOpenAI({ settings, state: "s", question: yesNo }), /refused/);
  for (const bad of [{ answers: [] }, { answers: [{ type: "predicate", probability: 2 }] }, { answers: [{ type: "predicate", probability: "0.9" }] }, {}]) {
    mock.queue.push(reply(bad));
    await assert.rejects(decideWithOpenAI({ settings, state: "s", question: yesNo }), /no predicate probability/);
  }
});

test("OpenAI: a 404 or 405 is an error, with one request and no chat fallback", async () => {
  for (const status of [404, 405]) {
    mock.calls.length = 0;
    mock.queue.push(reply("nope", { status, statusText: "Not Found" }));
    await assert.rejects(decideWithOpenAI({ settings, state: "s", question: yesNo }), new RegExp(`^Error: OpenAI [a-z ]+ \\(HTTP ${status}\\)\\.`));
    assert.deepEqual(mock.calls.map((c) => c.url), ["https://api.openai.com/v1/decisions"]);
  }
});

test("OpenAI always uses api.openai.com, whatever stored settings say", async () => {
  mock.queue.push(predicate(0.9));
  await decideWithOpenAI({ settings: { ...settings, openaiBaseUrl: "https://evil.example.com/v1" }, state: "s", question: yesNo });
  assert.equal(mock.calls[0].url, "https://api.openai.com/v1/decisions");
});

test("OpenAI Decisions: other HTTP errors (for example 400 unsupported model) are shown, not hidden by a fallback", async () => {
  mock.queue.push(reply("model not supported", { status: 400, statusText: "Bad Request" }));
  await assert.rejects(decideWithOpenAI({ settings, state: "s", question: yesNo }), /^Error: OpenAI rejected the request \(HTTP 400\)\. model not supported\.$/);
  assert.equal(mock.calls.length, 1);
});

const decisionAnswer = (answer) => reply({ model: "gpt-6-luna", answers: [answer], usage: {} });

test("OpenAI choice uses the Decisions API: choices go out, choice, confidence and probabilities come back", async () => {
  mock.queue.push(decisionAnswer({ type: "choice", name: "decision", choice: "b", confidence: 0.8, probabilities: [{ value: "a", probability: 0.2 }, { value: "b", probability: 0.8 }, { value: "zzz", probability: 1 }] }));
  const out = await decideWithOpenAI({ settings, state: "facts", question: choice });
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].url, "https://api.openai.com/v1/decisions");
  assert.deepEqual(mock.calls[0].body, { model: "gpt-6-luna", input: "facts", questions: [{ type: "choice", name: "q0", instructions: "Which?", choices: [{ value: "a", description: "Option A" }, { value: "b", description: "Option B" }] }] });
  assert.deepEqual(out, { model: "gpt-6-luna", value: "b", confidence: 0.8, probabilities: { a: 0.2, b: 0.8 } });
});

test("OpenAI choice: an answer outside the options, or a refusal, is an error", async () => {
  mock.queue.push(decisionAnswer({ type: "choice", choice: "c", confidence: 1, probabilities: [] }));
  await assert.rejects(decideWithOpenAI({ settings, state: "s", question: choice }), /not one of the options/);
  mock.queue.push(decisionAnswer({ type: "refusal", name: "decision" }));
  await assert.rejects(decideWithOpenAI({ settings, state: "s", question: choice }), /refused/);
});

test("OpenAI score uses the Decisions API: tiers go out as levels, and the 0-based score comes back 1-based with a legend", async () => {
  mock.queue.push(decisionAnswer({ type: "score", name: "decision", score: 1.5, confidence: 0.7, probabilities: [{ label: "low", probability: 0.1, value: 0 }] }));
  const out = await decideWithOpenAI({ settings, state: "facts", question: score });
  assert.equal(mock.calls.length, 1);
  assert.deepEqual(mock.calls[0].body.questions, [{ type: "score", name: "q0", instructions: "How risky?", levels: [{ label: "low" }, { label: "medium" }, { label: "high" }] }]);
  assert.deepEqual(out, { model: "gpt-6-luna", value: 2.5, confidence: 0.7, legend: { 1: "low", 2: "medium", 3: "high" } });
});

test("OpenAI score: a score outside the levels is an error", async () => {
  for (const bad of [-0.1, 3, "1"]) {
    mock.queue.push(decisionAnswer({ type: "score", score: bad, confidence: 1, probabilities: [] }));
    await assert.rejects(decideWithOpenAI({ settings, state: "s", question: score }), /"score" must be a number from 0 to 2/);
  }
});

/* ---- shared behavior ---- */

test("all three adapters redact the key and start errors with the provider name, in plain words", async () => {
  const cases = [
    [decideWithJev, "JEV-KEY", /^Jev had an error on its side \(HTTP 500\)\. oops \[redacted\] /],
    [decideWithGemini, "G-KEY", /^Gemini had an error on its side \(HTTP 500\)\. oops \[redacted\] /],
    [decideWithOpenAI, "O-KEY", /^OpenAI had an error on its side \(HTTP 500\)\. oops \[redacted\] /],
  ];
  for (const [fn, key, pattern] of cases) {
    mock.queue.push(reply(`oops ${key} ${"x".repeat(400)}`, { status: 500, statusText: "Server Error" }));
    await assert.rejects(fn({ settings, state: "s", question: yesNo }), (err) => {
      assert.match(err.message, pattern);
      assert.ok(!err.message.includes(key));
      assert.ok(err.message.length < 300 && err.message.endsWith("…"), err.message);
      assert.equal(err.status, 500);
      return true;
    });
  }
});

test("all three adapters retry once on 429 and abort on timeout", async () => {
  const ok = [
    [decideWithJev, reply({ answers: { decision: { noul: 1 } } })],
    [decideWithGemini, reply({ answers: { decision: { noul: 1 } } })],
    [decideWithOpenAI, predicate(1)],
  ];
  for (const [fn, good] of ok) {
    mock.calls.length = 0;
    mock.queue.push(reply("slow", { status: 429, statusText: "Too Many" }), good);
    assert.equal((await fn({ settings, state: "s", question: yesNo })).value, true);
    assert.equal(mock.calls.length, 2);
  }
  webHttp.timeoutMs = 20;
  for (const [fn] of ok) {
    mock.queue.push((url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" })))));
    await assert.rejects(fn({ settings, state: "s", question: yesNo }), /request timed out/);
  }
});

test("B1: every decision adapter fails with the timeout error when the response body stalls", async () => {
  webHttp.timeoutMs = 40;
  const stall = () => ({ ok: true, status: 200, statusText: "OK", text: () => new Promise(() => {}) });
  for (const [fn, label] of [[decideWithJev, "Jev"], [decideWithGemini, "Gemini"], [decideWithOpenAI, "OpenAI"]]) {
    mock.queue.push(stall);
    await assert.rejects(fn({ settings, state: "s", question: yesNo }), new RegExp(`^Error: ${label} request timed out after 0\\.04 s\\.$`), label);
  }
});

// Bug condition exploration (fix-broad-urls-and-jev-latest-model, task 1, Property 1).
// Expected to FAIL on unfixed code: decideWithJev sends the stored model unchanged.
// Validates: Requirements 1.4, 1.5 (expected: 2.4, 2.5)
{
  let seed = 987654321;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const generated = Array.from({ length: 10 }, () => Array.from({ length: 1 + Math.floor(rnd() * 15) }, () => "abcXYZ-._0123456789 "[Math.floor(rnd() * 20)]).join(""));
  for (const stored of ["jev-1.13", "jev-1.14", "jev-latest", "", "   ", ...generated]) {
    test(`Bug condition: decideWithJev with stored model ${JSON.stringify(stored)} sends jev-latest`, async () => {
      mock.queue.push(reply({ answers: { decision: { noul: 0.9 } } }));
      await decideWithJev({ settings: { ...settings, jevDecisionModel: stored }, state: "facts", question: yesNo });
      assert.equal(mock.calls[0].body.model, "jev-latest");
    });
  }
}

/* ---- many questions in one request ---- */

const three = [yesNo, choice, score];

test("Jev decideMany: ONE request with q0..q2, answers read by id, a bad one is not ok", async () => {
  mock.queue.push(reply({ answers: { q0: { noul: 0.9 }, q1: { choice: "zzz" }, q2: { score: 1, confidence: 0.5 } } }));
  const { model, results } = await decideManyJev({ settings, state: "facts", questions: three });
  assert.equal(mock.calls.length, 1);
  assert.deepEqual(Object.keys(mock.calls[0].body.questions), ["q0", "q1", "q2"]);
  assert.equal(mock.calls[0].body.state, "facts");
  assert.equal(model, "jev-latest");
  assert.equal(results[0].ok, true);
  assert.equal(results[1].ok, false);
  assert.match(results[1].error, /^Jev: /);
  assert.deepEqual([results[2].ok, results[2].value], [true, 2]);
});

test("Gemini decideMany: ONE request with q0..q2, answers read by id, a missing one is not ok", async () => {
  mock.queue.push(reply({ answers: { q0: { noul: 0.1 }, q2: { score: 2 } } }));
  const { results } = await decideManyGemini({ settings, state: "facts", questions: three });
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].url, "https://generativelanguage.googleapis.com/v1beta/decisions");
  assert.deepEqual(Object.keys(mock.calls[0].body.questions), ["q0", "q1", "q2"]);
  assert.deepEqual([results[0].ok, results[0].value, results[1].ok, results[2].value], [true, false, false, 3]);
});

test("OpenAI decideMany: ONE request with a question array, answers read in order, a refusal is not ok", async () => {
  mock.queue.push(reply({ model: "gpt-6-luna", answers: [{ type: "predicate", probability: 0.9 }, { type: "refusal", name: "q1" }, { type: "score", score: 0, confidence: 0.9 }] }));
  const { results } = await decideManyWithOpenAI({ settings, state: "facts", questions: three });
  assert.equal(mock.calls.length, 1);
  assert.deepEqual(mock.calls[0].body.questions.map((q) => [q.type, q.name]), [["predicate", "q0"], ["choice", "q1"], ["score", "q2"]]);
  assert.deepEqual(results.map((r) => r.ok), [true, false, true]);
  assert.match(results[1].error, /refused/);
  assert.equal(results[2].value, 1);
});

test("decideMany: a failed request throws once, and a short answer list leaves the rest not ok", async () => {
  mock.queue.push(reply("bad key", { status: 401, statusText: "Unauthorized" }));
  await assert.rejects(decideManyWithOpenAI({ settings, state: "s", questions: three }), /^Error: OpenAI rejected the API key \(HTTP 401\)\. bad key\. Check the key in Settings\.$/);
  assert.equal(mock.calls.length, 1);
  mock.queue.push(reply({ answers: [] }));
  const { results } = await decideManyWithOpenAI({ settings, state: "s", questions: three });
  assert.deepEqual(results.map((r) => r.ok), [false, false, false]);
});
