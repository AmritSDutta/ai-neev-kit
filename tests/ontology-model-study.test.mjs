import test from "node:test";
import assert from "node:assert/strict";
import { validateRecord, urlKey, buildGraph } from "../shared/ontology/model.js";
import { buildStudyPrompt, parseStudy, studyQueries, normalizeLinks, selectTerms, STUDY_LIMITS } from "../shared/ontology/study.js";
import { buildRecord } from "../shared/ontology/build.js";
import { analyzePage } from "../shared/ontology/analyze.js";
import { OntologyError } from "../shared/ontology/common.js";
import { sessionPage, fakeSend, FIXED } from "./ontology-fixtures.mjs";

const META = { id: "id-1", analyzedAt: "2026-12-02T00:00:00.000Z", provider: "fake", model: "m" };
const PROPOSALS = [
  { from: "session", to: "cookie", type: "uses" },
  { from: "session timeout", to: "session", type: "part-of" },
  { from: "load balancer", to: "proxy", type: "related-to" },
  { from: "token refresh", to: "session", type: "related-to" },
  { from: "cookie", to: "proxy", type: "related-to" },
];
const record = () => buildRecord({ candidates: ["session", "session timeout", "idle connection", "load balancer", "cookie", "token refresh", "proxy"], relations: PROPOSALS, snapshot: sessionPage(), meta: META });
/** A relation of the record that has no page sentence behind it. */
const generalIndex = (r) => r.relations.findIndex((rel) => rel.origin === "general");
const clone = (v) => JSON.parse(JSON.stringify(v));
const keyOf = (r, label) => r.terms.find((t) => t.label === label).key;

/* ---------- validateRecord ---------- */

test("a record the engine builds is valid", () => {
  assert.equal(validateRecord(record()), true);
});

test("validateRecord refuses anything that is not exactly a version 1 record", () => {
  const good = record();
  assert.ok(generalIndex(good) >= 0 && good.relations.some((r) => r.origin === "page"), "the sample has both kinds of relation");
  const g = generalIndex(good);
  const page = good.relations.findIndex((r) => r.origin === "page");
  const tampered = [
    (r) => { r.version = 2; },
    (r) => { r.version = 3; },
    (r) => { r.version = 4; },
    (r) => { r.version = 0; },
    (r) => { r.version = "1"; },
    (r) => { delete r.annotations; },
    (r) => { r.annotations = []; },
    (r) => { r.annotations = { nope: ["x"] }; },
    (r) => { r.annotations = { [r.terms[0].key]: [] }; },
    (r) => { r.annotations = { [r.terms[0].key]: ["a", "b", "c", "d"] }; },
    (r) => { r.annotations = { [r.terms[0].key]: ["x".repeat(121)] }; },
    (r) => { r.annotations = { [r.terms[0].key]: [""] }; },
    (r) => { r.annotations = { [r.terms[0].key]: [5] }; },
    (r) => { r.extra = true; },
    (r) => { delete r.dropped; },
    (r) => { r.source.extra = 1; },
    (r) => { r.source.mode = "model"; },
    (r) => { r.source.url = 5; },
    (r) => { r.source.short = true; },
    (r) => { r.terms[0].extra = 1; },
    (r) => { r.terms[0].key = "Has Space"; },
    (r) => { r.terms[1].key = r.terms[0].key; },
    (r) => { r.terms[0].count = 0; },
    (r) => { r.terms[0].score = 1.5; },
    (r) => { r.terms[0].label = "a b c d e f g"; },
    (r) => { r.terms[0].definition = "x".repeat(301); },
    (r) => { r.terms[0].definitionFrom = "somewhere"; },
    (r) => { r.terms = []; },
    (r) => { r.terms = [...r.terms, ...r.terms.map((t, i) => ({ ...t, key: `k${i}x` }))]; },
    (r) => { r.relations[0].from = "nope"; },
    (r) => { r.relations[0].to = r.relations[0].from; },
    (r) => { r.relations[0].type = "likes"; },
    (r) => { delete r.relations[0].origin; },
    (r) => { r.relations[0].origin = "nearby"; },
    (r) => { r.relations[0].level = 1; },
    (r) => { r.relations[page].evidence = ""; },
    (r) => { r.relations[page].weight = 0; },
    (r) => { r.relations[g].evidence = "A sentence."; },
    (r) => { r.relations[g].weight = 1; },
    (r) => { r.relations.push({ ...r.relations[0], from: r.relations[0].to, to: r.relations[0].from }); },
    (r) => { r.relations = Array.from({ length: 46 }, () => r.relations[0]); },
  ];
  for (const [i, change] of tampered.entries()) {
    const bad = clone(good);
    change(bad);
    assert.equal(validateRecord(bad), false, `tamper ${i} was accepted`);
  }
  for (const value of [null, undefined, 5, "x", [], {}]) assert.equal(validateRecord(value), false);
});

