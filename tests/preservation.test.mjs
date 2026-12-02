// Preservation tests (fix-broad-urls-and-jev-latest-model, task 2, Property 2).
// Observed on unfixed code and expected to pass before and after the fix.
// They never assert the Jev model value or the exact content_scripts match list (task 1 owns those).
// Table-driven with generated inputs: the repo has no property-testing dependency (C3).
// Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decide, decisionReady, DECISION_PROVIDERS } from "../shared/decision/index.js";
import { decideWithJev } from "../shared/decision/jev.js";
import { validateQuestion } from "../shared/decision/common.js";
import { createVault } from "../shared/data/crypto.js";
import { createSettingsStore, SENSITIVE_KEYS } from "../shared/data/settings.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

const readJson = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const agent = readJson("../agent/manifest.json");
const reader = readJson("../reader/manifest.json");

// Deterministic generator.
let seed = 4242;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const word = () => Array.from({ length: 1 + Math.floor(rnd() * 8) }, () => pick([..."abcdefghijklmnopqrstuvwxyz0123456789"])).join("");

/** Minimal Chrome match-pattern check for `scheme://host/*` patterns (port and path are ignored by Chrome). */
function matches(pattern, url) {
  const m = /^(https|http):\/\/([^/]+)\/\*$/.exec(pattern);
  if (!m) return false;
  const u = new URL(url);
  if (u.protocol !== `${m[1]}:`) return false;
  return u.hostname === m[2];
}
function wildcardHostMatch(pattern, url) {
  return pattern === "https://*/*" ? new URL(url).protocol === "https:" : matches(pattern, url);
}
const anyMatch = (patterns, url) => patterns.some((p) => wildcardHostMatch(p, url));

/* ---- Agent content scripts (3.1, 3.2) ---- */

const [isolated, mainWorld] = agent.content_scripts;

test("agent content_scripts keep two entries: isolated dist/content.js and MAIN-world dist/injected.js", () => {
  assert.equal(agent.content_scripts.length, 2);
  assert.deepEqual(isolated.js, ["dist/content.js"]);
  assert.equal(isolated.world, undefined);
  assert.deepEqual(mainWorld.js, ["dist/injected.js"]);
  assert.equal(mainWorld.world, "MAIN");
});

test("agent content_scripts keep all_frames, match_about_blank and run_at document_start", () => {
  for (const cs of agent.content_scripts) {
    assert.equal(cs.all_frames, true);
    assert.equal(cs.match_about_blank, true);
    assert.equal(cs.run_at, "document_start");
  }
});

test("agent content_scripts matches still include https, localhost and 127.0.0.1 in both entries", () => {
  for (const cs of agent.content_scripts) {
    for (const p of ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"]) {
      assert.ok(cs.matches.includes(p), `${p} missing`);
    }
    assert.ok(!cs.matches.includes("<all_urls>"));
  }
});

test("generated https, localhost and 127.0.0.1 URLs match both entries", () => {
  const urls = [];
  for (let i = 0; i < 40; i++) {
    const port = pick(["", `:${1024 + Math.floor(rnd() * 60000)}`]);
    const path = pick(["", "/", `/${word()}`, `/${word()}/${word()}?q=${word()}#${word()}`]);
    urls.push(`https://${word()}.${pick(["com", "org", "io", "dev"])}${port}${path}`);
    urls.push(`http://localhost${port}${path}`);
    urls.push(`http://127.0.0.1${port}${path}`);
  }
  for (const cs of agent.content_scripts) {
    for (const url of urls) assert.ok(anyMatch(cs.matches, url), `${url} should match`);
  }
});

test("generated plain-http non-loopback URLs and other schemes are still not matched", () => {
  const urls = [];
  for (let i = 0; i < 30; i++) {
    urls.push(`http://${word()}.${pick(["com", "net"])}/${word()}`);
    urls.push(`http://192.168.${Math.floor(rnd() * 255)}.${Math.floor(rnd() * 255)}/`);
    urls.push(`ftp://${word()}.com/${word()}`);
  }
  for (const cs of agent.content_scripts) {
    for (const url of urls) assert.ok(!anyMatch(cs.matches, url), `${url} should not match`);
  }
});

/* ---- host_permissions and reader manifest (3.3, 3.4) ---- */

