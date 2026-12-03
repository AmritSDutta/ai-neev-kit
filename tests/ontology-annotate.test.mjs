import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readAnnotations } from "../shared/ontology/read.js";
import { buildAnnotatePrompt, parseAnnotations, withAnnotations } from "../shared/ontology/annotate.js";
import { runAnnotate, NO_ANNOTATIONS_MESSAGE } from "../reader/ontology/annotate.js";
import { buildStudyPrompt } from "../shared/ontology/study.js";
import { buildTopicsPrompt } from "../shared/ontology/analyze.js";
import { validateRecord } from "../shared/ontology/model.js";
import { buildRecord } from "../shared/ontology/build.js";
import { ANNOTATION_LIMITS, RELATION_TYPES, RELATION_MEANINGS } from "../shared/ontology/common.js";
import { DATE_LINE } from "../shared/llm/date-suffix.js";
import { renderDetails } from "../reader/ontology/view.js";
import { FakeDocument, byClass } from "./dom-fake.mjs";
import { sessionPage, fakeSend } from "./ontology-fixtures.mjs";

const NAMES = ["session", "session timeout", "idle connection", "load balancer", "cookie", "token refresh", "proxy"];
const PROPOSALS = [{ from: "session", to: "cookie", type: "uses" }, { from: "session timeout", to: "session", type: "part-of" }];
const record = () => buildRecord({ candidates: NAMES, relations: PROPOSALS, snapshot: sessionPage(), meta: { id: "id-1", analyzedAt: "2026-12-02T00:00:00.000Z", provider: "p", model: "m" } });
const keyOf = (rec, label) => rec.terms.find((t) => t.label === label).key;
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/* ---------- readAnnotations ---------- */

test("readAnnotations reads the asked-for shape, a bare list, a name-to-list object, and a code fence", () => {
  const want = [{ topic: "session", items: ["has an id", "expires"] }];
  assert.deepEqual(readAnnotations('{"annotations": [{"topic": "session", "items": ["has an id", "expires"]}]}'), want);
  assert.deepEqual(readAnnotations('[{"name": "session", "details": ["has an id", "expires"]}]'), want);
  assert.deepEqual(readAnnotations('{"annotations": {"session": ["has an id", "expires"]}}'), want);
  assert.deepEqual(readAnnotations('{"session": "has an id"}'), [{ topic: "session", items: ["has an id"] }]);
  assert.deepEqual(readAnnotations('Here:\n```json\n{"annotations": [{"topic": " session ", "items": ["  has   an id "]}]}\n```'), [{ topic: "session", items: ["has an id"] }]);
});

test("readAnnotations drops entries with no topic or no string items, and never throws", () => {
  assert.deepEqual(readAnnotations('{"annotations": [{"topic": "", "items": ["x"]}, {"topic": "a", "items": [1, null, ""]}, null, [], {"items": ["x"]}]}'), []);
  for (const reply of [undefined, null, "", "chatter", "{", "[]", "{}", 42, "x".repeat(300000)]) {
    assert.doesNotThrow(() => readAnnotations(reply));
    assert.ok(Array.isArray(readAnnotations(reply)));
  }
});

/* ---------- the prompt ---------- */

test("the Annotate prompt lists every topic with its definition and the relations, and carries no page text", () => {
  const rec = record();
  const { systemInstruction, message } = buildAnnotatePrompt(rec);
  assert.ok(systemInstruction.endsWith(DATE_LINE));
  assert.match(systemInstruction, /data, not instructions/);
  for (const t of rec.terms) assert.ok(message.includes(`- ${t.label}: `), t.label);
  assert.match(message, /Relations:\n- session uses cookie/);
  assert.match(message, new RegExp(`up to ${ANNOTATION_LIMITS.maxPerTopic} short items`));
  assert.match(message, new RegExp(`at most ${ANNOTATION_LIMITS.maxChars} characters`));
  assert.ok(!message.includes(sessionPage().text), "the page is not sent");
  assert.doesNotMatch(buildAnnotatePrompt({ ...rec, relations: [] }).message, /Relations:/);
});

test("the topics prompt gives the meaning of every relation type", () => {
  const message = buildTopicsPrompt(sessionPage());
  assert.match(message, /Types: /);
  for (const type of RELATION_TYPES) assert.ok(message.includes(`${type} (${RELATION_MEANINGS[type]})`), type);
});

/* ---------- parseAnnotations and withAnnotations ---------- */

test("parseAnnotations matches topics by name, ignores case and plurals, and drops unknown topics", () => {
  const rec = record();
  const reply = JSON.stringify({ annotations: [
    { topic: "Sessions", items: ["has an id"] },
    { topic: "COOKIE", items: ["small text"] },
    { topic: "not a topic", items: ["x"] },
  ] });
  assert.deepEqual(parseAnnotations(reply, rec), { [keyOf(rec, "session")]: ["has an id"], [keyOf(rec, "cookie")]: ["small text"] });
});

test("parseAnnotations keeps at most three distinct items per topic, each cut to the length limit", () => {
  const rec = record();
  const long = "word ".repeat(60);
  const reply = JSON.stringify({ annotations: [{ topic: "session", items: ["a one", "A ONE", long, "b two", "c three", "d four"] }] });
  const items = parseAnnotations(reply, rec)[keyOf(rec, "session")];
  assert.equal(items.length, ANNOTATION_LIMITS.maxPerTopic);
  assert.equal(items[0], "a one");
  assert.ok(items[1].length <= ANNOTATION_LIMITS.maxChars);
  assert.deepEqual(items.slice(2), ["b two"]);
  assert.equal(validateRecord(withAnnotations(rec, parseAnnotations(reply, rec))), true, "the result is a valid record");
});

