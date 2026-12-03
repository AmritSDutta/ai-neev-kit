import test from "node:test";
import assert from "node:assert/strict";
import { buildRecord, CUE_TABLE } from "../shared/ontology/build.js";
import { validateRecord } from "../shared/ontology/model.js";
import { OntologyError, ONTOLOGY_LIMITS, RELATION_TYPES } from "../shared/ontology/common.js";
import { normalizeForMatch, splitSentences, slugKey, clipText, countOccurrences, variantsOf } from "../shared/ontology/text.js";
import { sessionPage, pageOf } from "./ontology-fixtures.mjs";

const META = { id: "id-1", analyzedAt: "2026-12-02T00:00:00.000Z", provider: "fake", model: "m" };
const build = (candidates, snapshot, relations = []) => buildRecord({ candidates, relations, snapshot, meta: META });
const term = (record, label) => record.terms.find((t) => t.label === label);

/* ---------- text helpers ---------- */

test("normalizeForMatch folds case, whitespace, curly quotes, dashes, soft hyphens, and zero-width characters", () => {
  assert.equal(normalizeForMatch("  It\u2019s \u201CA\u201D  well\u2013known\u00a0fact\u00ad!\u200b "), "it's \"a\" well-known fact!");
  assert.equal(normalizeForMatch(null), "");
});

test("countOccurrences counts whole words only", () => {
  assert.equal(countOccurrences("a session and sessions and a subsession", "session"), 1);
  assert.equal(countOccurrences("the cat sat", "cat"), 1);
  assert.equal(countOccurrences("category", "cat"), 0);
  assert.equal(countOccurrences("会话超时设置", "超时"), 1, "scripts without spaces match without word boundaries");
});

test("variantsOf covers plural forms in both directions", () => {
  assert.ok(variantsOf("session").includes("sessions"));
  assert.ok(variantsOf("sessions").includes("session"));
  assert.ok(variantsOf("box").includes("boxes"));
  assert.ok(variantsOf("boxes").includes("box"));
  assert.ok(variantsOf("category").includes("categories"));
  assert.ok(variantsOf("categories").includes("category"));
  assert.ok(variantsOf("databases").includes("database"));
  assert.ok(variantsOf("database").includes("databases"));
});

test("slugKey makes lowercase keys from any script and is never empty", () => {
  assert.equal(slugKey("Session Timeout!"), "session-timeout");
  assert.equal(slugKey("会话 超时"), "会话-超时");
  assert.equal(slugKey("***"), "topic");
  assert.ok(slugKey("x".repeat(200)).length <= ONTOLOGY_LIMITS.maxKeyChars);
});

test("splitSentences splits blocks and sentences, and keeps common abbreviations whole", () => {
  assert.deepEqual(splitSentences("One two. Three four!\nA heading\nSee e.g. this one. Done."), ["One two.", "Three four!", "A heading", "See e.g. this one.", "Done."]);
  assert.deepEqual(splitSentences("会话结束。重新登录！"), ["会话结束。", "重新登录！"]);
  assert.deepEqual(splitSentences(""), []);
});

test("clipText cuts at a word boundary and never goes over the limit", () => {
  const long = "word ".repeat(100);
  for (const max of [10, 50, 300]) assert.ok(clipText(long, max).length <= max);
  assert.ok(clipText(long, 50).endsWith("…"));
  assert.equal(clipText("short", 50), "short");
});

/* ---------- grounding and counting ---------- */

test("a topic that is not on the page is dropped, and the engine does the counting", () => {
  const record = build(["session", "kubernetes", "cookie", "proxy", "load balancer", "idle connection"], sessionPage());
  assert.equal(term(record, "kubernetes"), undefined);
  assert.equal(term(record, "session").count, 12);
  assert.equal(term(record, "cookie").count, 3, "cookie and cookies are one topic");
  assert.equal(record.dropped, 1);
});

test("case and plural forms of one topic merge into one, and the page's most used form is the label", () => {
  const page = pageOf(["Sessions end. A session ends. The sessions are logged. A session is short.", "Another session."]);
  const record = build(["Session", "sessions", "SESSION", "session"], page);
  assert.equal(record.terms.filter((t) => /session/i.test(t.label)).length, 1);
  assert.equal(record.terms[0].count, 5, "Sessions, session, sessions, session, session");
});

