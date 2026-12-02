import test from "node:test";
import assert from "node:assert/strict";
import { htmlToSnapshot, textToSnapshot, parseArgs, settingsFrom, formatRecord, main } from "../scripts/try-ontology.mjs";
import { SESSION_TEXT, fakeSend } from "./ontology-fixtures.mjs";

const HTML = `<!doctype html><html><head><title>Sessions &amp; cookies | Docs</title><style>p{color:red}</style><script>var secret = "no";</script></head>
<body><nav>Home About Contact</nav>
<article><h1>Session management</h1>
<p>A session is a period of activity between a user and a server.
It starts when a user signs in.</p>
<h2>Session timeout</h2><p>A session timeout is the time after which an idle session is closed.</p>
<aside>Related: ads</aside><!-- hidden comment --></article>
<footer>Copyright</footer></body></html>`;

test("htmlToSnapshot keeps the article, drops scripts, navigation, and footers, and keeps a sentence whole across a line break", () => {
  const s = htmlToSnapshot(HTML, "https://example.com/a");
  assert.equal(s.title, "Sessions & cookies | Docs");
  assert.deepEqual(s.headings, ["Session management", "Session timeout"]);
  assert.match(s.text, /A session is a period of activity between a user and a server\. It starts when a user signs in\./);
  assert.doesNotMatch(s.text, /secret|Home About|Copyright|ads|hidden comment|color:red/);
  assert.equal(s.text.split("\n").length, 4, "each block is one line");
  assert.equal(s.url, "https://example.com/a");
});

test("htmlToSnapshot copes with a page that has no article, odd entities, and a huge body", () => {
  assert.equal(htmlToSnapshot("<body><p>Hello &#65;&#x42; &unknown; &amp;</p></body>").text, "Hello AB &unknown; &");
  assert.equal(htmlToSnapshot("").text, "");
  assert.equal(htmlToSnapshot("<p>" + "word ".repeat(20000) + "</p>").text.length, 40000);
});

test("textToSnapshot takes the first line as the title", () => {
  const s = textToSnapshot("Title line\n\nSecond   line here.\n");
  assert.equal(s.title, "Title line");
  assert.equal(s.text, "Title line\nSecond line here.");
});

test("parseArgs reads one page and the options, and says what is wrong", () => {
  assert.deepEqual(parseArgs(["a.html", "--json", "--model", "m1", "--provider", "openai"]), { target: "a.html", options: { json: true, model: "m1", provider: "openai" } });
  assert.equal(parseArgs([]).error.includes("one page"), true);
  assert.equal(parseArgs(["a", "b"]).error.includes("one page"), true);
  assert.equal(parseArgs(["a", "--wat"]).error, "Unknown option --wat.");
  assert.equal(parseArgs(["a", "--model"]).error, "--model needs a value.");
  assert.equal(parseArgs(["a", "--provider", "x"]).error, "--provider must be gemini, openai, or custom.");
  assert.equal(parseArgs(["--help"]).help, true);
});

