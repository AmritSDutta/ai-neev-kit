// builtin_define_word: a shared dictionary tool, trimmed for the model, with a web search fallback when it fails.
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  getDictionaryTools, isDictionaryTool, executeDictionaryTool, resetDictionaryToolBudget, cleanWord, trimEntries, fallbackAdvice,
  DICTIONARY_URL, DICTIONARY_BUDGET, DICTIONARY_LIMITS, BAD_WORD_ERROR,
} from "../shared/dictionary/index.js";
import { buildReaderTools, executeReaderTool } from "../reader/tools.js";
import { buildSystemInstruction as readerPrompt } from "../reader/prompt.js";
import { buildSystemInstruction as agentPrompt } from "../agent/tools.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); resetDictionaryToolBudget(); });
afterEach(() => mock.restore());

/** The user's sample response for "hello", as returned by the API. */
const HELLO = [{"word":"hello","phonetics":[{"audio":"https://api.dictionaryapi.dev/media/pronunciations/en/hello-au.mp3","sourceUrl":"https://commons.wikimedia.org/w/index.php?curid=75797336","license":{"name":"BY-SA 4.0","url":"https://creativecommons.org/licenses/by-sa/4.0"}},{"text":"/həˈləʊ/","audio":"https://api.dictionaryapi.dev/media/pronunciations/en/hello-uk.mp3","sourceUrl":"https://commons.wikimedia.org/w/index.php?curid=9021983","license":{"name":"BY 3.0 US","url":"https://creativecommons.org/licenses/by/3.0/us"}},{"text":"/həˈloʊ/","audio":""}],"meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"\"Hello!\" or an equivalent greeting.","synonyms":[],"antonyms":[]}],"synonyms":["greeting"],"antonyms":[]},{"partOfSpeech":"verb","definitions":[{"definition":"To greet with \"hello\".","synonyms":[],"antonyms":[]}],"synonyms":[],"antonyms":[]},{"partOfSpeech":"interjection","definitions":[{"definition":"A greeting (salutation) said when meeting someone or acknowledging someone’s arrival or presence.","synonyms":[],"antonyms":[],"example":"Hello, everyone."},{"definition":"A greeting used when answering the telephone.","synonyms":[],"antonyms":[],"example":"Hello? How may I help you?"},{"definition":"A call for response if it is not clear if anyone is present or listening, or if a telephone conversation may have been disconnected.","synonyms":[],"antonyms":[],"example":"Hello? Is anyone there?"},{"definition":"Used sarcastically to imply that the person addressed or referred to has done something the speaker or writer considers to be foolish.","synonyms":[],"antonyms":[],"example":"You just tried to start your car with your cell phone. Hello?"},{"definition":"An expression of puzzlement or discovery.","synonyms":[],"antonyms":[],"example":"Hello! What’s going on here?"}],"synonyms":[],"antonyms":["bye","goodbye"]}],"license":{"name":"CC BY-SA 3.0","url":"https://creativecommons.org/licenses/by-sa/3.0"},"sourceUrls":["https://en.wiktionary.org/wiki/hello"]}];

const webOn = { webSearchEnabled: true, webSearchProvider: "tavily", tavilyApiKey: "" };
const webOff = { webSearchEnabled: false };

test("the sample response is trimmed to what the model needs: no audio, no sound licenses, no empty lists", () => {
  const out = trimEntries(HELLO);
  assert.deepEqual(out, {
    word: "hello",
    phonetic: "/həˈləʊ/",
    meanings: [
      { part_of_speech: "noun", definitions: [{ definition: "\"Hello!\" or an equivalent greeting." }], synonyms: ["greeting"] },
      { part_of_speech: "verb", definitions: [{ definition: "To greet with \"hello\"." }] },
      {
        part_of_speech: "interjection",
        definitions: [
          { definition: "A greeting (salutation) said when meeting someone or acknowledging someone’s arrival or presence.", example: "Hello, everyone." },
          { definition: "A greeting used when answering the telephone.", example: "Hello? How may I help you?" },
          { definition: "A call for response if it is not clear if anyone is present or listening, or if a telephone conversation may have been disconnected.", example: "Hello? Is anyone there?" },
        ],
        antonyms: ["bye", "goodbye"],
      },
    ],
    source: "https://en.wiktionary.org/wiki/hello",
    license: "CC BY-SA 3.0",
  });
  const text = JSON.stringify(out);
  assert.ok(!/audio|mp3|commons\.wikimedia|BY-SA 4\.0/.test(text), "sound data is dropped");
  assert.ok(text.length < JSON.stringify(HELLO).length / 2, `trimmed to ${text.length} of ${JSON.stringify(HELLO).length} characters`);
});