test("a record the engine builds is version 1, starts with no annotations, and every relation has an origin", () => {
  const r = record();
  assert.equal(r.version, 1);
  assert.deepEqual(r.annotations, {});
  assert.ok(r.relations.length > 0);
  assert.ok(r.relations.every((rel) => rel.origin === "page" || rel.origin === "general"));
  assert.ok(r.relations.every((rel) => (rel.origin === "page" ? rel.evidence.length > 0 && rel.weight >= 1 : rel.evidence === "" && rel.weight === 0)));
  assert.equal(validateRecord(r), true);
});

test("an older record is not read: nothing was released with one", () => {
  for (const version of [2, 3]) {
    const old = clone(record());
    old.version = version;
    assert.equal(validateRecord(old), false);
  }
});

test("a short record is valid only when it says it is short", () => {
  const short = buildRecord({ candidates: ["gamma ray"], relations: [], snapshot: { title: "", url: "https://x.test/", headings: [], text: "A gamma ray burst. Another gamma ray burst." }, meta: META });
  assert.equal(short.source.short, true);
  assert.equal(validateRecord(short), true);
  const lie = clone(short);
  lie.source.short = false;
  assert.equal(validateRecord(lie), false);
});

/* ---------- urlKey and buildGraph ---------- */

test("urlKey drops the hash so the same page has one key, and always returns a string", () => {
  assert.equal(urlKey("https://example.com/a?b=1#top"), "https://example.com/a?b=1");
  assert.equal(urlKey("https://example.com/a#x"), urlKey("https://example.com/a#y"));
  assert.notEqual(urlKey("https://example.com/a?b=1"), urlKey("https://example.com/a?b=2"));
  assert.equal(urlKey("not a url"), "not a url");
  assert.equal(urlKey(undefined), "");
});

test("buildGraph gives nodes with degree and the five best as top, and edges with their evidence", () => {
  const r = record();
  const graph = buildGraph(r);
  assert.equal(graph.nodes.length, r.terms.length);
  assert.equal(graph.nodes.filter((n) => n.top).length, 5);
  assert.equal(graph.edges.length, r.relations.length);
  const total = graph.nodes.reduce((n, node) => n + node.degree, 0);
  assert.equal(total, 2 * r.relations.length);
  assert.ok(graph.edges.every((e) => typeof e.evidence === "string" && e.origin === (e.evidence ? "page" : "general")));
  assert.ok(graph.edges.every((e) => e.origin === "page" || e.origin === "general"));
  assert.equal(graph.termByKey.get(r.terms[0].key), r.terms[0]);
  assert.deepEqual(buildGraph(null), { nodes: [], edges: [], termByKey: new Map() });
});

/* ---------- study ---------- */