test("a topic that only appears inside a longer topic is dropped unless it also stands alone twice", () => {
  const inside = pageOf(["The session timeout is ten minutes. A session timeout can change. Set the session timeout."]);
  assert.equal(term(build(["session timeout", "session"], inside), "session"), undefined);
  assert.ok(term(build(["session timeout", "session"], inside), "session timeout"));
  const alone = pageOf(["The session timeout is ten minutes. A session is short. Each session is unique. Set the session timeout."]);
  assert.ok(term(build(["session timeout", "session"], alone), "session"));
});

test("matching ignores curly quotes, dashes, soft hyphens, and case", () => {
  const page = pageOf(["The user\u2019s well\u2013known  S\u00adession is key. The user\u2019s well\u2013known Session is long."]);
  const record = build(["user's well-known session"], page);
  assert.equal(record.terms[0].count, 2);
});

/* ---------- selection: 5 to 10 ---------- */

const bigPage = () => pageOf([
  "Alpha beta gamma delta. Alpha beta gamma delta. Epsilon zeta eta theta. Epsilon zeta eta theta. Iota kappa lambda mu.",
  "Iota kappa lambda mu. Nu xi omicron pi. Nu xi omicron pi. Rho sigma tau upsilon. Rho sigma tau upsilon. Phi chi psi omega. Phi chi psi omega.",
]);

test("at most 10 topics are kept, even when the model lists more", () => {
  const names = "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron".split(" ");
  const record = build(names, bigPage());
  assert.equal(record.terms.length, ONTOLOGY_LIMITS.maxTerms);
  assert.equal(record.source.short, false);
  assert.ok(validateRecord(record));
});

test("fewer than 5 grounded topics give a short record: the code never adds topics of its own", () => {
  const record = build(["session timeout", "kubernetes"], sessionPage());
  assert.deepEqual(record.terms.map((t) => t.label), ["session timeout"]);
  assert.equal(record.source.short, true);
  assert.equal(record.dropped, 1);
  assert.ok(validateRecord(record));
});

test("a page with too little text returns fewer than 5 and says so, and never pads with invented topics", () => {
  const record = build(["gamma ray", "burst"], pageOf(["A gamma ray burst. Another gamma ray burst appeared."]));
  assert.ok(record.terms.length < ONTOLOGY_LIMITS.minTerms);
  assert.equal(record.source.short, true);
  assert.ok(record.terms.every((t) => t.count >= 1));
  assert.ok(validateRecord(record));
});

test("no topic at all is an OntologyError with a fixed message", () => {
  assert.throws(() => build(["unicorn"], pageOf(["Nothing relevant here."])), (e) => e instanceof OntologyError && e.message === "No topics could be found on this page.");
  assert.throws(() => build([], pageOf([""])), OntologyError);
});

test("a topic seen once, outside the title and headings and beyond the model's first five, is not kept", () => {
  const names = "alpha beta gamma delta epsilon zeta".split(" ");
  const page = pageOf(["Alpha alpha. Beta beta. Gamma gamma. Delta delta. Epsilon epsilon. Zeta once."]);
  const record = build(names, page);
  assert.equal(term(record, "zeta"), undefined);
  assert.equal(record.terms.length, 5);
  const inHeading = build(names, { ...page, headings: ["Zeta"] });
  assert.ok(term(inHeading, "zeta"));
});

test("the score is between 0 and 1, ordered best first, and the title and headings raise it", () => {
  const record = build(["session", "session timeout", "cookie", "proxy", "load balancer"], sessionPage());
  const scores = record.terms.map((t) => t.score);
  assert.deepEqual([...scores].sort((a, b) => b - a), scores);
  assert.ok(scores.every((s) => s >= 0 && s <= 1));
  assert.equal(term(record, "session").inTitle, true);
  assert.equal(term(record, "cookie").inTitle, false);
});

test("the same inputs always give the same record", () => {
  const run = () => build(["session", "cookie", "proxy", "session timeout", "load balancer", "kubernetes"], sessionPage());
  assert.deepEqual(run(), run());
  assert.equal(JSON.stringify(run()), JSON.stringify(run()));
});

test("keys are unique even when two labels make the same slug", () => {
  const page = pageOf(["Foo bar here. Foo-bar there. Foo bar again. Foo-bar again. Another foo bar."]);
  const record = build(["foo bar", "foo-bar"], page);
  assert.equal(new Set(record.terms.map((t) => t.key)).size, record.terms.length);
});

test("keys work for labels in other scripts", () => {
  const record = build(["会话超时"], pageOf(["会话超时是指空闲后关闭。会话超时可以设置。"]));
  assert.equal(record.terms[0].key, "会话超时");
  assert.ok(validateRecord(record));
});