test("settingsFrom picks the provider from the environment, and never accepts a missing key", () => {
  assert.equal(settingsFrom({ GEMINI_API_KEY: "g" }, {}).settings.llmProvider, "gemini");
  assert.equal(settingsFrom({ OPENAI_API_KEY: "o" }, {}).settings.llmProvider, "openai");
  assert.equal(settingsFrom({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o" }, { provider: "openai" }).settings.openaiApiKey, "o");
  assert.equal(settingsFrom({ CUSTOM_API_KEY: "c" }, { "base-url": "http://localhost:11434/v1", model: "llama3.2" }).settings.customModel, "llama3.2");
  assert.match(settingsFrom({}, {}).error, /No key found/);
  assert.match(settingsFrom({ OPENAI_API_KEY: "o" }, { provider: "gemini" }).error, /GEMINI_API_KEY/);
  assert.match(settingsFrom({ CUSTOM_API_KEY: "c" }, { provider: "custom" }).error, /--base-url/);
});

/* ---------- main, with fakes ---------- */

const run = async (argv, env, extras = {}) => {
  const out = [];
  const err = [];
  const code = await main({
    argv, env,
    out: (t) => out.push(t), err: (t) => err.push(t),
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => HTML }),
    readFileImpl: async () => SESSION_TEXT,
    now: (() => { let t = 0; return () => (t += 1500); })(),
    ...extras,
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
};
const GOOD = '{"topics": ["session", "session timeout", "idle connection", "load balancer", "cookie", "proxy"]}';

test("main fetches a URL, calls the model, and prints topics and relations", async () => {
  const send = fakeSend(GOOD);
  const { code, out, err } = await run(["https://example.com/a"], { GEMINI_API_KEY: "SECRET-KEY-123" }, { send });
  assert.equal(code, 0, err);
  assert.match(out, /Page: Sessions & cookies \| Docs/);
  assert.match(out, /Mode: model/);
  assert.match(out, /Topics \(/);
  assert.match(out, /Relations \(/);
  assert.match(out, /Time: 1\.5 s/);
  assert.equal(send.calls.length, 1);
  assert.equal(send.calls[0].settings.geminiApiKey, "SECRET-KEY-123");
  assert.ok(!out.includes("SECRET-KEY-123") && !err.includes("SECRET-KEY-123"), "the key is never printed");
});

test("main reads a local file, and --json prints only the record", async () => {
  const { code, out } = await run(["./page.txt", "--json"], { OPENAI_API_KEY: "k" }, { send: fakeSend(GOOD) });
  assert.equal(code, 0);
  const record = JSON.parse(out);
  assert.equal(record.version, 1);
  assert.ok(record.terms.length >= 5);
});

test("--show-reply prints the model's reply to the error stream, so you can see how it formats", async () => {
  const { err } = await run(["./page.txt", "--show-reply"], { GEMINI_API_KEY: "k" }, { send: fakeSend("Sure! " + GOOD) });
  assert.match(err, /--- model reply ---\nSure! \{"topics"/);
});

test("--code-only needs no key and no model, and says so", async () => {
  const { code, out } = await run(["./page.txt", "--code-only"], {}, { send: async () => { throw new Error("must not be called"); } });
  assert.equal(code, 0);
  assert.match(out, /Mode: code \(built without the model\)/);
});

test("main reports problems plainly and exits non-zero", async () => {
  assert.equal((await run([], {})).code, 2);
  const noKey = await run(["./page.txt"], {});
  assert.equal(noKey.code, 2);
  assert.match(noKey.err, /No key found/);
  const badPage = await run(["https://example.com/a"], { GEMINI_API_KEY: "k" }, { fetchImpl: async () => ({ ok: false, status: 404, text: async () => "" }) });
  assert.equal(badPage.code, 1);
  assert.match(badPage.err, /HTTP 404/);
  const empty = await run(["./empty.txt"], { GEMINI_API_KEY: "k" }, { readFileImpl: async () => "  \n" });
  assert.equal(empty.code, 1);
  assert.match(empty.err, /no readable text/);
  const failing = await run(["./page.txt"], { GEMINI_API_KEY: "SECRET" }, { send: fakeSend(new Error("Gemini 401 Unauthorized")) });
  assert.equal(failing.code, 1);
  assert.match(failing.err, /Model call failed: Gemini 401 Unauthorized/);
  const help = await run(["--help"], {});
  assert.equal(help.code, 0);
  assert.match(help.out, /Usage:/);
});

test("formatRecord marks a short record and a cut page", async () => {
  const { out } = await run(["./page.txt", "--json"], { GEMINI_API_KEY: "k" }, { send: fakeSend(GOOD) });
  const record = JSON.parse(out);
  record.source.truncated = true;
  assert.match(formatRecord(record), /the page was cut/);
});
