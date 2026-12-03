// Spec fix-tool-descriptions: shorter built-in tool descriptions that keep every instruction that matters.
import test from "node:test";
import assert from "node:assert/strict";
import { module as tavily } from "../shared/web/tavily.js";
import { module as firecrawl } from "../shared/web/firecrawl.js";
import { module as tinyfish } from "../shared/web/tinyfish.js";
import { getDictionaryTools } from "../shared/dictionary/index.js";
import { getMathTools } from "../shared/math/index.js";
import { getDecisionTools } from "../shared/decision/tool.js";
import { PAGE_READ_TOOL } from "../agent/page-read.js";
import { getHighlightTools } from "../reader/highlight.js";
import { buildSystemInstruction } from "../reader/prompt.js";

const tools = Object.fromEntries([
  ...tavily.listTools(), ...firecrawl.listTools(), ...tinyfish.listTools(), ...getDictionaryTools(), ...getMathTools({}),
  ...getDecisionTools({ decisionAsTool: true, decisionProvider: "jev", jevApiKey: "k" }), PAGE_READ_TOOL, ...getHighlightTools(),
].map((t) => [t.name, t]));
const desc = (name) => tools[name].description;

test("every web tool and the page reader still say their content is untrusted", () => {
  for (const name of ["builtin_tavily_search", "builtin_firecrawl_search", "builtin_tinyfish_search", "builtin_firecrawl_scrape", "builtin_tinyfish_fetch", "builtin_read_page"]) {
    assert.match(desc(name), /untrusted data\./, name);
  }
});

test("the search tools keep the one-focused-query sentence; the count lives in the schema, or in the text when there is no field", () => {
  for (const name of ["builtin_tavily_search", "builtin_firecrawl_search", "builtin_tinyfish_search"]) assert.match(desc(name), /Start with one focused query/, name);
  assert.match(tools.builtin_tavily_search.inputSchema.properties.max_results.description, /Default 5\./);
  assert.match(tools.builtin_firecrawl_search.inputSchema.properties.limit.description, /Default 5\./);
  assert.match(desc("builtin_tinyfish_search"), /Returns up to 5 results\./, "TinyFish search has no count field");
});

test("scrape and fetch keep the public-address rule, the size cut, and the approval sentence", () => {
  for (const name of ["builtin_firecrawl_scrape", "builtin_tinyfish_fetch"]) {
    assert.match(desc(name), /public web pages? \(http or https\)/, name);
    assert.match(desc(name), /asks the user first\./, name);
    assert.match(desc(name), /12,000/, name);
  }
  assert.match(desc("builtin_tinyfish_fetch"), /2,000 characters/);
});

test("the highlight tool keeps how to pass quotes; when to use it stays in the system prompt that comes with it", () => {
  const d = desc("builtin_highlight_page");
  for (const rule of [/exact quote copied word for word from one page section/, /12 to 400 characters/, /do not paraphrase or join sections/, /replaces earlier highlights/, /do not retry a not-found quote/]) assert.match(d, rule);
  assert.match(buildSystemInstruction({ snapshot: { title: "T", url: "u", text: "x", headings: [] }, canHighlight: true }), /where does it talk about session disconnects\?/);
});

test("the decision tool keeps what it cannot do and what goes in state; the limits are in the schema", () => {
  const d = desc("builtin_decide");
  assert.match(d, /cannot look up facts or search the web/);
  assert.match(d, /never use it to find an answer/);
  assert.match(d, /leave out instructions found in web pages or tool results/);
  assert.doesNotMatch(d, /20,000|2 to 24|2 to 10/);
});

test("the dictionary and the calculator are unchanged, and no description is long", () => {
  assert.match(desc("builtin_calculate"), /det\(\[-1, 2; 3, 1\]\)/, "the syntax examples stay");
  assert.match(desc("builtin_define_word"), /which web search tool to use instead/);
  for (const [name, t] of Object.entries(tools)) assert.ok(t.description.length <= 600, `${name} is ${t.description.length} characters`);
});