test("the study prompt holds only the selected topics, their definitions, and the evidence among them, never the page", () => {
  const r = record();
  const keys = [keyOf(r, "session"), keyOf(r, "cookie")];
  const { message, systemInstruction } = buildStudyPrompt(r, keys);
  assert.match(message, /session/);
  assert.match(message, /cookie/i);
  assert.match(message, /\{"questions": \[/);
  assert.doesNotMatch(message, /load balancer|proxy/i, "unselected topics are not sent");
  assert.ok(!message.includes(sessionPage().text));
  assert.match(systemInstruction, /JSON only/);
});

test("the study prompt lists the relations among the selected topics, page ones first with their sentence, general ones marked, at most 12", () => {
  const r = clone(record());
  r.terms = Array.from({ length: 10 }, (_, i) => ({ ...r.terms[0], key: `topic-${i}`, label: `topic ${i}`, score: 1 - i / 100, definition: `Topic ${i} is a thing.` }));
  const keys = r.terms.map((t) => t.key);
  r.relations = [];
  let n = 0;
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const general = n % 2 === 0;
      r.relations.push({ from: keys[i], to: keys[j], type: "related-to", origin: general ? "general" : "page", evidence: general ? "" : `Evidence number ${n}.`, weight: general ? 0 : 1 + (n % 3) });
      n += 1;
    }
  }
  const { message } = buildStudyPrompt(r, keys);
  const lines = message.split("\n").filter((l) => /^- topic \d+ related-to topic \d+/.test(l));
  assert.equal(lines.length, STUDY_LIMITS.maxRelationLines);
  assert.equal(STUDY_LIMITS.maxRelationLines, 12);
  const firstGeneral = lines.findIndex((l) => /\(general knowledge\)/.test(l));
  assert.ok(lines.slice(0, firstGeneral < 0 ? lines.length : firstGeneral).every((l) => /Evidence number/.test(l)), "page relations come first");
  assert.ok(lines.filter((l) => /Evidence number/.test(l)).length === 12 || firstGeneral > 0);
  const onlyGeneral = clone(r);
  onlyGeneral.relations = onlyGeneral.relations.filter((x) => x.origin === "general");
  assert.match(buildStudyPrompt(onlyGeneral, keys).message, /topic 0 related-to topic 1 \(general knowledge\)/);
});

test("the study prompt needs a selection, ignores unknown keys, and uses at most 10 topics", () => {
  const r = record();
  assert.throws(() => buildStudyPrompt(r, []), (e) => e instanceof OntologyError && /Select at least one/.test(e.message));
  assert.throws(() => buildStudyPrompt(r, ["nope"]), OntologyError);
  assert.equal(selectTerms(r, r.terms.map((t) => t.key)).length, r.terms.length);
  const many = { ...r, terms: Array.from({ length: 10 }, (_, i) => ({ ...r.terms[0], key: `t${i}`, label: `topic ${i}`, score: 1 - i / 100 })) };
  assert.equal(selectTerms(many, many.terms.map((t) => t.key)).length, STUDY_LIMITS.maxSelected);
  assert.equal(selectTerms({ ...many, terms: [...many.terms, ...many.terms.map((t) => ({ ...t, key: `u${t.key}` }))] }, [...many.terms.map((t) => t.key), ...many.terms.map((t) => `u${t.key}`)]).length, 10);
});

test("parseStudy keeps good questions, drops short, long, and linked ones, and caps at 8", () => {
  const r = record();
  const keys = r.terms.map((t) => t.key);
  const reply = JSON.stringify({
    questions: [
      "How does a session timeout work?",
      "Why?",
      `${"long ".repeat(60)}?`,
      "Where can I read more at https://evil.example/page?",
      "See www.evil.example for details on cookies?",
      "How does a session timeout work?",
      "What is a cookie used for in a session?",
      ...Array.from({ length: 20 }, (_, i) => `Question number ${i} about idle connection?`),
    ],
  });
  const out = parseStudy(reply, r, keys);
  assert.equal(out.length, STUDY_LIMITS.maxQuestions);
  assert.equal(out[0].question, "How does a session timeout work?");
  assert.equal(out.filter((q) => q.question === "How does a session timeout work?").length, 1);
  assert.ok(out.every((q) => q.question.length >= 10 && q.question.length <= 200 && !/https?:|www\./i.test(q.question)));
});

test("chatter is not a question, and questions without a question mark are still kept when they ask or tell", () => {
  const r = record();
  const keys = [keyOf(r, "session")];
  const reply = JSON.stringify({ questions: ["I am not able to help with that.", "Sure, here are some questions", "Here you go, enjoy your study", "Explain how a session timeout works", "What is a session", "Why do sessions end?"] });
  assert.deepEqual(parseStudy(reply, r, keys).map((q) => q.question), ["Explain how a session timeout works", "What is a session", "Why do sessions end?"]);
  assert.deepEqual(parseStudy("I cannot help with that request, sorry.", r, keys), []);
});

