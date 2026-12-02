import test from "node:test";
import assert from "node:assert/strict";
import { SCORE_TIERS, TIER_NAMES, tierName, tierNumber, buildGraphState, buildQuestionScoring, rankQuestions, buildQualityQuestions, needsRetry, RETRY_BELOW } from "../shared/ontology/score.js";
import { validateQuestion } from "../shared/decision/common.js";
import { decideMany, MAX_QUESTIONS_PER_REQUEST } from "../shared/decision/index.js";
import { buildRecord } from "../shared/ontology/build.js";
import { sessionPage } from "./ontology-fixtures.mjs";
import { installFetchMock, reply } from "./web-helpers.mjs";

const record = () => buildRecord({
  candidates: ["session", "cookie", "proxy", "load balancer", "idle connection", "token refresh"],
  relations: [{ from: "session", to: "cookie", type: "uses" }, { from: "load balancer", to: "proxy", type: "related-to" }],
  snapshot: sessionPage(),
  meta: { id: "id-1", analyzedAt: "2026-12-02T00:00:00.000Z", provider: "p", model: "m" },
});

test("the four tiers describe situations, fit the decision API limits, and have names", () => {
  assert.equal(SCORE_TIERS.length, 4);
  assert.deepEqual(TIER_NAMES, ["poor", "fair", "good", "excellent"]);
  for (const tiers of [SCORE_TIERS, ...buildQualityQuestions(record()).map((q) => q.tiers)]) {
    assert.doesNotThrow(() => validateQuestion({ type: "score", instructions: "x", tiers: [...tiers] }));
    assert.ok(tiers.every((t) => /\s/.test(t) && t.length > 10), "a description, not a bare label");
  }
});

test("a decimal value is shown as the tier it is nearest to, never outside 1 to 4", () => {
  assert.deepEqual([1, 1.4, 1.6, 2.5, 3, 3.5, 4, 0, 9].map(tierNumber), [1, 1, 2, 3, 3, 4, 4, 1, 4]);
  assert.equal(tierName(3.2), "good");
});

test("the graph state has the topics, their definitions, and the relations, and never the page", () => {
  const r = record();
  const state = buildGraphState(r, null, new Date("2026-12-02T10:00:00Z"));
  assert.match(state, /^Topics:\n- session: /);
  assert.match(state, /\nRelations:\n/);
  assert.match(state, /session uses cookie: /, "a page relation carries its sentence");
  assert.match(state, /load balancer related-to proxy \(general knowledge\)|proxy related-to load balancer \(general knowledge\)/);
  assert.match(state, /as of December, 2026$/);
  assert.ok(!state.includes(sessionPage().text));
  assert.ok(state.length < 20000);
});

test("the graph state can be limited to some topics, and drops relations that leave them", () => {
  const r = record();
  const keys = r.terms.filter((t) => ["session", "cookie"].includes(t.label)).map((t) => t.key);
  const state = buildGraphState(r, keys);
  assert.doesNotMatch(state, /proxy|load balancer/);
  assert.match(state, /session uses cookie/);
  assert.doesNotMatch(buildGraphState({ ...r, relations: [] }), /Relations:/);
});

test("one score question per suggested question, with the question in its instructions", () => {
  const items = [{ question: "What is a cookie?" }, { question: "Why a proxy?" }];
  const questions = buildQuestionScoring(items);
  assert.equal(questions.length, 2);
  assert.ok(questions[0].instructions.endsWith("What is a cookie?"));
  assert.ok(questions.every((q) => q.type === "score" && q.tiers.length === 4));
  assert.doesNotThrow(() => questions.map(validateQuestion));
});