test("trimming merges entries, caps counts and lengths, and returns null without meanings", () => {
  const long = "x".repeat(900);
  const entry = (pos) => ({ word: "set", meanings: [{ partOfSpeech: pos, definitions: Array.from({ length: 9 }, (_, i) => ({ definition: `${pos} ${i} ${long}`, synonyms: [`s${i}`, `s${i}`] })), synonyms: ["a", "b", "c", "d", "e", "f"] }] });
  const out = trimEntries(["noun", "verb", "adjective", "adverb", "noun", "verb", "noun", "verb"].map(entry));
  assert.equal(out.meanings.length, DICTIONARY_LIMITS.maxMeanings);
  for (const m of out.meanings) {
    assert.equal(m.definitions.length, DICTIONARY_LIMITS.maxDefinitions);
    assert.ok(m.definitions.every((d) => d.definition.length <= DICTIONARY_LIMITS.maxText));
    assert.equal(m.synonyms.length, DICTIONARY_LIMITS.maxRelated);
    assert.equal(new Set(m.synonyms).size, m.synonyms.length, "no repeats");
  }
  assert.ok(JSON.stringify(out).length < 20000);
  assert.equal(trimEntries([]), null);
  assert.equal(trimEntries([{ word: "x", meanings: [] }]), null);
  assert.equal(trimEntries({ title: "No Definitions Found" }), null);
  assert.equal(trimEntries([{ word: "x", meanings: [{ definitions: [{ definition: "" }] }] }]), null);
});

test("the word is checked, trimmed, lowercased, and URL-encoded; bad input sends nothing", async () => {
  assert.equal(cleanWord("  Hello "), "hello");
  assert.equal(cleanWord("ice  cream"), "ice cream");
  assert.equal(cleanWord("rock-'n'-roll"), "rock-'n'-roll");
  assert.equal(cleanWord("café"), "café");
  for (const bad of ["", "   ", "hello?", "../etc", "a/b", "x".repeat(65), 42, null, "1st"]) assert.throws(() => cleanWord(bad), { message: BAD_WORD_ERROR }, String(bad));
  mock.queue.push(reply(HELLO));
  await executeDictionaryTool("builtin_define_word", { word: "Ice Cream" }, webOff);
  assert.equal(mock.calls[0].url, `${DICTIONARY_URL}ice%20cream`);
  assert.equal(mock.calls[0].init.method, "GET");
  assert.equal(mock.calls[0].init.redirect, "error");
  await assert.rejects(executeDictionaryTool("builtin_define_word", { word: "a/b" }, webOff), { message: BAD_WORD_ERROR });
  assert.equal(mock.calls.length, 1);
});

test("not found (404) tells the model to use the active web search tool by name", async () => {
  mock.queue.push(reply({ title: "No Definitions Found", message: "Sorry pal", resolution: "" }, { status: 404, statusText: "Not Found" }));
  await assert.rejects(executeDictionaryTool("builtin_define_word", { word: "blorptastic" }, webOn), {
    message: 'No dictionary entry for "blorptastic". Use builtin_tavily_search to look up its meaning instead.',
  });
  mock.queue.push(reply({ title: "No Definitions Found" }, { status: 404, statusText: "Not Found" }));
  await assert.rejects(executeDictionaryTool("builtin_define_word", { word: "blorp" }, { webSearchEnabled: true, webSearchProvider: "tinyfish", tinyfishApiKey: "k" }), /Use builtin_tinyfish_search to look up its meaning instead\./);
});

