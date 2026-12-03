// Spec fix-prompt-improvements: ten one-sentence prompt fixes. The tests check the wording is there;
// whether a model follows it is a manual check with a real model.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baseSystemInstruction } from "../shared/llm/prompt.js";
import { buildSystemInstruction as agentInstruction } from "../agent/tools.js";
import { buildSystemInstruction as readerInstruction, buildSnapshotContext, PAGE_TEXT_LIMIT, CUT_PAGE_NOTE } from "../reader/prompt.js";
import { buildTopicsPrompt } from "../shared/ontology/analyze.js";
import { buildStudyPrompt } from "../shared/ontology/study.js";
import { module as tavily } from "../shared/web/tavily.js";
import { module as firecrawl } from "../shared/web/firecrawl.js";
import { module as tinyfish } from "../shared/web/tinyfish.js";
import { sessionPage } from "./ontology-fixtures.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const snapshot = (text, extra = {}) => ({ title: "T", url: "https://a.example/", headings: [], text, ...extra });
const tools = Object.fromEntries([tavily, firecrawl, tinyfish].flatMap((m) => m.listTools()).map((t) => [t.name, t.description]));

test("2.8 both apps reply in the user's language, and know the reply is shown as Markdown", () => {
  const base = baseSystemInstruction();
  assert.match(base, /Reply in the language the user writes in\./);
  assert.match(base, /shown as formatted Markdown/);
  assert.ok(agentInstruction().includes(base));
  assert.ok(readerInstruction({ snapshot: snapshot("x") }).includes(base));
});

test("2.1 the agent prefers the page's own tools", () => {
  assert.match(agentInstruction(), /When one of the page's tools fits the request, use it instead of reading the page or searching the web\./);
});

test("2.2 and 2.9 the reader resolves 'this' to the selection, and cites only real sections next to the claim", () => {
  const p = readerInstruction({ snapshot: snapshot("Some text.", { selection: "A sentence." }) });
  assert.match(p, /When the user says "this", "it", or "here" and there is a selection, they mean the selection\./);
  assert.match(p, /right after the sentence they support, and cite only sections that exist below/);
});

test("2.3 a page cut at the limit says so, and a shorter page does not", () => {
  assert.equal(PAGE_TEXT_LIMIT, 40000);
  assert.match(read("shared/page/extract.js"), /const MAX_TEXT = 40000;/, "the same limit as the extractor");
  assert.ok(buildSnapshotContext(snapshot("w ".repeat(PAGE_TEXT_LIMIT / 2))).includes(CUT_PAGE_NOTE));
  assert.ok(!buildSnapshotContext(snapshot("A short page.")).includes(CUT_PAGE_NOTE));
  assert.match(CUT_PAGE_NOTE, /If the answer could be in the missing part, say so\./);
});

test("2.4 Topics asks for topics copied exactly as the page writes them", () => {
  assert.match(buildTopicsPrompt(sessionPage()), /copied exactly as the page writes it\./);
});

test("2.5 Study asks that each question names a topic and does not repeat the definitions", () => {
  const record = { terms: [{ key: "a", label: "session", definition: "A session is a period.", count: 2, score: 1, inTitle: false, definitionFrom: "page" }], relations: [] };
  assert.match(buildStudyPrompt(record, ["a"]).message, /name at least one of the topics, and not ask what the definitions below already answer\./);
});

test("2.6 every web search tool asks for one focused query first", () => {
  for (const name of ["builtin_tavily_search", "builtin_firecrawl_search", "builtin_tinyfish_search"]) {
    assert.match(tools[name], /Start with one focused query, and search again only if the results are not enough\./, name);
  }
});

test("2.7 scrape and fetch say that another site or a ? part asks the user first", () => {
  for (const name of ["builtin_firecrawl_scrape", "builtin_tinyfish_fetch"]) {
    assert.match(tools[name], /Fetching an address on another site than the user's page, or one with a \? part, asks the user first\./, name);
  }
});

test("2.10 the suggested prompt is in plain words, without the tool's name", () => {
  assert.match(read("shared/llm/providers.js"), /Describe what to do in plain words, without the tool's name\./);
});
