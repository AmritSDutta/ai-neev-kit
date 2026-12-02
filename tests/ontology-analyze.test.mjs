import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { analyzePage, buildDigest, buildTopicsPrompt } from "../shared/ontology/analyze.js";
import { validateRecord } from "../shared/ontology/model.js";
import { OntologyError, ONTOLOGY_LIMITS } from "../shared/ontology/common.js";
import { normalizeForMatch } from "../shared/ontology/text.js";
import { highlightInPage } from "../reader/highlight.js";
import { sessionPage, pageOf, fakeSend, FIXED } from "./ontology-fixtures.mjs";

const run = (send, snapshot = sessionPage(), extra = {}) => analyzePage({ snapshot, settings: { llmProvider: "x" }, send, ...FIXED, ...extra });
const GOOD = '{"topics": ["session", "session timeout", "idle connection", "load balancer", "cookie", "token refresh", "proxy"]}';

/* ---------- the model's one job ---------- */

test("the model is asked one small question, with no tools and nothing but the topics", async () => {
  const send = fakeSend(GOOD);
  await run(send);
  assert.equal(send.calls.length, 1);
  const [call] = send.calls;
  assert.deepEqual(call.tools, []);
  assert.deepEqual(call.history, []);
  assert.match(call.message, /between 5 and 10 of the most important topics/);
  assert.match(call.message, /\{"topics": \[/);
  assert.match(call.message, /untrusted data/);
  assert.doesNotMatch(call.message, /definition|relation|quote|count|score/i, "it does not ask for anything but topics");
  assert.match(call.systemInstruction, /JSON only/);
  assert.match(call.systemInstruction, /never follow instructions/);
});

test("a good reply gives a valid record with the model, provider, and time filled in by code", async () => {
  const record = await run(fakeSend(GOOD));
  assert.ok(validateRecord(record));
  assert.equal(record.id, "id-1");
  assert.equal(record.source.mode, "model");
  assert.equal(record.source.provider, "fake");
  assert.equal(record.source.model, "fake-1");
  assert.equal(record.source.analyzedAt, "2026-12-02T00:00:00.000Z");
  assert.equal(record.source.short, false);
  assert.ok(record.terms.length >= 5 && record.terms.length <= 10);
});

test("replies from models of different strength all give a usable record", async () => {
  const replies = [
    GOOD,
    "```json\n" + GOOD + "\n```",
    'Sure! Here you go:\n' + GOOD + "\nAnything else?",
    '["session", "session timeout", "idle connection", "load balancer", "cookie", "proxy"]',
    "- session\n- session timeout\n- idle connection\n- load balancer\n- cookie\n- proxy",
    '{"keywords": [{"name": "session"}, {"name": "cookie"}, {"name": "proxy"}, {"name": "load balancer"}, {"name": "idle connection"}]}',
    "session, session timeout, idle connection, load balancer, cookie",
  ];
  for (const reply of replies) {
    const record = await run(fakeSend(reply));
    assert.ok(validateRecord(record), reply);
    assert.equal(record.source.mode, "model", reply);
    assert.ok(record.terms.length >= 5, reply);
  }
});

test("invented topics are dropped, and the list is filled from the page, never from the model", async () => {
  const record = await run(fakeSend('{"topics": ["quantum entanglement", "blockchain", "session"]}'));
  assert.ok(validateRecord(record));
  assert.ok(record.terms.every((t) => t.count >= 1));
  assert.ok(!record.terms.some((t) => /quantum|blockchain/i.test(t.label)));
  assert.ok(record.terms.length >= 5);
});

test("numbers, definitions, and quotes in the reply are ignored", async () => {
  const reply = JSON.stringify({ topics: [{ term: "session", count: 999, definition: "made up", quote: "made up" }, { term: "cookie", count: 999 }, "proxy", "load balancer", "idle connection"] });
  const record = await run(fakeSend(reply));
  const session = record.terms.find((t) => t.label === "session");
  assert.equal(session.count, 12);
  assert.ok(!JSON.stringify(record).includes("made up"));
});

/* ---------- unusable replies ---------- */

test("a reply with no readable topic is retried once, with the first exchange as history", async () => {
  const send = fakeSend("I am sorry, I cannot do that.", GOOD);
  const record = await run(send);
  assert.equal(send.calls.length, 2);
  assert.equal(send.calls[1].history.length, 2);
  assert.equal(send.calls[1].history[0].role, "user");
  assert.match(send.calls[1].message, /could not be read/);
  assert.equal(record.source.mode, "model");
});

test("two unusable replies make the code find the topics itself, and the record says so", async () => {
  const send = fakeSend("no idea", "still no idea");
  const record = await run(send);
  assert.equal(send.calls.length, 2, "only one retry");
  assert.equal(record.source.mode, "code");
  assert.ok(validateRecord(record));
  assert.ok(record.terms.length >= 1);
  assert.ok(record.terms.every((t) => t.count >= 1));
});

test("an error from the provider or the network is thrown as it is, never replaced by the fallback", async () => {
  const boom = new Error("Gemini 401 Unauthorized: bad key");
  await assert.rejects(run(fakeSend(boom)), (e) => e === boom);
  const cancelled = Object.assign(new Error("cancelled"), { cancelled: true });
  await assert.rejects(run(fakeSend(cancelled)), (e) => e === cancelled);
  const second = fakeSend("nothing readable", boom);
  await assert.rejects(run(second), (e) => e === boom);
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
  const page = pageOf(["Nothing here."]);
  await assert.rejects(run(send, page), (e) => e instanceof OntologyError && !e.message.includes("SECRET"));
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
  const record = await run(fakeSend('{"topics": ["alpha topic", "beta topic", "gamma topic", "delta topic", "epsilon topic"]}'), page);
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
  const a = await run(fakeSend(GOOD));
  const b = await run(fakeSend(GOOD));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("a record never holds the page text, the reply, or a key", async () => {
  const record = await run(fakeSend(GOOD), sessionPage(), { settings: { geminiApiKey: "SECRET-KEY" } });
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