test("not found with web search off: say so, and answer from memory only if sure", async () => {
  mock.queue.push(reply({ title: "No Definitions Found" }, { status: 404, statusText: "Not Found" }));
  await assert.rejects(executeDictionaryTool("builtin_define_word", { word: "blorp" }, webOff), {
    message: 'No dictionary entry for "blorp". Web search is off, so tell the user the word was not found and answer from what you know only if you are sure.',
  });
  assert.equal(fallbackAdvice({ webSearchEnabled: true, webSearchProvider: "firecrawl", firecrawlApiKey: "" }), fallbackAdvice(webOff), "a provider without its key is off");
});

test("other failures (server error, bad JSON, empty meanings) explain the reason and point to web search", async () => {
  mock.queue.push(reply("oops", { status: 500, statusText: "Server Error" }));
  await assert.rejects(executeDictionaryTool("builtin_define_word", { word: "hello" }, webOn), /^Error: The dictionary lookup failed: Dictionary had an error on its side \(HTTP 500\)\. oops\. Use builtin_tavily_search/);
  mock.queue.push(reply("not json"));
  await assert.rejects(executeDictionaryTool("builtin_define_word", { word: "hello" }, webOn), /lookup failed: Dictionary returned a response that is not valid JSON\. Use builtin_tavily_search/);
  mock.queue.push(reply([{ word: "hello", meanings: [] }]));
  await assert.rejects(executeDictionaryTool("builtin_define_word", { word: "hello" }, webOn), /No dictionary entry for "hello"\. Use builtin_tavily_search/);
});

test("at most 10 lookups per turn, reset each turn", async () => {
  for (let i = 0; i < DICTIONARY_BUDGET.maxCalls; i++) {
    mock.queue.push(reply(HELLO));
    await executeDictionaryTool("builtin_define_word", { word: "hello" }, webOff);
  }
  await assert.rejects(executeDictionaryTool("builtin_define_word", { word: "hello" }, webOff), /Dictionary lookup limit reached for this turn \(10\)\./);
  assert.equal(mock.calls.length, 10);
  resetDictionaryToolBudget();
  mock.queue.push(reply(HELLO));
  assert.equal((await executeDictionaryTool("builtin_define_word", { word: "hello" }, webOff)).word, "hello");
});

test("one shared, read-only tool, offered by both apps, and the reader routes it", async () => {
  const [tool] = getDictionaryTools();
  assert.equal(tool.name, "builtin_define_word");
  assert.deepEqual(tool.annotations, { readOnlyHint: true, consequentialHint: false });
  assert.deepEqual(tool.inputSchema.required, ["word"]);
  assert.ok(isDictionaryTool("builtin_define_word") && !isDictionaryTool("define"));
  assert.equal(buildReaderTools({})[0].name, "builtin_define_word");
  const seen = [];
  const out = await executeReaderTool({ tool, args: { word: "hi" }, settings: {}, runDictionary: async (n, a) => { seen.push([n, a]); return "ok"; } });
  assert.equal(out, "ok");
  assert.deepEqual(seen, [["builtin_define_word", { word: "hi" }]]);
  await assert.rejects(executeDictionaryTool("other", {}, {}), /Unknown dictionary tool/);
});

test("both apps tell the model to use the dictionary and fall back to web search", () => {
  const line = /To find the meaning of an English word or phrase, call builtin_define_word\. If it reports no entry or fails, use the web search tool it names instead, if there is one\./;
  assert.match(readerPrompt({ snapshot: null }), line);
  assert.match(agentPrompt(), line);
});

import { buildToolsWithReport, nameOf } from "../agent/tools.js";

test("agent: with page read, dictionary, a two-tool web provider, and the decision tool, every built-in still fits", () => {
  for (const provider of ["tavily", "firecrawl", "tinyfish"]) {
    const settings = { webSearchEnabled: true, webSearchProvider: provider, tavilyApiKey: "", firecrawlApiKey: "f", tinyfishApiKey: "t", decisionProvider: "jev", jevApiKey: "j", decisionAsTool: true };
    const names = buildToolsWithReport({ pageTools: [], settings, canReadPage: true }).tools.map(nameOf);
    for (const required of ["builtin_read_page", "builtin_define_word", "builtin_decide"]) assert.ok(names.includes(required), `${provider}: ${required}`);
    assert.ok(names.some((n) => n.endsWith("_search")), `${provider}: search`);
  }
});