/* ---------- the glossary ---------- */

test("the glossary uses a defining sentence when there is one, and the page's own words", () => {
  const record = build(["session", "cookie", "load balancer", "token refresh", "proxy"], sessionPage());
  assert.equal(term(record, "session").definition, "A session is a period of activity between a user and a server.");
  assert.equal(term(record, "cookie").definition, "A cookie is a small piece of data.");
  assert.ok(record.terms.every((t) => t.definitionFrom === "page"));
});

test("a heading that is only the term is not used as its definition when a longer sentence exists", () => {
  const page = pageOf(["Latency", "Latency is the delay before a transfer begins. High latency hurts."]);
  assert.equal(build(["latency"], page).terms[0].definition, "Latency is the delay before a transfer begins.");
});

test("a topic seen only in a heading that is just the term gets the sentence after it as its definition", () => {
  const page = pageOf(["Constraints", "Every call must have a timeout and a size cap.", "Other text here."], { headings: ["Constraints"] });
  const record = build(["constraints"], page);
  assert.equal(record.terms[0].definition, "Every call must have a timeout and a size cap.");
});

test("list markers are not part of a sentence", () => {
  const page = pageOf(["- A session is a period of activity between a user and a server.", "* Another session starts. 1. A third session."]);
  const record = build(["session"], page);
  assert.equal(record.terms[0].definition, "A session is a period of activity between a user and a server.");
});

test("a definition is clipped to 300 characters", () => {
  const long = `A session is ${"very ".repeat(200)}long.`;
  const record = build(["session"], pageOf([long, "A session again. Another session."]));
  assert.ok(record.terms[0].definition.length <= ONTOLOGY_LIMITS.maxDefinitionChars);
});

/* ---------- relations: one test per type, and the directions ---------- */

const rel = (sentence, a = "alpha", b = "beta") => {
  const page = pageOf([sentence, `${a} beta alpha. ${b} alpha alpha.`].map((s) => s));
  const record = build([a, b], page, [{ from: a, to: b, type: "related-to" }]);
  return { record, relation: record.relations[0], key: (label) => term(record, label)?.key };
};

test("is-a: 'A is a B' relates A to B", () => {
  const { relation, key } = rel("An alpha is a kind of beta here.");
  assert.equal(relation.type, "is-a");
  assert.equal(relation.from, key("alpha"));
  assert.equal(relation.to, key("beta"));
  assert.match(relation.evidence, /kind of beta/);
});

test("part-of: 'A is part of B' goes from A to B, and 'B includes A' goes from A to B too", () => {
  const forward = rel("The alpha is part of the beta.");
  assert.equal(forward.relation.type, "part-of");
  assert.equal(forward.relation.from, forward.key("alpha"));
  const reversed = rel("The beta includes the alpha.");
  assert.equal(reversed.relation.type, "part-of");
  assert.equal(reversed.relation.from, reversed.key("alpha"));
  assert.equal(reversed.relation.to, reversed.key("beta"));
  assert.equal(rel("The alpha contains the beta.").relation.from, rel("The alpha contains the beta.").key("beta"));
});

test("causes: 'A causes B' goes from A to B, and 'A is caused by B' goes from B to A", () => {
  const forward = rel("The alpha leads to the beta.");
  assert.equal(forward.relation.type, "causes");
  assert.equal(forward.relation.from, forward.key("alpha"));
  const reversed = rel("The alpha happens because of the beta.");
  assert.equal(reversed.relation.type, "causes");
  assert.equal(reversed.relation.from, reversed.key("beta"));
  assert.equal(reversed.relation.to, reversed.key("alpha"));
});

test("requires: 'A requires B', 'A depends on B', and 'A relies on B' go from A to B, and 'A is required by B' from B to A", () => {
  for (const sentence of ["The alpha requires the beta.", "The alpha depends on the beta.", "The alpha relies on the beta."]) {
    const { relation, key } = rel(sentence);
    assert.equal(relation.type, "requires", sentence);
    assert.equal(relation.from, key("alpha"), sentence);
  }
  const reversed = rel("The alpha is required by the beta.");
  assert.equal(reversed.relation.type, "requires");
  assert.equal(reversed.relation.from, reversed.key("beta"));
  assert.equal(rel("The alpha does not depend on the beta.").relation.type, "related-to", "a negation still turns the cue off");
});