const NINE_HOSTS = [
  "https://generativelanguage.googleapis.com/*",
  "https://api.openai.com/*",
  "https://api.tavily.com/*",
  "https://api.firecrawl.dev/*",
  "https://api.search.tinyfish.ai/*",
  "https://api.fetch.tinyfish.ai/*",
  "https://api.typesafe.ai/*",
  "https://api.dictionaryapi.dev/*",
  "https://api.mathjs.org/*",
];

test("host_permissions is the nine fixed API hosts and equal in agent and reader", () => {
  assert.deepEqual(agent.host_permissions, NINE_HOSTS);
  assert.deepEqual(reader.host_permissions, NINE_HOSTS);
  assert.deepEqual(agent.host_permissions, reader.host_permissions);
});

test("reader manifest has no content_scripts, no webNavigation and no <all_urls>", () => {
  assert.equal(reader.content_scripts, undefined);
  assert.ok(!reader.permissions.includes("webNavigation"));
  assert.ok(!JSON.stringify(reader).includes("<all_urls>"));
  assert.ok(!agent.permissions.includes("webNavigation"));
});

/* ---- Jev wire format (3.5) ---- */

let mock;
beforeEach(() => { mock = installFetchMock(); });
afterEach(() => mock.restore());

const yesNo = validateQuestion({ type: "yes_no", instructions: "Is it safe?" });
const choice = validateQuestion({ type: "choice", instructions: "Which?", options: [{ value: "a", description: "A" }, { value: "b", description: "B" }] });

test("Jev request: POST to the TypeSafe endpoint with Bearer header and the same body shape (model value not asserted)", async () => {
  for (let i = 0; i < 10; i++) {
    const key = `k-${word()}`;
    const state = word();
    mock.calls.length = 0;
    mock.queue.push(reply({ answers: { decision: { noul: 0.9 } } }));
    await decideWithJev({ settings: { jevApiKey: key, jevDecisionModel: pick(["jev-1.14", "jev-latest", "x"]) }, state, question: yesNo });
    const [c] = mock.calls;
    assert.equal(c.url, "https://api.typesafe.ai/v1/systemone");
    assert.equal(c.init.method, "POST");
    assert.equal(c.init.headers.Authorization, `Bearer ${key}`);
    assert.equal(c.init.headers["Content-Type"], "application/json");
    assert.deepEqual(Object.keys(c.body).sort(), ["model", "questions", "state"]);
    assert.equal(typeof c.body.model, "string");
    assert.equal(c.body.state, state);
    assert.deepEqual(c.body.questions, { decision: { type: "noul", instructions: "Is it safe?" } });
  }
});

test("Jev choice body shape: criteria map from option values to descriptions", async () => {
  mock.queue.push(reply({ answers: { decision: { choice: "a" } } }));
  const out = await decideWithJev({ settings: { jevApiKey: "k", jevDecisionModel: "m" }, state: "s", question: choice });
  assert.deepEqual(mock.calls[0].body.questions.decision, { type: "choice", instructions: "Which?", criteria: { a: "A", b: "B" } });
  assert.equal(out.value, "a");
});

test("Jev score: a 0-based score s on N tiers becomes the unrounded 1-based value s+1", async () => {
  for (let i = 0; i < 15; i++) {
    const n = 2 + Math.floor(rnd() * 9);
    const tiers = Array.from({ length: n }, (_, j) => `t${j}`);
    const s = Math.round(rnd() * (n - 1) * 100) / 100;
    mock.queue.push(reply({ answers: { decision: { score: s } } }));
    const out = await decideWithJev({ settings: { jevApiKey: "k", jevDecisionModel: "m" }, state: "s", question: validateQuestion({ type: "score", tiers }) });
    assert.equal(out.value, s + 1);
    assert.deepEqual(mock.calls.at(-1).body.questions.decision.criteria, tiers);
  }
});

test("Jev state limit is 100,000 characters: accepted at the limit, rejected above with no request", async () => {
  mock.queue.push(reply({ answers: { decision: { noul: 1 } } }));
  await decideWithJev({ settings: { jevApiKey: "k", jevDecisionModel: "m" }, state: "x".repeat(100000), question: yesNo });
  assert.equal(mock.calls.length, 1);
  mock.calls.length = 0;
  await assert.rejects(decideWithJev({ settings: { jevApiKey: "k", jevDecisionModel: "m" }, state: "x".repeat(100001), question: yesNo }), /at most 100000/);
  assert.equal(mock.calls.length, 0);
});

