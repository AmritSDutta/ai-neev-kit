import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runStudy, defaultWeb, WEB_OFF_MESSAGE, NO_QUESTIONS_MESSAGE, NO_DECISION_MESSAGE } from "../reader/ontology/study.js";
import { renderStudy, renderStudyBusy, scoringNote } from "../reader/ontology/view.js";
import { studyButtonState, STUDY_LABEL, STUDY_CANCEL_LABEL } from "../reader/ontology/button-state.js";
import { STUDY_LIMITS } from "../shared/ontology/study.js";
import { OntologyError } from "../shared/ontology/common.js";
import { buildRecord } from "../shared/ontology/build.js";
import { FakeDocument, byClass, byTag, findAll } from "./dom-fake.mjs";
import { sessionPage, fakeSend } from "./ontology-fixtures.mjs";

const NAMES = ["session", "session timeout", "idle connection", "load balancer", "cookie", "token refresh", "proxy"];
const PROPOSALS = [{ from: "session", to: "cookie", type: "uses" }, { from: "session timeout", to: "session", type: "part-of" }, { from: "load balancer", to: "proxy", type: "related-to" }];
const record = () => buildRecord({ candidates: NAMES, relations: PROPOSALS, snapshot: sessionPage(), meta: { id: "id-1", analyzedAt: "2026-12-02T00:00:00.000Z", provider: "p", model: "m" } });
const keyOf = (rec, label) => rec.terms.find((t) => t.label === label).key;
const ALL = (rec) => rec.terms.map((t) => t.key);

const QUESTIONS = JSON.stringify({ questions: ["How does a session timeout work?", "What is a cookie used for?", "Why does a proxy close idle connections?"] });

/** A fake web layer that records what it was asked. */
function fakeWeb({ ready = true, tool = "builtin_tavily_search", results = (q) => ({ results: [{ title: `About ${q}`, url: `https://docs.example/${encodeURIComponent(q)}`, snippet: `Reading on ${q}` }] }) } = {}) {
  const calls = { reset: 0, run: [] };
  return {
    calls,
    reset: () => { calls.reset += 1; },
    isReady: () => ready,
    searchTool: () => tool,
    run: async (name, args) => {
      calls.run.push({ name, args });
      const out = results(args.query);
      if (out instanceof Error) throw out;
      return out;
    },
  };
}

const NO_DECISION = { isReady: () => false, decideMany: async () => { throw new Error("must not be called"); } };
/** A decision stand-in. `values` are the score values for the questions, in order; null is a refusal. */
function fakeDecision(values, { fail = null, never = false } = {}) {
  const calls = [];
  return {
    calls,
    isReady: () => true,
    async decideMany(args) {
      calls.push(args);
      if (never) return new Promise(() => {});
      if (fail) throw fail;
      return { results: args.questions.map((_, i) => (values[i] === null ? { ok: false, error: "refused" } : { ok: true, value: values[i] })) };
    },
  };
}

const run = (overrides = {}) => {
  const rec = overrides.record ?? record();
  return runStudy({ record: rec, keys: [keyOf(rec, "session"), keyOf(rec, "cookie")], settings: {}, send: fakeSend(QUESTIONS), web: fakeWeb(), decision: NO_DECISION, ...overrides });
};

/* ---------- runStudy ---------- */