test("contrasts-with: 'A versus B', 'A differs from B', 'A, unlike B' are contrasts", () => {
  for (const sentence of ["The alpha versus the beta.", "The alpha differs from the beta.", "The alpha, unlike the beta, is short.", "The alpha in contrast to the beta."]) {
    assert.equal(rel(sentence).relation.type, "contrasts-with", sentence);
  }
});

test("uses: 'A uses B' goes from A to B, and 'A is used by B' goes from B to A", () => {
  const forward = rel("The alpha is based on the beta.");
  assert.equal(forward.relation.type, "uses");
  assert.equal(forward.relation.from, forward.key("alpha"));
  const reversed = rel("The alpha is used by the beta.");
  assert.equal(reversed.relation.type, "uses");
  assert.equal(reversed.relation.from, reversed.key("beta"));
});

test("related-to: two topics in one sentence with no cue word", () => {
  const { relation, key } = rel("The alpha and the beta appear together.");
  assert.equal(relation.type, "related-to");
  assert.equal(relation.from, key("alpha"));
  assert.equal(relation.to, key("beta"));
});

test("a cue word right after a negation is not used", () => {
  assert.equal(rel("The alpha is no part of the beta.").relation.type, "related-to");
  assert.equal(rel("The alpha does not use the beta.").relation.type, "related-to");
  assert.equal(rel("The alpha never causes the beta.").relation.type, "related-to");
  assert.equal(rel("The alpha uses the beta.").relation.type, "uses");
});

test("a title or heading line names things but does not support a relation", () => {
  const names = ["alpha", "beta", "gamma", "delta", "epsilon"];
  const far = ["Alpha one.", "Gamma gamma.", "Delta delta.", "Epsilon epsilon.", "Beta one."];
  const onlyHeading = pageOf(["Alpha and Beta", ...far], { headings: ["Alpha and Beta"], title: "Alpha and Beta" });
  const record = build(names, onlyHeading, [{ from: "alpha", to: "beta", type: "uses" }]);
  const link = record.relations[0];
  assert.equal(link.origin, "general", "only the heading mentions both, and a heading supports nothing");
  assert.equal(link.evidence, "");
  const withSentence = pageOf(["Alpha and Beta", "Alpha and beta meet here.", ...far.slice(1)], { headings: ["Alpha and Beta"] });
  const relation = build(names, withSentence, [{ from: "alpha", to: "beta", type: "uses" }]).relations[0];
  assert.equal(relation.origin, "page");
  assert.equal(relation.weight, 1);
  assert.equal(relation.evidence, "Alpha and beta meet here.", "the evidence is the sentence of the page, not the heading");
});

test("a cue word outside the stretch between the two topics is not used", () => {
  const { relation } = rel("Because it rained, the alpha and the beta appear together.");
  assert.equal(relation.type, "related-to");
});

test("every cue word in the table is in a known type, and the table is frozen", () => {
  assert.ok(Object.isFrozen(CUE_TABLE));
  for (const group of CUE_TABLE) {
    assert.ok(RELATION_TYPES.includes(group.type));
    assert.ok(group.words.length > 0);
  }
  assert.deepEqual([...new Set(CUE_TABLE.map((g) => g.type))].sort(), ["causes", "contrasts-with", "is-a", "part-of", "requires", "uses"]);
});

test("more sentences make a heavier relation, and the typed reading wins over related-to", () => {
  const page = pageOf(["Alpha and beta meet. The alpha uses the beta. Alpha with beta again. The beta and alpha part."]);
  const [relation] = build(["alpha", "beta"], page, [{ from: "alpha", to: "beta", type: "related-to" }]).relations;
  assert.equal(relation.weight, 4);
  assert.equal(relation.type, "uses");
});

test("a topic and the longer topic that contains it are never related to each other", () => {
  const page = pageOf(["The session timeout closes the session. A session timeout is short. Each session timeout is set. A session lasts long. Another session."]);
  const record = build(["session timeout", "session"], page, [{ from: "session timeout", to: "session", type: "part-of" }]);
  assert.equal(record.relations.length, 0);
});

test("on a page in another language every relation is related-to", () => {
  const page = pageOf(["阿尔法和贝塔一起出现。阿尔法和贝塔又出现。阿尔法。贝塔。"]);
  const record = build(["阿尔法", "贝塔"], page, [{ from: "阿尔法", to: "贝塔", type: "related-to" }]);
  assert.equal(record.relations[0].type, "related-to");
});

/* ---------- the record ---------- */