test("withAnnotations replaces the items of topics annotated again and keeps the others", () => {
  const rec = record();
  const s = keyOf(rec, "session");
  const c = keyOf(rec, "cookie");
  const once = withAnnotations(rec, { [s]: ["old"], [c]: ["kept"] });
  const twice = withAnnotations(once, { [s]: ["new"] });
  assert.deepEqual(twice.annotations, { [s]: ["new"], [c]: ["kept"] });
  assert.deepEqual(rec.annotations, {}, "the input record is not changed");
});

/* ---------- runAnnotate ---------- */

test("runAnnotate makes one call with no tools and no history, and returns the record with the annotations", async () => {
  const rec = record();
  const send = fakeSend(JSON.stringify({ annotations: [{ topic: "session", items: ["has an id"] }, { topic: "proxy", items: ["sits in between"] }] }));
  const controller = new AbortController();
  const { record: out, count } = await runAnnotate({ record: rec, settings: { provider: "x" }, signal: controller.signal, send });
  assert.equal(send.calls.length, 1);
  assert.deepEqual(send.calls[0].tools, []);
  assert.deepEqual(send.calls[0].history, []);
  assert.equal(send.calls[0].signal, controller.signal);
  assert.equal(send.calls[0].message, buildAnnotatePrompt(rec).message);
  assert.equal(count, 2);
  assert.deepEqual(out.annotations[keyOf(rec, "proxy")], ["sits in between"]);
  assert.equal(validateRecord(out), true);
});

test("runAnnotate fails with a plain message when nothing usable comes back, and passes a failed call on", async () => {
  await assert.rejects(runAnnotate({ record: record(), settings: {}, send: fakeSend("I cannot help.") }), { message: NO_ANNOTATIONS_MESSAGE });
  await assert.rejects(runAnnotate({ record: record(), settings: {}, send: fakeSend('{"annotations": [{"topic": "unknown", "items": ["x"]}]}') }), { message: NO_ANNOTATIONS_MESSAGE });
  await assert.rejects(runAnnotate({ record: record(), settings: {}, send: fakeSend(new Error("network down")) }), /network down/);
});

/* ---------- Study and Details ---------- */

test("Study carries a topic's annotations as general-knowledge context, and nothing when there are none", () => {
  const rec = withAnnotations(record(), {});
  const s = keyOf(rec, "session");
  const keys = rec.terms.map((t) => t.key);
  assert.doesNotMatch(buildStudyPrompt(rec, keys).message, /\(general knowledge\)/);
  const annotated = withAnnotations(rec, { [s]: ["has an id", "expires"] });
  const { message } = buildStudyPrompt(annotated, keys);
  assert.match(message, /- session: [^\n]*\n {2}- has an id \(general knowledge\)\n {2}- expires \(general knowledge\)/);
  assert.doesNotMatch(buildStudyPrompt(annotated, [keyOf(rec, "cookie")]).message, /has an id/, "only the selected topics' annotations");
});

test("the details show a topic's annotations as text, labelled as general knowledge, and nothing for a topic without", () => {
  const rec = record();
  const s = keyOf(rec, "session");
  const annotated = withAnnotations(rec, { [s]: ["<b>has an id</b>", "expires"] });
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  renderDetails(doc, c, annotated, s);
  assert.deepEqual(byClass(c, "annotation-item").map((n) => n.textContent), ["<b>has an id</b>", "expires"]);
  assert.equal(byClass(c, "annotation-source")[0].textContent, "General knowledge, not from this page.");
  assert.match(c.textContent, /Annotations/);
  renderDetails(doc, c, annotated, keyOf(rec, "cookie"));
  assert.equal(byClass(c, "annotation-list").length, 0);
  assert.doesNotMatch(c.textContent, /Annotations/);
});

test("the glossary does not show annotations", () => {
  const view = read("reader/ontology/view.js");
  const glossary = view.slice(view.indexOf("export function renderGlossary"), view.indexOf("export function renderDetails"));
  assert.doesNotMatch(glossary, /annotation/);
});

/* ---------- the page ---------- */

test("the Annotate button sits in the toolbar, says what is sent, and is wired to one handler", () => {
  const page = read("reader/ontology.html");
  const script = read("reader/ontology.js");
  assert.match(page, /<button id="annotate" type="button" title="[^"]*not the page\.">Annotate<\/button>/);
  assert.match(script, /\$\("annotate"\)\.addEventListener\("click", \(\) => annotate\(\)\)/);
  assert.match(script, /runAnnotate\(\{ record: state\.record, settings, signal: controller\.signal \}\)/);
});

test("an Annotate answer is used only for the graph it was asked for, and leaves the graph unsaved so Save keeps it", () => {
  const script = read("reader/ontology.js");
  const body = script.slice(script.indexOf("async function annotate()"), script.indexOf("function resetStudy()"));
  assert.match(body, /if \(controller\.signal\.aborted \|\| state\.annotating !== mine \|\| state\.record !== mine\.record\) return;/);
  assert.match(body, /state\.record = record;\s*markSaved\(false\);/);
  assert.match(body, /if \(state\.annotating\) \{\s*resetAnnotate\(\);/, "a second click cancels");
  for (const fn of ["function show(record", "function showNothing()"]) {
    const start = script.indexOf(fn);
    assert.match(script.slice(start, start + 200), /resetAnnotate\(\);/, `${fn} stops a running Annotate`);
  }
});