test("Study gives questions linked to the selected topics, and links from the search, in one result", async () => {
  const rec = record();
  const web = fakeWeb();
  const send = fakeSend(QUESTIONS);
  const out = await runStudy({ record: rec, keys: [keyOf(rec, "session"), keyOf(rec, "cookie")], settings: { x: 1 }, send, web, decision: NO_DECISION });
  assert.equal(out.capped, false);
  assert.deepEqual(out.keys.sort(), [keyOf(rec, "cookie"), keyOf(rec, "session")].sort());
  assert.deepEqual(out.questions.items.map((q) => q.question), ["How does a session timeout work?", "What is a cookie used for?", "Why does a proxy close idle connections?"]);
  assert.deepEqual(out.questions.items[1].keys, [keyOf(rec, "cookie")], "the code links the question to the topic it names");
  assert.deepEqual(out.questions.items[2].keys, [], "a question about a topic that was not selected is kept, unlinked");
  assert.equal(out.links.groups.length, 2);
  assert.deepEqual(out.links.groups.map((g) => g.query).sort(), ["cookie", "session"]);
  assert.match(out.links.groups[0].links[0].url, /^https:\/\/docs\.example\//);
  assert.equal(send.calls.length, 1);
  assert.equal(send.calls[0].settings.x, 1);
  assert.deepEqual(send.calls[0].tools, []);
  assert.deepEqual(send.calls[0].history, []);
});

test("the model gets only the selected topics and their sentences, never the page", async () => {
  const rec = record();
  const send = fakeSend(QUESTIONS);
  await runStudy({ record: rec, keys: [keyOf(rec, "session"), keyOf(rec, "cookie")], settings: {}, send, web: fakeWeb(), decision: NO_DECISION });
  const message = send.calls[0].message;
  assert.match(message, /session/);
  assert.match(message, /cookie/i);
  assert.doesNotMatch(message, /load balancer|token refresh/i, "topics that were not selected are not sent");
  assert.ok(!message.includes(sessionPage().text));
  assert.match(send.calls[0].systemInstruction, /JSON only/);
});

test("each search is one query with the topic's name, at most 3, and the budget starts fresh each click", async () => {
  const rec = record();
  const web = fakeWeb();
  await runStudy({ record: rec, keys: ALL(rec), settings: {}, send: fakeSend(QUESTIONS), web });
  assert.equal(web.calls.reset, 1);
  assert.equal(web.calls.run.length, STUDY_LIMITS.maxQueries);
  assert.ok(web.calls.run.every((c) => c.name === "builtin_tavily_search" && Object.keys(c.args).join() === "query"));
  assert.ok(web.calls.run.every((c) => rec.terms.some((t) => t.label === c.args.query)), "only a topic's own name is searched");
  await runStudy({ record: rec, keys: ALL(rec), settings: {}, send: fakeSend(QUESTIONS), web });
  assert.equal(web.calls.reset, 2);
});

test("the model call and the searches run at the same time", async () => {
  const rec = record();
  const order = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const send = async () => { order.push("model started"); await gate; order.push("model done"); return { text: QUESTIONS }; };
  const web = { ...fakeWeb(), run: async (name, args) => { order.push(`search ${args.query}`); return { results: [] }; } };
  const pending = runStudy({ record: rec, keys: [keyOf(rec, "session"), keyOf(rec, "cookie")], settings: {}, send, web });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(order.slice(0, 3).sort(), ["model started", "search cookie", "search session"].sort(), "searches ran before the model finished");
  release();
  await pending;
  assert.equal(order.at(-1), "model done");
});

test("when the model call fails the links still come, and the error is plain text", async () => {
  const out = await run({ send: fakeSend(new Error("Gemini 429: quota used up")) });
  assert.deepEqual(out.questions, { error: "Gemini 429: quota used up" });
  assert.equal(out.links.groups.length, 2);
});

test("when a search fails the questions still come, and the other searches still show", async () => {
  const rec = record();
  const web = fakeWeb({ results: (q) => (q === "cookie" ? new Error("Tavily 401: bad key") : { results: [{ title: "Ok", url: "https://ok.example/", snippet: "s" }] }) });
  const out = await run({ record: rec, web });
  assert.equal(out.questions.items.length, 3);
  const cookie = out.links.groups.find((g) => g.query === "cookie");
  assert.deepEqual([cookie.links, cookie.error], [[], "Tavily 401: bad key"]);
  assert.equal(out.links.groups.find((g) => g.query === "session").links.length, 1);
});

test("with web search off, there are no searches and the questions still come", async () => {
  const web = fakeWeb({ ready: false });
  const out = await run({ web });
  assert.deepEqual(out.links, { off: true });
  assert.equal(web.calls.run.length, 0);
  assert.equal(out.questions.items.length, 3);
  assert.equal(WEB_OFF_MESSAGE, "Web search is off. Turn it on in Settings to see reading links.");
  const noTool = await run({ web: { ...fakeWeb(), searchTool: () => null } });
  assert.deepEqual(noTool.links, { off: true });
});

test("links that are not http or https never reach the result, and the model cannot supply one", async () => {
  const web = fakeWeb({ results: () => ({ results: [
    { title: "Script", url: "javascript:alert(1)" }, { title: "Data", url: "data:text/html,x" }, { title: "File", url: "file:///etc/passwd" },
    { title: "Creds", url: "https://u:p@evil.example/" }, { title: "Good", url: "https://good.example/a" },
  ] }) });
  const reply = JSON.stringify({ questions: ["Where can I read more at https://model-made-up.example/page?", "See www.model-made-up.example for cookies?", "What is a cookie used for?"], links: [{ url: "https://model-made-up.example/" }] });
  const out = await run({ web, send: fakeSend(reply) });
  for (const g of out.links.groups) assert.deepEqual(g.links.map((l) => l.url), ["https://good.example/a"]);
  assert.deepEqual(out.questions.items.map((q) => q.question), ["What is a cookie used for?"]);
  assert.ok(!JSON.stringify(out).includes("model-made-up"));
});

test("a reply with no usable question is an empty list, not an error", async () => {
  const out = await run({ send: fakeSend("I am not able to help with that.") });
  assert.deepEqual(out.questions, { items: [] });
  assert.equal(NO_QUESTIONS_MESSAGE, "The model did not suggest any usable questions. Try again.");
});

test("nothing selected is an OntologyError and nothing is sent; unknown keys do not count", async () => {
  const rec = record();
  const send = fakeSend(QUESTIONS);
  const web = fakeWeb();
  await assert.rejects(runStudy({ record: rec, keys: [], settings: {}, send, web }), (e) => e instanceof OntologyError && /Select at least one/.test(e.message));
  await assert.rejects(runStudy({ record: rec, keys: ["nope"], settings: {}, send, web }), OntologyError);
  assert.equal(send.calls.length + web.calls.run.length + web.calls.reset, 0);
});

test("the abort signal is handed to the model call", async () => {
  const controller = new AbortController();
  const send = fakeSend(QUESTIONS);
  await run({ send, signal: controller.signal });
  assert.equal(send.calls[0].signal, controller.signal);
});

test("the real web layer picks the active provider's search tool and refuses when none is set up", () => {
  assert.equal(defaultWeb.isReady({}), false);
  assert.equal(defaultWeb.searchTool({}), null);
  const tavily = { webSearchEnabled: true, webSearchProvider: "tavily", tavilyApiKey: "" };
  assert.equal(defaultWeb.isReady(tavily), true, "Tavily needs no key");
  assert.equal(defaultWeb.searchTool(tavily), "builtin_tavily_search");
  assert.equal(defaultWeb.searchTool({ webSearchEnabled: true, webSearchProvider: "firecrawl", firecrawlApiKey: "k" }), "builtin_firecrawl_search");
  assert.equal(defaultWeb.searchTool({ webSearchEnabled: true, webSearchProvider: "tinyfish", tinyfishApiKey: "k" }), "builtin_tinyfish_search");
  assert.equal(defaultWeb.isReady({ webSearchEnabled: true, webSearchProvider: "firecrawl", firecrawlApiKey: "" }), false);
});

/* ---------- the button ---------- */

test("the Study button is off, with a reason, until a topic is selected, a model is set up, and a graph is open", () => {
  const ready = { hasRecord: true, selected: 2, running: false, providerReady: true };
  assert.deepEqual(studyButtonState(ready), { disabled: false, running: false, label: STUDY_LABEL, hint: "2 topics selected." });
  assert.equal(studyButtonState({ ...ready, selected: 1 }).hint, "1 topic selected.");
  assert.deepEqual(studyButtonState({ ...ready, selected: 0 }), { disabled: true, running: false, label: STUDY_LABEL, hint: "Select terms, or use Select all." });
  assert.equal(studyButtonState({ ...ready, providerReady: false }).hint, "Set up a language model in Settings first.");
  assert.equal(studyButtonState({ ...ready, hasRecord: false }).hint, "Open a graph first.");
  assert.equal(studyButtonState({ ...ready, hasRecord: false }).disabled, true);
});

test("while Study works the button becomes Cancel and stays usable", () => {
  for (const change of [{}, { selected: 0 }, { providerReady: false }]) {
    assert.deepEqual(studyButtonState({ hasRecord: true, selected: 2, running: true, providerReady: true, ...change }), { disabled: false, running: true, label: STUDY_CANCEL_LABEL, hint: "Working…" });
  }
});

/* ---------- what is shown ---------- */

const labelsOf = (rec) => new Map(rec.terms.map((t) => [t.key, t.label]));

test("questions are shown with their topics and a Copy button, and links are plain anchors that open in a new tab", async () => {
  const rec = record();
  const result = await run({ record: rec });
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  const selected = [];
  const copied = [];
  renderStudy(doc, c, result, labelsOf(rec), { onSelect: (k) => selected.push(k), onCopy: (t) => copied.push(t) });
  const questions = byClass(c, "study-question");
  assert.equal(questions.length, 3);
  assert.equal(byClass(c, "study-question-text")[1].textContent, "What is a cookie used for?");
  const chips = byTag(questions[1], "button").filter((b) => b.className.includes("chip"));
  assert.deepEqual(chips.map((b) => b.textContent), ["cookie"]);
  chips[0].click();
  assert.deepEqual(selected, [keyOf(rec, "cookie")]);
  byClass(c, "study-copy")[0].click();
  assert.deepEqual(copied, ["How does a session timeout work?"]);
  const anchors = byTag(c, "a");
  assert.equal(anchors.length, 2);
  for (const a of anchors) {
    assert.match(a.getAttribute("href"), /^https:\/\//);
    assert.equal(a.getAttribute("target"), "_blank");
    assert.equal(a.getAttribute("rel"), "noopener noreferrer");
  }
  assert.match(c.textContent, /About session/);
  assert.match(c.textContent, /docs\.example/);
});

test("each part says plainly what went wrong, and the other part still shows", async () => {
  const rec = record();
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  renderStudy(doc, c, { keys: [], capped: false, questions: { error: "Gemini 429: quota used up" }, links: { off: true } }, labelsOf(rec));
  assert.match(c.textContent, /Could not get questions: Gemini 429: quota used up/);
  assert.match(c.textContent, /Web search is off\. Turn it on in Settings to see reading links\./);
  renderStudy(doc, c, { keys: [], capped: false, questions: { items: [] }, links: { error: "Tavily down" } }, labelsOf(rec));
  assert.match(c.textContent, /The model did not suggest any usable questions/);
  assert.match(c.textContent, /Could not search: Tavily down/);
  renderStudy(doc, c, { keys: [], capped: true, questions: { items: [] }, links: { groups: [{ query: "a", links: [], error: "boom" }, { query: "b", links: [] }] } }, labelsOf(rec));
  assert.match(c.textContent, /Deliberation used the 10 most frequent of the selected topics\./);
  assert.match(c.textContent, /The search failed: boom/);
  assert.match(c.textContent, /No links were found\./);
  renderStudyBusy(doc, c);
  assert.match(c.textContent, /Asking the model for questions/);
});

test("hostile text from a model or a search is shown as text, never as markup", () => {
  const rec = record();
  const evil = "<img src=x onerror=alert(1)><script>alert(2)</script>";
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  renderStudy(doc, c, {
    keys: [], capped: false,
    questions: { items: [{ question: evil, keys: [] }] },
    links: { groups: [{ query: evil, links: [{ title: evil, url: "https://a.example/", host: "a.example", snippet: evil }] }] },
  }, labelsOf(rec));
  assert.deepEqual(findAll(c, (n) => ["IMG", "SCRIPT"].includes(n.tagName)), []);
  assert.ok(c.textContent.includes(evil));
});

/* ---------- the page ---------- */

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const page = read("reader/ontology.html");
const script = read("reader/ontology.js");
const css = read("reader/ontology.css");

test("the page has the Study section, its button, its hint, a notice about what is sent, and a results area", () => {
  assert.match(page, /<section id="study-section" class="topics-study study" aria-label="Deliberation" hidden>\s*<h2>Deliberation<\/h2>/);
  assert.match(page, /<button id="study" type="button" class="primary">Suggest questions and reading<\/button>/);
  assert.match(page, /id="study-hint"/);
  assert.match(page, /id="study-results" class="study-results" aria-live="polite"/);
  assert.match(page, /each topic's name also goes to your search provider \(at most 3 searches\)/);
  assert.match(page, /Nothing here is saved\./);
});

test("Study runs only from its button, can be cancelled, and is cleared when another graph is opened", () => {
  assert.equal([...script.matchAll(/(?<!function )\bstudy\(\)/g)].length, 1, "one call, from the click handler");
  assert.match(script, /\$\("study"\)\.addEventListener\("click", \(\) => study\(\)\)/);
  assert.match(script, /if \(state\.study\) \{[^}]*resetStudy\(\);\s*drawStudyControls\(\);\s*return;/, "Cancel takes effect at once");
  assert.match(script, /function show\(record, \{ saved \}\) \{\s*resetStudy\(\);/);
  assert.match(script, /function showNothing\(\) \{\s*resetStudy\(\);/);
  assert.match(script, /if \(controller\.signal\.aborted \|\| state\.study !== mine\) return;/);
});

test("Study keeps nothing: it writes to no storage, and nothing in it fetches, opens, or scrapes a link", () => {
  for (const f of ["reader/ontology/study.js", "reader/ontology/view.js"]) {
    const code = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert.doesNotMatch(code, /storage|indexedDB|localStorage|\bfetch\(|window\.open|chrome\.tabs|scrape|builtin_firecrawl_scrape|builtin_tinyfish_fetch|innerHTML/, f);
  }
  const study = script.slice(script.indexOf("async function study()"), script.indexOf("async function copy("));
  assert.doesNotMatch(study, /graphs\.|drafts\.|storage|put\(/);
});

test("the stylesheet styles every class Study creates, with theme variables only", () => {
  for (const c of ["study-question", "study-question-text", "study-question-meta", "study-copy", "study-link-title", "study-link-host", "study-link-snippet", "study-error", "study-notice", "study-heading", "chip-small", "study-copy-all", "study-columns", "study-column-head", "topics-study", "study-score", "study-scoring-error"]) {
    assert.match(css, new RegExp(`\\.${c}\\b`), `.${c} has no rule`);
  }
  const study = css.slice(css.indexOf("/* ---- study"), css.indexOf("/* ---- saved graphs ---- */"));
  assert.doesNotMatch(study, /#[0-9a-fA-F]{3,8}\b|\brgb|\bhsl/);
  assert.match(study, /var\(--danger\)/);
});

test("Study is part of the reader only, and the agent is untouched", () => {
  for (const f of ["agent/sidebar.js", "agent/options.js", "agent/tools.js"]) assert.doesNotMatch(read(f), /runStudy|ontology/i, f);
});

/* ---------- the layout: a full-width section, two columns, and Copy all ---------- */

import { questionsText, linksText, renderDetails, notesFor, renderHeader } from "../reader/ontology/view.js";

test("the Study section is a direct child of the page, after the graph and its side column and before the saved graphs, and not in the side column", () => {
  const study = page.indexOf('id="study-section"');
  const workspaceEnd = page.indexOf('<section class="topics-saved"');
  const side = page.indexOf('<aside class="topics-side">');
  const sideEnd = page.indexOf("</aside>");
  assert.ok(study > sideEnd && study < workspaceEnd, "after the aside, before the saved graphs");
  assert.ok(!page.slice(side, sideEnd).includes("study"), "nothing of Study is left in the side column");
  assert.ok(page.indexOf('id="workspace"') < study, "after the workspace");
  assert.match(page.slice(sideEnd, study), /<\/div>/, "the workspace closes before the Study section");
});

test("the Study section is hidden and shown together with the graph", () => {
  assert.match(script, /\$\("workspace"\)\.hidden = false;\s*\$\("study-section"\)\.hidden = false;/);
  assert.match(script, /\$\("workspace"\)\.hidden = true;\s*\$\("study-section"\)\.hidden = true;/);
});

test("on a wide window the results are two columns, and on a narrow one they are one", () => {
  assert.match(css, /\.study-columns \{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/);
  assert.match(css, /@media \(max-width: 900px\) \{\s*\.study-columns \{\s*grid-template-columns: 1fr;/);
  assert.match(css, /\.topics-study \{[^}]*border: 1px solid var\(--border\)/);
});

test("renderStudy puts the questions and the links in two columns, each with its own Copy all", async () => {
  const rec = record();
  const result = await run({ record: rec });
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  const copied = [];
  renderStudy(doc, c, result, labelsOf(rec), { onCopy: (text, what) => copied.push([text, what]) });
  const columns = byClass(c, "study-columns");
  assert.equal(columns.length, 1);
  assert.equal(columns[0].children.length, 2);
  assert.ok(columns[0].children[0].className.includes("study-column-questions") && columns[0].children[1].className.includes("study-column-links"));
  const buttons = byClass(c, "study-copy-all");
  assert.equal(buttons.length, 2);
  assert.deepEqual(buttons.map((b) => b.getAttribute("aria-label")), ["Copy all the questions", "Copy all the links"]);
  assert.ok(buttons[0].parentNode.parentNode.className.includes("study-column-questions"));
  assert.ok(buttons[1].parentNode.parentNode.className.includes("study-column-links"));
  buttons[0].click();
  buttons[1].click();
  assert.equal(copied[0][1], "all the questions");
  assert.equal(copied[1][1], "all the links");
  assert.equal(copied[0][0], questionsText(result.questions.items));
  assert.equal(copied[1][0], linksText(result.links.groups));
  byClass(c, "study-copy")[0].click();
  assert.deepEqual(copied[2], ["How does a session timeout work?", "the question"], "a single question still has its own Copy");
});

test("Copy all questions is a numbered list, one question per line", () => {
  assert.equal(questionsText([{ question: "First one?", keys: [] }, { question: "Second one?", keys: ["a"] }]), "1. First one?\n2. Second one?");
  assert.equal(questionsText([]), "");
});

test("Copy all links is, for each topic with links, its name and one line per link, with a blank line between topics", () => {
  const groups = [
    { query: "proxy", links: [{ title: "Guide", url: "https://a.example/p", host: "a.example", snippet: "s" }, { title: "More", url: "https://b.example/", host: "b.example", snippet: "" }] },
    { query: "cookie", links: [], error: "boom" },
    { query: "keepalive", links: [{ title: "Keepalive", url: "https://c.example/k", host: "c.example", snippet: "" }] },
  ];
  assert.equal(linksText(groups), "proxy\n- Guide: https://a.example/p\n- More: https://b.example/\n\nkeepalive\n- Keepalive: https://c.example/k");
  assert.equal(linksText([{ query: "x", links: [] }]), "");
  assert.equal(linksText([]), "");
});

test("a Copy all button only appears when there is something to copy", () => {
  const rec = record();
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  renderStudy(doc, c, { keys: [], capped: false, questions: { error: "x" }, links: { off: true } }, labelsOf(rec));
  assert.equal(byClass(c, "study-copy-all").length, 0);
  renderStudy(doc, c, { keys: [], capped: false, questions: { items: [] }, links: { groups: [{ query: "a", links: [] }] } }, labelsOf(rec));
  assert.equal(byClass(c, "study-copy-all").length, 0);
  renderStudy(doc, c, { keys: [], capped: false, questions: { items: [{ question: "Why is it so?", keys: [] }] }, links: { off: true } }, labelsOf(rec));
  assert.equal(byClass(c, "study-copy-all").length, 1, "the questions have one, the links (off) do not");
});

test("Copy all says Copied. on success and the plain refusal message otherwise, and copies exactly the list", () => {
  const copy = script.slice(script.indexOf("async function copy("), script.indexOf("function drawSide()"));
  assert.match(copy, /await navigator\.clipboard\.writeText\(text\);\s*say\("Copied\.", "ok"\);/);
  assert.match(copy, /say\("Could not copy\. Select the text and copy it by hand\.", "error"\)/);
  assert.match(script, /onCopy: \(text\) => copy\(text\)/);
});

test("the details show each relation with its origin: the page sentence, or general knowledge with no sentence", () => {
  const rec = record();
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  const general = rec.relations.find((r) => r.origin === "general");
  const page = rec.relations.find((r) => r.origin === "page");
  assert.ok(general && page);
  renderDetails(doc, c, rec, page.from);
  assert.ok(byClass(c, "relation-evidence").length >= 1);
  assert.ok(c.textContent.includes(page.evidence));
  renderDetails(doc, c, rec, general.from);
  assert.match(c.textContent, /General knowledge, not stated on this page\./);
  assert.ok(byClass(c, "relation-general").length >= 1);
  assert.doesNotMatch(c.textContent, /Links control|hidden at this level/);
});

test("the header says when no relation was found, and has no note about code or a Links control", () => {
  const rec = record();
  assert.ok(!notesFor(rec).join(" ").includes("No relations were found"));
  const none = { ...rec, relations: [] };
  assert.match(notesFor(none).join(" "), /No relations were found between these topics, so the graph shows only the topics\./);
  assert.ok(!notesFor(none).join(" ").includes("Built without the model"));
});

test("the page has no Links control, and the legend explains the lighter edges", () => {
  assert.doesNotMatch(page, /link-level|Links<\/label>/);
  assert.doesNotMatch(script, /LINK_LEVELS|loadLevel|saveLevel|maxLevel|ontologyLinkLevel|links\.js/);
  assert.doesNotMatch(css, /edge-level|edge-hidden|links-label|link-level/);
  assert.match(css, /\.edge-origin-general \{ opacity: [0-9.]+; \}/);
  assert.match(page, /lighter: general knowledge, not on this page/);
});

/* ---------- rating the questions with the decision model: one request ---------- */

const QUESTIONS_ARR = ["How does a session timeout work?", "What is a cookie used for?", "Why does a proxy close idle connections?"];

test("without a decision model the questions come as before, with no rating and no request", async () => {
  const out = await run();
  assert.deepEqual(out.scores, { off: true });
  assert.equal(out.scoring, null);
  assert.deepEqual(out.questions.items.map((q) => q.question), QUESTIONS_ARR);
});

test("with a decision model ALL the questions are rated in ONE request, on graph data only", async () => {
  const decision = fakeDecision([2, 4, 3]);
  const out = await run({ decision });
  assert.deepEqual(out.scores, { pending: true });
  assert.deepEqual(out.questions.items.map((q) => q.question), QUESTIONS_ARR, "shown in the model's order first");
  const rated = await out.scoring;
  assert.equal(decision.calls.length, 1, "never one request per question");
  const [call] = decision.calls;
  assert.equal(call.questions.length, 3);
  assert.ok(call.questions.every((q, i) => q.type === "score" && q.tiers.length === 4 && q.instructions.endsWith(QUESTIONS_ARR[i])));
  assert.match(call.state, /^Topics:/);
  assert.ok(!call.state.includes(sessionPage().text), "the page text is not sent");
  assert.ok(!QUESTIONS_ARR.some((q) => call.state.includes(q)), "the question texts are in the questions, not in the state");
  assert.deepEqual(rated.items.map((q) => q.question), [QUESTIONS_ARR[1], QUESTIONS_ARR[2], QUESTIONS_ARR[0]], "best first");
  assert.deepEqual(rated.items.map((q) => q.score.name), ["excellent", "good", "fair"]);
  assert.equal(rated.unscored, 0);
});

test("equal scores keep the model's order, and a refused question goes last without a score", async () => {
  const out = await run({ decision: fakeDecision([3, null, 3]) });
  const rated = await out.scoring;
  assert.deepEqual(rated.items.map((q) => q.question), [QUESTIONS_ARR[0], QUESTIONS_ARR[2], QUESTIONS_ARR[1]]);
  assert.equal(rated.items[2].score, null);
  assert.equal(rated.unscored, 1);
});

test("a failing rating is an error line, never a rejection, and never loses a question", async () => {
  const out = await run({ decision: fakeDecision([], { fail: new Error("OpenAI 401 Unauthorized: bad key") }) });
  assert.deepEqual(out.questions.items.map((q) => q.question), QUESTIONS_ARR);
  assert.deepEqual(await out.scoring, { error: "OpenAI 401 Unauthorized: bad key" });
});

test("the result does not wait for the rating: a rating that never answers still lets Study finish", async () => {
  const out = await run({ decision: fakeDecision([], { never: true }) });
  assert.deepEqual(out.scores, { pending: true });
  assert.equal(out.questions.items.length, 3);
});

test("no rating is requested when there are no questions", async () => {
  const decision = fakeDecision([]);
  const out = await run({ decision, send: fakeSend('{"questions": []}') });
  assert.equal(decision.calls.length, 0);
  assert.equal(out.scoring, null);
});

test("the line under the questions says how the rating went", () => {
  const some = [{ question: "A?", keys: [] }];
  assert.equal(scoringNote({ off: true }, some), NO_DECISION_MESSAGE);
  assert.equal(NO_DECISION_MESSAGE, "Set a decision model in Settings to rank these questions.");
  assert.equal(scoringNote({ off: true }, []), null, "nothing to rank, nothing to say");
  assert.equal(scoringNote({ pending: true }, some), "Rating the questions…");
  assert.equal(scoringNote({ error: "boom" }, some), "Scoring failed: boom. The questions are shown unscored.");
  assert.equal(scoringNote({ unscored: 1 }, some), "1 question could not be scored.");
  assert.equal(scoringNote({ unscored: 2 }, some), "2 questions could not be scored.");
  assert.equal(scoringNote({ unscored: 0 }, some), null);
  assert.equal(scoringNote({ none: true }, some), null);
});

test("each rated question shows its tier name and number, as text; unrated ones show none", () => {
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  const items = [
    { question: "Best?", keys: [], score: { value: 3.6, tier: 4, name: "excellent", outOf: 4 } },
    { question: "<img src=x onerror=alert(1)>?", keys: [], score: { value: 2.1, tier: 2, name: "fair", outOf: 4 } },
    { question: "Unrated?", keys: [], score: null },
  ];
  renderStudy(doc, c, { keys: [], capped: false, questions: { items }, links: { off: true }, scores: { unscored: 1 } }, labelsOf(record()));
  assert.deepEqual(byClass(c, "study-score").map((n) => n.textContent), ["excellent (4/4)", "fair (2/4)"]);
  assert.match(c.textContent, /1 question could not be scored\./);
  assert.deepEqual(findAll(c, (n) => n.tagName === "IMG"), []);
  renderStudy(doc, c, { keys: [], capped: false, questions: { items: [{ question: "Q?", keys: [] }] }, links: { off: true }, scores: { off: true } }, labelsOf(record()));
  assert.match(c.textContent, /Set a decision model in Settings to rank these questions\./);
  assert.equal(byClass(c, "study-score").length, 0);
});

test("the page redraws the questions when the rating arrives, unless that result was replaced or cancelled", () => {
  assert.match(script, /result\.scoring\?\.then\(\(rated\) => \{\s*if \(state\.shown !== result \|\| controller\.signal\.aborted\) return;/);
  assert.match(script, /state\.shown = null; \/\/ a rating that arrives later belongs to a result that is gone/);
  assert.match(page, /If a decision model is set, the selected topics, their definitions, the relations among them, and the suggested questions go to your decision provider in one request/);
  assert.match(page, /The page text is never sent\./);
});

/* ---------- Further reading: one collapsible group per topic, one open at a time ---------- */

const doc1 = (n) => ({ title: `Doc ${n}`, url: `https://docs.example/${n}`, host: "docs.example", snippet: `Snippet ${n}` });
const groupResult = (...groups) => ({ keys: [], capped: false, questions: { items: [] }, links: { groups } });
const three = () => groupResult({ query: "session", links: [doc1(1), doc1(2)] }, { query: "cookie", links: [doc1(3)] }, { query: "proxy", links: [doc1(4)] });
const boxes = (c) => byTag(c, "details");
const opened = (c) => boxes(c).filter((b) => b.open).map((b) => b.getAttribute("data-query"));
/** What the browser does when the reader clicks a summary: it flips `open`, then fires `toggle`. */
const clickGroup = (box) => { box.open = !box.open; box.fire("toggle"); };

test("each topic's links are a collapsible group under its About line, the first open and the others closed", () => {
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  renderStudy(doc, c, three(), labelsOf(record()));
  assert.deepEqual(boxes(c).map((b) => b.className), ["study-group", "study-group", "study-group"]);
  assert.deepEqual(boxes(c).map((b) => byTag(b, "summary")[0].textContent), ["About session", "About cookie", "About proxy"]);
  assert.ok(boxes(c).every((b) => byTag(b, "summary")[0].className === "study-query"));
  assert.deepEqual(opened(c), ["session"], "the first group is open at the start");
  assert.deepEqual(boxes(c).map((b) => byTag(b, "a").length), [2, 1, 1], "each group holds its own links");
  for (const a of byTag(c, "a")) {
    assert.match(a.getAttribute("href"), /^https:\/\//);
    assert.equal(a.getAttribute("target"), "_blank");
    assert.equal(a.getAttribute("rel"), "noopener noreferrer");
  }
  assert.equal(byTag(c, "h4").length, 0, "the About line is the summary now, not a heading");
});

test("opening a group closes the one that was open, and closing the open one leaves none open", () => {
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  renderStudy(doc, c, three(), labelsOf(record()));
  const [a, b, d] = boxes(c);
  clickGroup(b);
  assert.deepEqual(opened(c), ["cookie"]);
  clickGroup(d);
  assert.deepEqual(opened(c), ["proxy"]);
  clickGroup(d);
  assert.deepEqual(opened(c), [], "the reader can close them all");
  clickGroup(a);
  assert.deepEqual(opened(c), ["session"]);
  // closing a group fires toggle too, and must not open anything else
  a.open = false;
  a.fire("toggle");
  assert.deepEqual(opened(c), []);
});

test("a redraw (when the question ratings arrive) keeps the group the reader opened, or keeps them all closed", () => {
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  const draw = (result = three()) => renderStudy(doc, c, result, labelsOf(record()));
  renderStudyBusy(doc, c);
  draw();
  assert.deepEqual(opened(c), ["session"], "the first draw, after the busy line, opens the first group");
  clickGroup(boxes(c)[2]);
  draw();
  assert.deepEqual(opened(c), ["proxy"], "the redraw keeps the reader's choice");
  clickGroup(boxes(c)[2]);
  draw();
  assert.deepEqual(opened(c), [], "and keeps them closed when the reader closed them all");
  clickGroup(boxes(c)[1]);
  draw(groupResult({ query: "token refresh", links: [doc1(5)] }, { query: "idle connection", links: [doc1(6)] }));
  assert.deepEqual(opened(c), ["token refresh"], "a result without that topic opens its first group");
});

test("a failed or empty search says so on its About line, and its message is inside the group", () => {
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  renderStudy(doc, c, groupResult({ query: "a", links: [doc1(1)] }, { query: "b", links: [], error: "boom" }, { query: "d", links: [] }), labelsOf(record()));
  assert.deepEqual(boxes(c).map((b) => byTag(b, "summary")[0].textContent), ["About a", "About b · search failed", "About d · no links"]);
  assert.match(boxes(c)[1].textContent, /The search failed: boom/);
  assert.match(boxes(c)[2].textContent, /No links were found\./);
  assert.ok(byClass(boxes(c)[1], "study-error").length === 1);
});

test("Copy all still copies every group's links, whichever group is open", () => {
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  const copied = [];
  renderStudy(doc, c, three(), labelsOf(record()), { onCopy: (text, what) => copied.push([text, what]) });
  clickGroup(boxes(c)[2]);
  byClass(c, "study-copy-all").find((b) => b.getAttribute("aria-label") === "Copy all the links").click();
  assert.equal(copied.length, 1);
  assert.equal(copied[0][1], "all the links");
  for (const part of ["session", "cookie", "proxy", "https://docs.example/1", "https://docs.example/4"]) assert.ok(copied[0][0].includes(part), part);
});

test("the groups use no script of their own beyond the toggle, no chrome API, and theme variables only", () => {
  const view = readFileSync(new URL("../reader/ontology/view.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
  const css = readFileSync(new URL("../reader/ontology.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(view, /<details name|\.setAttribute\("name"|innerHTML|\bchrome\./);
  const block = css.slice(css.indexOf(".study-group {"), css.indexOf(".study-questions,"));
  assert.match(block, /border-top: 1px solid var\(--border\);/);
  assert.doesNotMatch(block, /#[0-9a-fA-F]{3,8}\b|\brgb|\bhsl/);
});
