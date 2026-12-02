import test from "node:test";
import assert from "node:assert/strict";
import { readTopics, readQuestions, readStrings, readRelations } from "../shared/ontology/read.js";
import { ONTOLOGY_LIMITS } from "../shared/ontology/common.js";

/* Replies that stand for models of different strength. Each row has one defined result. */
const ROWS = [
  ["a clean object", '{"topics": ["session timeout", "idle connection"]}', ["session timeout", "idle connection"]],
  ["a bare array", '["session timeout", "idle connection"]', ["session timeout", "idle connection"]],
  ["a code fence", '```json\n{"topics": ["alpha one", "beta"]}\n```', ["alpha one", "beta"]],
  ["a bare code fence", '```\n["alpha one", "beta"]\n```', ["alpha one", "beta"]],
  ["prose around JSON", 'Sure! Here are the topics:\n{"topics": ["alpha one", "beta"]}\nI hope this helps.', ["alpha one", "beta"]],
  ["another key name", '{"keywords": ["alpha one", "beta"]}', ["alpha one", "beta"]],
  ["an unknown key name", '{"stuff": ["alpha one", "beta"]}', ["alpha one", "beta"]],
  ["a nested list", '{"answer": {"topics": ["alpha one", "beta"]}}', ["alpha one", "beta"]],
  ["objects with term", '{"topics": [{"term": "alpha one"}, {"term": "beta"}]}', ["alpha one", "beta"]],
  ["objects with another field name", '[{"name": "alpha one", "why": "x"}, {"label": "beta"}]', ["alpha one", "beta"]],
  ["objects with an unknown field name", '[{"zzz": "alpha one"}]', ["alpha one"]],
  ["extra fields", '{"topics": ["alpha one", "beta"], "confidence": 0.9, "note": "ok"}', ["alpha one", "beta"]],
  ["trailing commas", '{"topics": ["alpha one", "beta",],}', ["alpha one", "beta"]],
  ["single quotes", "{'topics': ['alpha one', 'beta']}", ["alpha one", "beta"]],
  ["a bulleted list", "- alpha one\n- beta\n- gamma", ["alpha one", "beta", "gamma"]],
  ["a numbered list", "1. alpha one\n2) beta\n3. gamma", ["alpha one", "beta", "gamma"]],
  ["bold bullets with a lead-in line", "Here are the topics:\n* **alpha one**\n* **beta**", ["alpha one", "beta"]],
  ["a one-line comma list", "alpha one, beta, gamma", ["alpha one", "beta", "gamma"]],
  ["a one-line list with a label", "Topics: alpha one, beta, gamma.", ["alpha one", "beta", "gamma"]],
  ["numbers and non-strings are ignored", '{"topics": ["alpha one", null, {"a": 1}, [], true]}', ["alpha one"]],
  ["duplicates after folding", '["Session", "session", "SESSION "]', ["Session"]],
  ["items that are too long", `["fine one", "${"x".repeat(81)}", "one two three four five six seven"]`, ["fine one"]],
  ["chatter", "I cannot help with that.", []],
  ["an empty reply", "", []],
  ["nothing at all", undefined, []],
  ["an empty object", "{}", []],
  ["an empty list", '{"topics": []}', []],
];

for (const [name, reply, expected] of ROWS) {
  test(`readTopics reads ${name}`, () => {
    assert.deepEqual(readTopics(reply), expected);
  });
}

test("readTopics reads at most 30 candidates", () => {
  const many = Array.from({ length: 120 }, (_, i) => `topic number ${i}`);
  assert.equal(readTopics(JSON.stringify({ topics: many })).length, ONTOLOGY_LIMITS.maxCandidates);
});

test("readTopics never throws, whatever it is given", () => {
  for (const reply of [null, 0, {}, [], "{", "[", "}{", "[[[[", '{"topics": [', "\u0000\u0001", "x".repeat(300000)]) {
    assert.doesNotThrow(() => readTopics(reply));
  }
});

test("readTopics gives the same answer for the same reply", () => {
  const reply = 'Sure!\n{"topics": ["b two", "a one", "b two"]}';
  assert.deepEqual(readTopics(reply), readTopics(reply));
});

test("readQuestions reads lists and objects the same way, and keeps question marks", () => {
  assert.deepEqual(readQuestions('{"questions": ["What is a session?", "How does a timeout work?"]}'), ["What is a session?", "How does a timeout work?"]);
  assert.deepEqual(readQuestions("1. What is a session?\n2. How does a timeout work?"), ["What is a session?", "How does a timeout work?"]);
  assert.deepEqual(readQuestions('[{"question": "What is a session?"}]'), ["What is a session?"]);
  assert.deepEqual(readQuestions(""), []);
});

test("readStrings keeps the order of the reply", () => {
  assert.deepEqual(readStrings('["c", "a", "b"]'), ["c", "a", "b"]);
});

/* ---------- relations ---------- */

test("readRelations reads the list under relations, with common names for the ends and the type", () => {
  const reply = JSON.stringify({ topics: ["a", "b"], relations: [{ from: "a", to: "b", type: "uses" }, { source: "b", target: "a", relation: "Part Of" }, { subject: "a", object: "c", kind: "is_a" }] });
  assert.deepEqual(readRelations(reply), [
    { from: "a", to: "b", type: "uses" },
    { from: "b", to: "a", type: "part-of" },
    { from: "a", to: "c", type: "is-a" },
  ]);
});

test("readRelations copes with fences, prose, other key names, and returns nothing for anything else", () => {
  const list = '[{"from": "x", "to": "y", "type": "causes"}]';
  assert.equal(readRelations('```json\n{"topics": ["x"], "relations": ' + list + "}\n```").length, 1);
  assert.equal(readRelations('Sure! {"links": ' + list + "} Done.").length, 1);
  assert.equal(readRelations('{"edges": ' + list + "}").length, 1);
  for (const bad of [undefined, null, "", "no json here", "[]", '{"topics": ["a"]}', '{"relations": "none"}', '{"relations": [1, "x", null, [], {}]}', '{"relations": [{"from": "a"}]}', "{broken"]) {
    assert.deepEqual(readRelations(bad), [], String(bad));
  }
});

test("readRelations drops items whose names are too long, and returns at most maxRelations", () => {
  const long = "x".repeat(ONTOLOGY_LIMITS.maxLabelChars + 1);
  assert.deepEqual(readRelations(JSON.stringify({ relations: [{ from: long, to: "b", type: "uses" }] })), []);
  const many = Array.from({ length: 100 }, (_, i) => ({ from: `a${i}`, to: `b${i}`, type: "uses" }));
  assert.equal(readRelations(JSON.stringify({ relations: many })).length, ONTOLOGY_LIMITS.maxRelations);
});

test("readTopics still reads the topics when the reply also has relations", () => {
  const reply = JSON.stringify({ topics: ["alpha one", "beta"], relations: [{ from: "alpha one", to: "beta", type: "uses" }] });
  assert.deepEqual(readTopics(reply), ["alpha one", "beta"]);
});