test("rankQuestions orders best first, keeps ties in order, and puts unscored ones last", () => {
  const items = ["a", "b", "c", "d", "e"].map((question) => ({ question, keys: [] }));
  const results = [{ ok: true, value: 2 }, { ok: true, value: 3.9 }, { ok: false, error: "x" }, { ok: true, value: 2 }, undefined];
  const ranked = rankQuestions(items, results);
  assert.deepEqual(ranked.map((i) => i.question), ["b", "a", "d", "c", "e"]);
  assert.deepEqual(ranked.map((i) => i.score && i.score.tier), [4, 2, 2, null, null]);
  assert.deepEqual(rankQuestions(items, null).map((i) => i.question), ["a", "b", "c", "d", "e"], "no results: the original order");
  assert.ok(items.every((i) => !("score" in i)), "the input is not changed");
});

test("the quality questions are one for the topics, and one more when there are relations", () => {
  const r = record();
  assert.equal(buildQualityQuestions(r).length, 2);
  assert.equal(buildQualityQuestions({ ...r, relations: [] }).length, 1);
  assert.match(buildQualityQuestions(r)[0].instructions, /tables of contents/);
});

test("a retry is needed only when a real rating is below good", () => {
  assert.equal(RETRY_BELOW, 3);
  assert.equal(needsRetry([{ ok: true, value: 3 }, { ok: true, value: 4 }]), false);
  assert.equal(needsRetry([{ ok: true, value: 4 }, { ok: true, value: 2.4 }]), true);
  assert.equal(needsRetry([{ ok: true, value: 1 }]), true);
  assert.equal(needsRetry([{ ok: false, error: "refused" }, { ok: true, value: 3.4 }]), false);
  assert.equal(needsRetry([]), false);
  assert.equal(needsRetry(undefined), false);
});

/* ---------- decideMany ---------- */

let mock;
const settingsFor = (provider) => ({ decisionProvider: provider, jevApiKey: "J", geminiApiKey: "G", openaiApiKey: "O", decisionGeminiModel: "gemini-3.8-flash", decisionOpenaiModel: "gpt-6-luna" });
const scoreQs = (n) => Array.from({ length: n }, (_, i) => ({ type: "score", instructions: `Q${i}`, tiers: [...SCORE_TIERS] }));

test("decideMany makes exactly one request for any number of questions, with each provider", async () => {
  mock = installFetchMock();
  try {
    const bodies = {
      jev: reply({ answers: { q0: { score: 3 }, q1: { score: 0 }, q2: { score: 1 } } }),
      gemini: reply({ answers: { q0: { score: 3 }, q1: { score: 0 }, q2: { score: 1 } } }),
      openai: reply({ answers: [{ type: "score", score: 3 }, { type: "score", score: 0 }, { type: "score", score: 1 }] }),
    };
    for (const provider of ["jev", "gemini", "openai"]) {
      mock.calls.length = 0;
      mock.queue.push(bodies[provider]);
      const out = await decideMany({ settings: settingsFor(provider), state: "Topics:\n- a: b", questions: scoreQs(3) });
      assert.equal(mock.calls.length, 1, provider);
      assert.equal(out.provider, provider);
      assert.deepEqual(out.results.map((r) => r.value), [4, 1, 2], provider);
    }
  } finally {
    mock.restore();
  }
});

test("decideMany refuses an unready provider, an empty or oversize list, and a bad question, before any request", async () => {
  mock = installFetchMock();
  try {
    await assert.rejects(decideMany({ settings: { decisionProvider: "none" }, state: "s", questions: scoreQs(1) }), /No decision provider/);
    const s = settingsFor("openai");
    await assert.rejects(decideMany({ settings: s, state: "s", questions: [] }), /1 to 24/);
    await assert.rejects(decideMany({ settings: s, state: "s", questions: scoreQs(MAX_QUESTIONS_PER_REQUEST + 1) }), /1 to 24/);
    await assert.rejects(decideMany({ settings: s, state: "s", questions: [{ type: "score", tiers: ["only one"] }] }), /tiers/);
    await assert.rejects(decideMany({ settings: s, state: "", questions: scoreQs(1) }), /state/);
    assert.equal(mock.calls.length, 0);
  } finally {
    mock.restore();
  }
});