/* ---- Other decision providers (3.6) ---- */

test("DECISION_PROVIDERS is exactly none, jev, gemini, openai", () => {
  assert.deepEqual(DECISION_PROVIDERS, ["none", "jev", "gemini", "openai"]);
});

test("only the selected non-Jev provider is called, with its own key and endpoint, for generated settings", async () => {
  for (let i = 0; i < 12; i++) {
    const provider = pick(["gemini", "openai"]);
    const geminiKey = `G-${word()}`;
    const openaiKey = `O-${word()}`;
    const settings = {
      decisionProvider: provider,
      jevApiKey: `J-${word()}`, geminiApiKey: geminiKey, openaiApiKey: openaiKey,
      openaiBaseUrl: `https://${word()}.example.com/v1`, // a stored value from an older build is ignored
      decisionGeminiModel: "gemini-3.8-flash", decisionOpenaiModel: "gpt-6-luna",
      jevDecisionModel: pick(["jev-1.13", "jev-latest", "junk"]),
    };
    assert.equal(decisionReady(settings), true);
    mock.calls.length = 0;
    mock.queue.push(provider === "gemini"
      ? reply({ answers: { decision: { noul: 0.9 } } })
      : reply({ answers: [{ type: "predicate", name: "q0", probability: 0.9 }] }));
    const result = await decide({ settings, state: word(), question: yesNo });
    assert.equal(mock.calls.length, 1);
    const [c] = mock.calls;
    assert.equal(result.provider, provider);
    assert.equal(result.value, true);
    if (provider === "gemini") {
      assert.equal(c.url, "https://generativelanguage.googleapis.com/v1beta/decisions");
      assert.equal(c.init.headers["x-goog-api-key"], geminiKey);
    } else {
      assert.equal(c.url, "https://api.openai.com/v1/decisions");
      assert.equal(c.init.headers.Authorization, `Bearer ${openaiKey}`);
    }
    assert.ok(!c.url.includes("api.typesafe.ai"));
    assert.ok(!JSON.stringify(c).includes(settings.jevApiKey), "the Jev key is never sent to another provider");
  }
});

test("decisionReady: none is never ready; each provider needs its own non-blank key", () => {
  assert.equal(decisionReady({ decisionProvider: "none", jevApiKey: "k", geminiApiKey: "k", openaiApiKey: "k" }), false);
  assert.equal(decisionReady({ decisionProvider: "jev", jevApiKey: "k" }), true);
  assert.equal(decisionReady({ decisionProvider: "jev", geminiApiKey: "k", openaiApiKey: "k" }), false);
  assert.equal(decisionReady({ decisionProvider: "gemini", geminiApiKey: " ", jevApiKey: "k" }), false);
  assert.equal(decisionReady({ decisionProvider: "openai", openaiApiKey: "k" }), true);
});

/* ---- jevApiKey encryption (3.6) ---- */

test("jevApiKey is in SENSITIVE_KEYS and is stored encrypted, then round-trips", async () => {
  assert.ok(SENSITIVE_KEYS.includes("jevApiKey"));
  const data = {};
  const storage = {
    async get(keys) { return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])); },
    async set(obj) { Object.assign(data, obj); },
  };
  const encryption = createVault({ dbName: `pres_${Math.random()}`, storeName: "keys", keyId: "k", prefix: "enc:v1:" });
  const store = createSettingsStore({ app: "reader", encryption, storage });
  for (const key of ["sk-jev-abc123", `k-${word()}-${word()}`]) {
    await store.saveSettings({ jevApiKey: key, decisionProvider: "jev" });
    assert.notEqual(data.reader_jevApiKey, key);
    assert.ok(data.reader_jevApiKey.startsWith("enc:v1:"));
    assert.ok(!JSON.stringify(data).includes(key));
    assert.equal(data.reader_decisionProvider, "jev");
    assert.equal((await store.loadSettings()).jevApiKey, key);
  }
});
