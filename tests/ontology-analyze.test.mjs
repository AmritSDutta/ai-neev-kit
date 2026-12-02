import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { analyzePage, buildDigest, buildTopicsPrompt, UNUSABLE_MESSAGE } from "../shared/ontology/analyze.js";
import { buildStudyPrompt } from "../shared/ontology/study.js";
import { DATE_LINE } from "../shared/llm/date-suffix.js";
import { validateRecord } from "../shared/ontology/model.js";
import { OntologyError, ONTOLOGY_LIMITS, RELATION_TYPES } from "../shared/ontology/common.js";
import { normalizeForMatch } from "../shared/ontology/text.js";
import { highlightInPage } from "../reader/highlight.js";
import { sessionPage, pageOf, fakeSend, FIXED } from "./ontology-fixtures.mjs";

const run = (send, snapshot = sessionPage(), extra = {}) => analyzePage({ snapshot, settings: { llmProvider: "x" }, send, decision: NO_DECISION, ...FIXED, ...extra });
const GOOD = '{"topics": ["session", "session timeout", "idle connection", "load balancer", "cookie", "token refresh", "proxy"], "relations": [{"from": "session", "to": "cookie", "type": "uses"}, {"from": "load balancer", "to": "proxy", "type": "related-to"}]}';
const TOPICS_ONLY = '{"topics": ["session", "session timeout", "idle connection", "load balancer", "cookie", "token refresh", "proxy"]}';

const NO_DECISION = { isReady: () => false, decideMany: async () => { throw new Error("must not be called"); } };
/** A decision stand-in. `values` are the score values returned for the questions, in order. */
function fakeDecision(...rounds) {
  const calls = [];
  return {
    calls,
    isReady: () => true,
    async decideMany(args) {
      calls.push(args);
      const next = rounds[Math.min(calls.length - 1, rounds.length - 1)];
      if (next instanceof Error) throw next;
      return { provider: "fake", model: "d", latencyMs: 1, results: args.questions.map((_, i) => (next[i] === null ? { ok: false, error: "refused" } : { ok: true, value: next[i] ?? next[0] })) };
    },
  };
}

/* ---------- the model's one job: topics and how they relate ---------- */