test("the code, not the model, links each question to the selected topics it mentions", () => {
  const r = record();
  const keys = [keyOf(r, "session"), keyOf(r, "cookie"), keyOf(r, "proxy")];
  const reply = JSON.stringify({ questions: [{ question: "What is a cookie used for?", keys: ["proxy"], terms: ["proxy"] }, "What is a proxy and a cookie?", "What is the weather like?"] });
  const out = parseStudy(reply, r, keys);
  assert.deepEqual(out[0].keys, [keyOf(r, "cookie")], "the model's own keys are ignored");
  assert.deepEqual(out[1].keys.sort(), [keyOf(r, "cookie"), keyOf(r, "proxy")].sort());
  assert.deepEqual(out[2].keys, [], "a question that names none is kept but unlinked");
  const unselected = parseStudy('["How does a load balancer route requests?"]', r, [keyOf(r, "session")]);
  assert.deepEqual(unselected[0].keys, [], "only selected topics are linked");
});

test("parseStudy reads the reply as tolerantly as the topics", () => {
  const r = record();
  const keys = [keyOf(r, "session")];
  for (const reply of ['```json\n{"questions": ["What is a session?"]}\n```', '["What is a session?"]', "1. What is a session?", "Sure!\n- What is a session?"]) {
    assert.deepEqual(parseStudy(reply, r, keys).map((q) => q.question), ["What is a session?"], reply);
  }
  assert.deepEqual(parseStudy("", r, keys), []);
});

test("studyQueries gives at most 3 labels, best scored first", () => {
  const r = record();
  const queries = studyQueries(r, r.terms.map((t) => t.key));
  assert.equal(queries.length, 3);
  assert.deepEqual(queries, selectTerms(r, r.terms.map((t) => t.key)).slice(0, 3).map((t) => t.label));
  assert.deepEqual(studyQueries(r, []), []);
});

test("normalizeLinks keeps only http and https links, once each, clipped, at most 5", () => {
  const results = [
    { title: "One", url: "https://a.example/x", snippet: "s1" },
    { title: "Dup", url: "https://a.example/x", snippet: "s2" },
    { title: "Script", url: "javascript:alert(1)" },
    { title: "Data", url: "data:text/html,<b>x</b>" },
    { title: "File", url: "file:///etc/passwd" },
    { title: "Ftp", url: "ftp://a.example/f" },
    { title: "Creds", url: "https://user:pw@a.example/" },
    { title: "Bad", url: "not a url" },
    { title: "Missing" },
    { title: "x".repeat(300), url: "http://b.example/y", snippet: "y".repeat(500) },
    ...Array.from({ length: 10 }, (_, i) => ({ title: `T${i}`, url: `https://c.example/${i}`, content: `c${i}` })),
  ];
  const out = normalizeLinks({ results });
  assert.equal(out.length, STUDY_LIMITS.maxLinksPerQuery);
  assert.deepEqual(out.map((l) => l.url).slice(0, 2), ["https://a.example/x", "http://b.example/y"]);
  assert.ok(out.every((l) => /^https?:\/\//.test(l.url) && l.host && l.title.length <= STUDY_LIMITS.maxLinkTitleChars && l.snippet.length <= STUDY_LIMITS.maxSnippetChars));
  assert.deepEqual(normalizeLinks(results.slice(0, 1)).map((l) => l.host), ["a.example"]);
  assert.deepEqual(normalizeLinks(null), []);
  assert.equal(normalizeLinks([{ url: "https://z.example/" }])[0].title, "z.example", "a missing title falls back to the host");
});

/* ---------- a reply that is entirely invented ---------- */

test("a reply whose topics are all off the page is retried once and then fails: no topics are built by code", async () => {
  const send = fakeSend('{"topics": ["quantum entanglement", "blockchain", "metaverse", "synergy", "paradigm"]}');
  await assert.rejects(analyzePage({ snapshot: sessionPage(), settings: {}, send, decision: { isReady: () => false }, ...FIXED }), (e) => e instanceof OntologyError);
  assert.equal(send.calls.length, 2);
});
