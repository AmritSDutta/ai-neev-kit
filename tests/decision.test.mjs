import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { DECISION_PROVIDERS, decisionReady, decide } from "../shared/decision/index.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); });
afterEach(() => mock.restore());

const allKeys = { jevApiKey: "jk", geminiApiKey: "gk", openaiApiKey: "ok", openaiBaseUrl: "https://api.openai.com/v1", jevDecisionModel: "jev-1.14", decisionGeminiModel: "gemini-3.8-flash", decisionOpenaiModel: "gpt-6-luna" };
const yesNo = { type: "yes_no", instructions: "ok?" };
const choice = { type: "choice", options: [{ value: "a", description: "A" }, { value: "b", description: "B" }] };
const score = { type: "score", tiers: ["low", "mid", "high"] };

const jev = (decision) => reply({ answers: { decision } });
const gemini = (obj) => reply({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
const openaiPredicate = (probability) => reply({ answers: [{ type: "predicate", name: "decision", probability }] });
const openaiDecision = (answer) => reply({ answers: [answer] });
const openai = (obj) => reply({ choices: [{ message: { content: JSON.stringify(obj) } }] });

test("DECISION_PROVIDERS", () => {
  assert.deepEqual(DECISION_PROVIDERS, ["none", "jev", "gemini", "openai"]);
});

test("decisionReady needs the selected provider's own key", () => {
  assert.equal(decisionReady({ decisionProvider: "none", ...allKeys }), false);
  assert.equal(decisionReady({ ...allKeys }), false);
  assert.equal(decisionReady(undefined), false);
  assert.equal(decisionReady({ decisionProvider: "bogus", ...allKeys }), false);
  assert.equal(decisionReady({ decisionProvider: "jev", ...allKeys }), true);
  assert.equal(decisionReady({ decisionProvider: "jev", ...allKeys, jevApiKey: " " }), false);
  assert.equal(decisionReady({ decisionProvider: "gemini", ...allKeys, jevApiKey: "" }), true);
  assert.equal(decisionReady({ decisionProvider: "gemini", ...allKeys, geminiApiKey: "" }), false);
  assert.equal(decisionReady({ decisionProvider: "openai", ...allKeys, openaiApiKey: "" }), false);
  assert.equal(decisionReady({ decisionProvider: "openai", ...allKeys }), true);
});

test("none, or a missing key, throws and makes no request even when other keys are stored", async () => {
  await assert.rejects(decide({ settings: { decisionProvider: "none", ...allKeys }, state: "s", question: yesNo }), /^Error: No decision provider is configured\.$/);
  await assert.rejects(decide({ settings: { decisionProvider: "gemini", ...allKeys, geminiApiKey: "" }, state: "s", question: yesNo }), /No decision provider is configured/);
  assert.equal(mock.calls.length, 0);
});

test("only the selected provider is called, and switching stops calls to the old one", async () => {
  const base = { ...allKeys };
  mock.queue.push(jev({ noul: 0.9 }));
  await decide({ settings: { ...base, decisionProvider: "jev" }, state: "s", question: yesNo });
  mock.queue.push(gemini({ value: true, confidence: 1 }));
  await decide({ settings: { ...base, decisionProvider: "gemini" }, state: "s", question: yesNo });
  mock.queue.push(openaiPredicate(0.9));
  await decide({ settings: { ...base, decisionProvider: "openai" }, state: "s", question: yesNo });
  mock.queue.push(jev({ noul: 0.9 }));
  await decide({ settings: { ...base, decisionProvider: "jev" }, state: "s", question: yesNo });
  assert.deepEqual(mock.calls.map((c) => new URL(c.url).host), [
    "api.typesafe.ai", "generativelanguage.googleapis.com", "api.openai.com", "api.typesafe.ai",
  ]);
});

test("yes_no normalization is the same shape for all three providers", async () => {
  const runs = [
    ["jev", jev({ noul: 0.7 })],
    ["gemini", gemini({ value: true, confidence: 0.7 })],
    ["openai", openaiPredicate(0.7)],
  ];
  for (const [provider, response] of runs) {
    mock.queue.push(response);
    const r = await decide({ settings: { ...allKeys, decisionProvider: provider }, state: "s", question: yesNo });
    assert.equal(r.provider, provider);
    assert.equal(r.type, "yes_no");
    assert.equal(r.value, true);
    assert.equal(typeof r.model, "string");
    assert.equal(typeof r.latencyMs, "number");
    assert.ok(r.latencyMs >= 0);
  }
});

test("choice normalization", async () => {
  mock.queue.push(jev({ choice: "a", confidence: 0.6, probabilities: { a: 0.6, b: 0.4 } }));
  mock.queue.push(gemini({ value: "a", confidence: 0.6, probabilities: { a: 0.6, b: 0.4 } }));
  mock.queue.push(openaiDecision({ type: "choice", choice: "a", confidence: 0.6, probabilities: [{ value: "a", probability: 0.6 }, { value: "b", probability: 0.4 }] }));
  for (const provider of ["jev", "gemini", "openai"]) {
    const r = await decide({ settings: { ...allKeys, decisionProvider: provider }, state: "s", question: choice });
    assert.equal(r.type, "choice");
    assert.equal(r.value, "a");
    assert.equal(r.confidence, 0.6);
    assert.deepEqual(r.probabilities, { a: 0.6, b: 0.4 });
    assert.equal("legend" in r, false);
  }
});

test("score normalization keeps decimals and includes a legend", async () => {
  mock.queue.push(jev({ score: 1.75, legend: { 1: "low", 2: "mid", 3: "high" }, confidence: 0.8 }));
  mock.queue.push(gemini({ value: 1.75, confidence: 0.8 }));
  mock.queue.push(openaiDecision({ type: "score", score: 0.75, confidence: 0.8, probabilities: [] }));
  for (const provider of ["jev", "gemini", "openai"]) {
    const r = await decide({ settings: { ...allKeys, decisionProvider: provider }, state: "s", question: score });
    assert.equal(r.type, "score");
    assert.equal(r.value, 1.75);
    assert.deepEqual(r.legend, { 1: "low", 2: "mid", 3: "high" });
    assert.equal(r.confidence, 0.8);
  }
});

test("results never contain free text: only known keys with typed values", async () => {
  mock.queue.push(gemini({ value: true, confidence: 0.9, explanation: "because...", reasoning: "long text" }));
  const r = await decide({ settings: { ...allKeys, decisionProvider: "gemini" }, state: "s", question: yesNo });
  assert.deepEqual(Object.keys(r).sort(), ["confidence", "latencyMs", "model", "provider", "type", "value"]);
  assert.ok(["boolean", "string", "number"].includes(typeof r.value));
});

test("invalid questions and states fail before any request", async () => {
  const settings = { ...allKeys, decisionProvider: "jev" };
  await assert.rejects(decide({ settings, state: "s", question: { type: "essay" } }), /Decision: question\.type/);
  await assert.rejects(decide({ settings, state: "", question: yesNo }), /Decision: state/);
  await assert.rejects(decide({ settings, state: "x".repeat(100001), question: yesNo }), /Decision: state/);
  assert.equal(mock.calls.length, 0);
});