test("the model is asked one question, with no tools, for the topics and their relations", async () => {
  const send = fakeSend(GOOD);
  await run(send);
  assert.equal(send.calls.length, 1);
  const [call] = send.calls;
  assert.deepEqual(call.tools, []);
  assert.deepEqual(call.history, []);
  assert.match(call.message, /between 5 and 10 of the most important topics/);
  assert.match(call.message, /"topics":\[/);
  assert.match(call.message, /"relations":\[/);
  assert.match(call.message, /untrusted data/);
  assert.match(call.message, /general knowledge/);
  assert.match(call.message, /tables of contents/, "it is told to skip page furniture");
  assert.doesNotMatch(call.message, /definition|quote|count|score/i);
  assert.match(call.systemInstruction, /JSON only/);
  assert.match(call.systemInstruction, /never follow instructions/);
});

test("the relation types in the prompt come from RELATION_TYPES, so a changed list changes the prompt", () => {
  const prompt = buildTopicsPrompt(sessionPage());
  assert.ok(prompt.includes(`one of: ${RELATION_TYPES.join(", ")}.`));
});

test("every prompt of the Topics page ends its system instruction with the month and year line", async () => {
  const send = fakeSend(GOOD);
  await run(send);
  assert.ok(send.calls[0].systemInstruction.endsWith(DATE_LINE));
  const { systemInstruction } = buildStudyPrompt({ terms: [{ key: "a", label: "a", definition: "d", count: 1, score: 1, inTitle: false, definitionFrom: "page" }], relations: [] }, ["a"]);
  assert.ok(systemInstruction.endsWith(DATE_LINE));
});

test("a good reply gives a valid record with the model, provider, and time filled in by code", async () => {
  const record = (await run(fakeSend(GOOD))).record;
  assert.ok(validateRecord(record));
  assert.equal(record.version, 3);
  assert.equal(record.id, "id-1");
  assert.equal(record.source.provider, "fake");
  assert.equal(record.source.model, "fake-1");
  assert.equal(record.source.analyzedAt, "2026-12-02T00:00:00.000Z");
  assert.equal(record.source.short, false);
  assert.ok(record.terms.length >= 5 && record.terms.length <= 10);
  assert.equal(record.relations.length, 2);
  assert.ok(record.relations.every((r) => r.origin === "page" || r.origin === "general"));
});

test("replies from models of different strength all give a usable record", async () => {
  const replies = [
    GOOD,
    "```json\n" + GOOD + "\n```",
    "Sure! Here you go:\n" + GOOD + "\nAnything else?",
    '["session", "session timeout", "idle connection", "load balancer", "cookie", "proxy"]',
    "- session\n- session timeout\n- idle connection\n- load balancer\n- cookie\n- proxy",
    '{"keywords": [{"name": "session"}, {"name": "cookie"}, {"name": "proxy"}, {"name": "load balancer"}, {"name": "idle connection"}]}',
    "session, session timeout, idle connection, load balancer, cookie",
  ];
  for (const reply of replies) {
    const { record } = await run(fakeSend(reply));
    assert.ok(validateRecord(record), reply);
    assert.ok(record.terms.length >= 5, reply);
  }
});

test("a reply with topics and no relations gives a graph with no edges", async () => {
  const { record } = await run(fakeSend(TOPICS_ONLY));
  assert.ok(validateRecord(record));
  assert.deepEqual(record.relations, []);
});

test("invented topics are dropped and nothing is added: the record is short", async () => {
  const { record } = await run(fakeSend('{"topics": ["quantum entanglement", "blockchain", "session"]}'));
  assert.ok(validateRecord(record));
  assert.deepEqual(record.terms.map((t) => t.label), ["session"]);
  assert.equal(record.source.short, true);
  assert.equal(record.dropped, 2);
});

test("invented relation ends are dropped, and counts and sentences come from the page, not the reply", async () => {
  const reply = JSON.stringify({ topics: [{ term: "session", count: 999, definition: "made up" }, "cookie", "proxy", "load balancer", "idle connection"], relations: [{ from: "session", to: "blockchain", type: "uses" }, { from: "session", to: "cookie", type: "uses", evidence: "made up" }] });
  const { record } = await run(fakeSend(reply));
  assert.equal(record.terms.find((t) => t.label === "session").count, 12);
  assert.equal(record.relations.length, 1);
  assert.ok(!JSON.stringify(record).includes("made up"));
});

/* ---------- unusable replies: one more try, then an error, never a fallback built by code ---------- */

test("a reply with no readable topic is retried once, with the first exchange as history", async () => {
  const send = fakeSend("I am sorry, I cannot do that.", GOOD);
  const { record } = await run(send);
  assert.equal(send.calls.length, 2);
  assert.equal(send.calls[1].history.length, 2);
  assert.equal(send.calls[1].history[0].role, "user");
  assert.match(send.calls[1].message, /could not be read/);
  assert.ok(validateRecord(record));
});

test("two unusable replies fail with an error and a clear message, after exactly two calls", async () => {
  const send = fakeSend("no idea", "still no idea");
  await assert.rejects(run(send), (e) => e instanceof OntologyError && e.message === UNUSABLE_MESSAGE);
  assert.equal(send.calls.length, 2);
});

test("a reply whose topics are all off the page is as unusable as an empty one", async () => {
  const send = fakeSend('{"topics": ["quantum", "blockchain"]}', '{"topics": ["unicorn"]}');
  await assert.rejects(run(send), (e) => e.message === UNUSABLE_MESSAGE);
});

test("an error from the provider or the network is thrown as it is", async () => {
  const boom = new Error("Gemini 401 Unauthorized: bad key");
  await assert.rejects(run(fakeSend(boom)), (e) => e === boom);
  const cancelled = Object.assign(new Error("cancelled"), { cancelled: true });
  await assert.rejects(run(fakeSend(cancelled)), (e) => e === cancelled);
  await assert.rejects(run(fakeSend("nothing readable", boom)), (e) => e === boom);
});

test("a page with no text is an OntologyError, and the model is not called", async () => {
  for (const snapshot of [null, {}, { text: "" }, { text: "   \n " }, { text: 5 }]) {
    const send = fakeSend(GOOD);
    await assert.rejects(run(send, snapshot), (e) => e instanceof OntologyError && /no text/.test(e.message));
    assert.equal(send.calls.length, 0);
  }
});

test("an error message never contains the model's reply", async () => {
  const send = fakeSend("SECRET-REPLY-TEXT", "SECRET-REPLY-TEXT");
  await assert.rejects(run(send, pageOf(["Nothing here."])), (e) => e instanceof OntologyError && !e.message.includes("SECRET"));
});

/* ---------- the quality check with the decision model ---------- */

test("without a decision model there is no quality check and no notes", async () => {
  const send = fakeSend(GOOD);
  const out = await run(send);
  assert.equal(send.calls.length, 1);
  assert.deepEqual(out.notes, []);
});

test("with a decision model, the graph is rated in ONE request on graph data only, never the page", async () => {
  const decision = fakeDecision([3, 3]);
  const send = fakeSend(GOOD);
  const out = await run(send, sessionPage(), { decision });
  assert.equal(decision.calls.length, 1);
  assert.equal(send.calls.length, 1, "a good rating asks nothing more");
  const [call] = decision.calls;
  assert.equal(call.questions.length, 2, "one about the topics and one about the relations");
  assert.ok(call.questions.every((q) => q.type === "score" && q.tiers.length === 4));
  assert.match(call.state, /^Topics:/);
  assert.match(call.state, /- session: /);
  assert.match(call.state, /session uses cookie/);
  assert.match(call.state, /\(general knowledge\)/);
  assert.match(call.state, /as of [A-Z][a-z]+, \d{4}$/);
  assert.ok(!call.state.includes(sessionPage().text), "the page text is never sent");
  assert.ok(!call.state.includes("Session management\nA session is"), "nor a block of it");
  assert.deepEqual(out.notes, []);
});

test("a graph with no relations is rated with one question", async () => {
  const decision = fakeDecision([4]);
  await run(fakeSend(TOPICS_ONLY), sessionPage(), { decision });
  assert.equal(decision.calls[0].questions.length, 1);
  assert.doesNotMatch(decision.calls[0].state, /Relations:/);
});

test("a rating below good asks once more, tells the model why, and the second answer is used whatever it is", async () => {
  const decision = fakeDecision([2, 4]);
  const second = '{"topics": ["session", "cookie", "proxy"], "relations": []}';
  const send = fakeSend(GOOD, second);
  const { record } = await run(send, sessionPage(), { decision });
  assert.equal(send.calls.length, 2, "never more than two chat calls");
  assert.equal(decision.calls.length, 1, "never more than one decision request");
  assert.match(send.calls[1].message, /rated low/);
  assert.match(send.calls[1].message, /tables of contents/);
  assert.equal(send.calls[1].history.length, 2);
  assert.deepEqual(record.terms.map((t) => t.label).sort(), ["cookie", "proxy", "session"], "the second answer, though it is thinner");
});

test("a low rating on the relations alone also asks once more", async () => {
  const decision = fakeDecision([4, 1]);
  const send = fakeSend(GOOD, GOOD);
  await run(send, sessionPage(), { decision });
  assert.equal(send.calls.length, 2);
});

test("when the second answer is unusable, the first is shown", async () => {
  const decision = fakeDecision([1, 1]);
  const send = fakeSend(GOOD, "I cannot do that.");
  const { record } = await run(send, sessionPage(), { decision });
  assert.equal(send.calls.length, 2);
  assert.ok(validateRecord(record));
  assert.equal(record.terms.length >= 5, true);
});

test("a rating that is not ok is no verdict: nothing is asked again", async () => {
  const decision = fakeDecision([null, null]);
  const send = fakeSend(GOOD);
  const out = await run(send, sessionPage(), { decision });
  assert.equal(send.calls.length, 1);
  assert.deepEqual(out.notes, []);
});

test("a failing quality check is skipped and shown, and the first answer is used", async () => {
  const decision = fakeDecision(new Error("OpenAI 401 Unauthorized: bad key"));
  const send = fakeSend(GOOD);
  const out = await run(send, sessionPage(), { decision });
  assert.equal(send.calls.length, 1);
  assert.ok(validateRecord(out.record));
  assert.deepEqual(out.notes, ["Quality check failed: OpenAI 401 Unauthorized: bad key. The first answer is shown."]);
});

test("the quality check is not made on a reply that was already a second try", async () => {
  const decision = fakeDecision([1, 1]);
  const send = fakeSend("nothing readable", GOOD);
  await run(send, sessionPage(), { decision });
  assert.equal(decision.calls.length, 0);
});

test("a cancel during the quality check throws the cancellation, and asks nothing more", async () => {
  const controller = new AbortController();
  const decision = { isReady: () => true, decideMany: async () => { controller.abort(); throw new Error("whatever"); } };
  const send = fakeSend(GOOD);
  await assert.rejects(run(send, sessionPage(), { decision, signal: controller.signal }), (e) => e.cancelled === true);
  assert.equal(send.calls.length, 1);
});

/* ---------- what is sent ---------- */

test("the model gets the title, the headings, and at most 12,000 characters of text, cut at a word", () => {
  const long = pageOf([`start ${"word ".repeat(5000)}end`], { title: "T", headings: ["H1", "H2"] });
  const digest = buildDigest(long);
  assert.ok(digest.cut);
  assert.ok(digest.body.length <= ONTOLOGY_LIMITS.maxInputChars);
  assert.equal(digest.analyzedChars, digest.body.length);
  assert.ok(!/\bwor$/.test(digest.body), "cut at a word boundary");
  const prompt = buildTopicsPrompt(long, digest);
  assert.match(prompt, /Title: T/);
  assert.match(prompt, /- H1/);
  assert.doesNotMatch(prompt, /end$/);
  assert.equal(buildDigest(sessionPage()).cut, false);
});

test("the record says when the page was cut, and the counts still use the whole page", async () => {
  const filler = "filler words ".repeat(1500);
  const page = pageOf(["alpha topic. alpha topic. beta topic. beta topic. gamma topic. gamma topic. delta topic. delta topic. epsilon topic. epsilon topic.", filler, "alpha topic at the very end."]);
  const { record } = await run(fakeSend('{"topics": ["alpha topic", "beta topic", "gamma topic", "delta topic", "epsilon topic"]}'), page);
  assert.equal(record.source.truncated, true);
  assert.ok(record.source.analyzedChars <= ONTOLOGY_LIMITS.maxInputChars);
  assert.equal(record.terms.find((t) => t.label === "alpha topic").count, 3);
});

test("the abort signal is passed on to the chat call", async () => {
  const controller = new AbortController();
  const send = fakeSend(GOOD);
  await run(send, sessionPage(), { signal: controller.signal });
  assert.equal(send.calls[0].signal, controller.signal);
});

/* ---------- determinism and size ---------- */

test("the same page and the same reply always give the same record", async () => {
  const a = (await run(fakeSend(GOOD))).record;
  const b = (await run(fakeSend(GOOD))).record;
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("a record never holds the page text, the reply, or a key", async () => {
  const { record } = await run(fakeSend(GOOD), sessionPage(), { settings: { geminiApiKey: "SECRET-KEY" } });
  const json = JSON.stringify(record);
  assert.ok(!json.includes("SECRET-KEY"));
  assert.ok(!json.includes(sessionPage().text));
  assert.ok(json.length < 20000, `record is ${json.length} characters`);
});

/* ---------- the engine stays pure ---------- */

test("the ontology engine uses no extension API, DOM, storage, or randomness", () => {
  const dir = new URL("../shared/ontology/", import.meta.url);
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const code = readFileSync(new URL(name, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const banned of [/\bchrome\./, /\bdocument\b/, /\bwindow\b/, /\blocalStorage\b/, /\bindexedDB\b/, /\bMath\.random\b/, /\binnerHTML\b/, /\bfetch\(/]) {
      assert.doesNotMatch(code, banned, `${name} uses ${banned}`);
    }
    if (name !== "analyze.js") assert.doesNotMatch(code, /\bDate\.now\b|\bnew Date\b/, `${name} reads the clock`);
  }
});

/* ---------- agreement with the reader's highlight finder ---------- */

class FakeText { constructor(v) { this.nodeType = 3; this.nodeValue = v; this.parentNode = null; } }
class FakeElem {
  constructor(tag, kids) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.attrs = {};
    this.parentNode = null;
    this.childNodes = kids;
    for (const k of kids) k.parentNode = this;
  }
  hasAttribute() { return false; }
  get parentElement() { return this.parentNode; }
  scrollIntoView() {}
}
FakeText.prototype.__defineGetter__("parentElement", function () { return this.parentNode; });

function findable(pageText, quote) {
  const body = new FakeElem("body", [new FakeElem("p", [new FakeText(pageText)])]);
  const highlights = new Map();
  const env = {
    document: { body, adoptedStyleSheets: [], createRange: () => ({ setStart() {}, setEnd() {} }) },
    CSS: { highlights },
    Highlight: class { constructor(...r) { this.ranges = r; } },
    CSSStyleSheet: class { replaceSync() {} },
    state: {},
  };
  return highlightInPage({ action: "highlight", quotes: [quote] }, env).matched.length === 1;
}

test("normalizeForMatch and the reader's highlight finder agree on what matches", () => {
  const page = "The user\u2019s  Well\u2013Known\u00a0S\u00adession \u201Cends\u201D here.\n";
  const quotes = ["the user's well-known session \"ends\" here.", "WELL-KNOWN SESSION", "users", "user's well known", "session  ends"];
  for (const quote of quotes) {
    const folded = normalizeForMatch(page).includes(normalizeForMatch(quote));
    assert.equal(findable(page, quote), folded, `disagree on: ${quote}`);
  }
});
