import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runStudy, defaultWeb, WEB_OFF_MESSAGE, NO_QUESTIONS_MESSAGE } from "../reader/ontology/study.js";
import { renderStudy, renderStudyBusy } from "../reader/ontology/view.js";
import { studyButtonState, STUDY_LABEL, STUDY_CANCEL_LABEL } from "../reader/ontology/button-state.js";
import { STUDY_LIMITS } from "../shared/ontology/study.js";
import { OntologyError } from "../shared/ontology/common.js";
import { buildRecord } from "../shared/ontology/build.js";
import { FakeDocument, byClass, byTag, findAll } from "./dom-fake.mjs";
import { sessionPage, fakeSend } from "./ontology-fixtures.mjs";

const NAMES = ["session", "session timeout", "idle connection", "load balancer", "cookie", "token refresh", "proxy"];
const record = () => buildRecord({ candidates: NAMES, snapshot: sessionPage(), meta: { id: "id-1", analyzedAt: "2026-12-02T00:00:00.000Z", provider: "p", model: "m" } });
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

const run = (overrides = {}) => {
  const rec = overrides.record ?? record();
  return runStudy({ record: rec, keys: [keyOf(rec, "session"), keyOf(rec, "cookie")], settings: {}, send: fakeSend(QUESTIONS), web: fakeWeb(), ...overrides });
};

/* ---------- runStudy ---------- */

test("Study gives questions linked to the selected topics, and links from the search, in one result", async () => {
  const rec = record();
  const web = fakeWeb();
  const send = fakeSend(QUESTIONS);
  const out = await runStudy({ record: rec, keys: [keyOf(rec, "session"), keyOf(rec, "cookie")], settings: { x: 1 }, send, web });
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
  await runStudy({ record: rec, keys: [keyOf(rec, "session"), keyOf(rec, "cookie")], settings: {}, send, web: fakeWeb() });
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
  assert.match(c.textContent, /Study used the 10 most frequent of the selected topics\./);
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

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const page = read("reader/ontology.html");
const script = read("reader/ontology.js");
const css = read("reader/ontology.css");

test("the page has the Study section, its button, its hint, a notice about what is sent, and a results area", () => {
  assert.match(page, /<section aria-label="Study" class="study">/);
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
  for (const c of ["study-question", "study-question-text", "study-question-meta", "study-copy", "study-link-title", "study-link-host", "study-link-snippet", "study-error", "study-notice", "study-heading", "chip-small"]) {
    assert.match(css, new RegExp(`\\.${c}\\b`), `.${c} has no rule`);
  }
  const study = css.slice(css.indexOf("/* ---- study ---- */"), css.indexOf("/* ---- saved graphs ---- */"));
  assert.doesNotMatch(study, /#[0-9a-fA-F]{3,8}\b|\brgb|\bhsl/);
  assert.match(study, /var\(--danger\)/);
});

test("Study is part of the reader only, and the agent is untouched", () => {
  for (const f of ["agent/sidebar.js", "agent/options.js", "agent/tools.js"]) assert.doesNotMatch(read(f), /runStudy|ontology/i, f);
});