test("the record holds no page text beyond a clipped sentence per topic and per relation", () => {
  const record = build(["session", "cookie", "proxy", "load balancer", "idle connection"], sessionPage(), [{ from: "session", to: "cookie", type: "uses" }, { from: "proxy", to: "cookie", type: "related-to" }]);
  assert.equal(record.relations.length, 2);
  const json = JSON.stringify(record);
  assert.ok(json.length < 20000, `record is ${json.length} characters`);
  assert.ok(!json.includes(sessionPage().text));
  assert.deepEqual(Object.keys(record).sort(), ["annotations", "dropped", "id", "relations", "source", "terms", "version"]);
  assert.equal(record.version, 1);
  assert.ok(record.relations.every((r) => Object.keys(r).sort().join() === "evidence,from,origin,to,type,weight"));
});
test("the source records the address without its hash", () => {
  assert.equal(build(["session"], sessionPage()).source.url, "https://example.com/docs/sessions");
});

/* ---------- relations come from the model's proposals, and nothing else ---------- */

const FIVE = ["alpha", "beta", "gamma", "delta", "epsilon"];
const NEAR = pageOf(["Alpha and beta sit in one sentence. Gamma gamma. Delta delta. Epsilon epsilon. Alpha again, beta again."]);
const keyOfLabel = (record, label) => term(record, label).key;

test("nearness never creates a relation: with no proposals there are none, however close the topics are", () => {
  assert.deepEqual(build(FIVE, NEAR).relations, []);
  assert.deepEqual(build(FIVE, NEAR, []).relations, []);
});

test("a proposal that one page sentence supports is a page relation, with that sentence as evidence", () => {
  const record = build(FIVE, NEAR, [{ from: "alpha", to: "beta", type: "related-to" }]);
  const [r] = record.relations;
  assert.equal(r.origin, "page");
  assert.equal(r.evidence, "Alpha and beta sit in one sentence.");
  assert.equal(r.weight, 2, "two sentences mention both");
  assert.ok(validateRecord(record));
});

test("a proposal no sentence supports is a general relation: no evidence and weight 0", () => {
  const record = build(FIVE, NEAR, [{ from: "gamma", to: "delta", type: "causes" }]);
  const [r] = record.relations;
  assert.deepEqual([r.origin, r.evidence, r.weight, r.type], ["general", "", 0, "causes"]);
  assert.equal(r.from, keyOfLabel(record, "gamma"));
  assert.equal(r.to, keyOfLabel(record, "delta"));
  assert.ok(validateRecord(record));
});

test("the cue words of a supporting sentence give the type and the direction, over the model's", () => {
  const page = pageOf(["The beta is part of the alpha. Gamma gamma. Delta delta. Epsilon epsilon. Alpha. Beta."]);
  const [r] = build(FIVE, page, [{ from: "alpha", to: "beta", type: "causes" }]).relations;
  assert.equal(r.type, "part-of");
  const record = build(FIVE, page, [{ from: "alpha", to: "beta", type: "causes" }]);
  assert.equal(record.relations[0].from, keyOfLabel(record, "beta"));
  assert.equal(record.relations[0].to, keyOfLabel(record, "alpha"));
});

test("a proposal with an unknown topic, the same topic twice, or a repeated pair is dropped, and an unknown type becomes related-to", () => {
  const record = build(FIVE, NEAR, [
    { from: "alpha", to: "unicorn", type: "uses" },
    { from: "gamma", to: "gamma", type: "uses" },
    { from: "gamma", to: "delta", type: "invented-type" },
    { from: "delta", to: "gamma", type: "causes" },
    { from: "", to: "delta", type: "uses" },
    null,
  ]);
  assert.equal(record.relations.length, 1);
  assert.equal(record.relations[0].type, "related-to");
});

test("proposals match topics by name, ignoring case and plural forms", () => {
  const record = build(FIVE, NEAR, [{ from: "ALPHA", to: "Betas", type: "uses" }]);
  assert.equal(record.relations.length, 1);
});

test("page relations come first, then general ones, and at most 45 are kept", () => {
  const names = "alpha beta gamma delta epsilon zeta eta theta iota kappa".split(" ");
  const page = pageOf([`${names.map((n) => `${n} ${n}`).join(". ")}. Iota and kappa meet.`]);
  const proposals = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) proposals.push({ from: names[i], to: names[j], type: "related-to" });
  const record = build(names, page, proposals);
  assert.equal(record.relations.length, ONTOLOGY_LIMITS.maxRelations);
  assert.equal(record.relations[0].origin, "page");
  assert.ok(record.relations.slice(1).every((r) => r.origin === "general"));
  assert.ok(validateRecord(record));
});
