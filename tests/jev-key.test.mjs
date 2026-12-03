import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { decideWithJev } from "../shared/decision/jev.js";
import { validateQuestion } from "../shared/decision/common.js";
import { decide, decisionReady } from "../shared/decision/index.js";
import { defaultDeps } from "../shared/ui/settings.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); });
afterEach(() => mock.restore());

const yesNo = validateQuestion({ type: "yes_no", instructions: "Is it safe?" });

async function sentHeader(key) {
  mock.queue.push(reply({ answers: { decision: { noul: 0.9 } } }));
  await decideWithJev({ settings: { jevApiKey: key, jevDecisionModel: "jev-latest" }, state: "facts", question: yesNo });
  const [c] = mock.calls;
  assert.equal(c.url, "https://api.typesafe.ai/v1/systemone");
  assert.equal(c.init.method, "POST");
  return c.init.headers.Authorization;
}

const oddKey = ("sk-x.a_b-c=" + "Z9.".repeat(70)).slice(0, 200);

test("Jev key with surrounding whitespace is sent trimmed", async () => {
  assert.equal(await sentHeader("  sk-jev-abc123\n"), "Bearer sk-jev-abc123");
});

for (const key of ["sk-jev-abc123", "sk-glm5-xyz789", "something-else-123", oddKey]) {
  test(`Jev key is sent unchanged regardless of format: ${key.slice(0, 16)}... (${key.length})`, async () => {
    assert.equal(await sentHeader(key), `Bearer ${key}`);
  });
}

// Preservation (task 2): error format, redaction, empty key, Test connection path.
const jevSettings = (key) => ({ decisionProvider: "jev", jevDecisionModel: "jev-latest", jevApiKey: key });

test("Jev 401 error names the key problem, redacts the key, and cuts the reason", async () => {
  const key = "sk-glm5-secretvalue123";
  const body = `Invalid API key ${key}. ` + "x".repeat(600);
  mock.queue.push(reply(body, { status: 401, statusText: "Unauthorized" }));
  await assert.rejects(
    () => decideWithJev({ settings: jevSettings(key), state: "facts", question: yesNo }),
    (err) => {
      assert.match(err.message, /^Jev rejected the API key \(HTTP 401\)\. Invalid API key \[redacted\]\. x+… Check the key in Settings\.$/);
      assert.ok(err.message.includes("[redacted]"));
      assert.ok(!err.message.includes(key));
      assert.ok(err.message.length <= 300);
      return true;
    },
  );
});

for (const key of ["", "   ", "\n\t "]) {
  test(`Empty Jev key ${JSON.stringify(key)}: not ready and decide() sends no request`, async () => {
    const settings = jevSettings(key);
    assert.equal(decisionReady(settings), false);
    await assert.rejects(() => decide({ settings, state: "facts", question: yesNo }));
    assert.equal(mock.calls.length, 0);
  });
}

test("Test connection (defaultDeps.testDecision) sends one real request carrying the unusual key", async () => {
  mock.queue.push(reply({ answers: { decision: { noul: 0.9 } } }));
  const result = await defaultDeps.testDecision(jevSettings(oddKey));
  assert.equal(result.ok, true);
  assert.equal(mock.calls.length, 1);
  assert.equal(mock.calls[0].url, "https://api.typesafe.ai/v1/systemone");
  assert.equal(mock.calls[0].init.headers.Authorization, `Bearer ${oddKey}`);
});

test("Test connection asks every decision provider the same yes/no sky question", async () => {
  const { DECISION_TEST_QUESTION } = await import("../shared/ui/settings.js");
  assert.equal(DECISION_TEST_QUESTION, "Does a clear sky appear blue to human eyes mostly?");
  const base = { jevApiKey: "J", geminiApiKey: "G", openaiApiKey: "O", jevDecisionModel: "jev-latest", decisionGeminiModel: "gemini-decision-1", decisionOpenaiModel: "gpt-6-luna" };
  const replies = {
    jev: reply({ answers: { decision: { noul: 0.9 } } }),
    gemini: reply({ answers: { decision: { noul: 0.9 } } }),
    openai: reply({ answers: [{ type: "predicate", name: "decision", probability: 0.9 }] }),
  };
  for (const provider of ["jev", "gemini", "openai"]) {
    mock.calls.length = 0;
    mock.queue.push(replies[provider]);
    const r = await defaultDeps.testDecision({ ...base, decisionProvider: provider });
    assert.equal(r.ok, true, provider);
    assert.ok(JSON.stringify(mock.calls[0].body).includes(DECISION_TEST_QUESTION), `${provider} request carries the question`);
  }
});

// Bug condition exploration (fix-broad-urls-and-jev-latest-model, task 1, Property 1).
// Expected to FAIL on unfixed code: the Jev model is user-selectable, defaults to jev-1.14, and stored values are sent as-is.
// Validates: Requirements 1.3, 1.4, 1.5 (expected: 2.3, 2.4, 2.5)
import { JEV_MODELS, SHARED_DEFAULTS, createSettingsStore } from "../shared/data/settings.js";
import { createVault } from "../shared/data/crypto.js";
import { mountSettings } from "../shared/ui/settings.js";
import { WEB_INTEGRATIONS } from "../shared/web/registry.js";
import { FakeDocument, byTag, findAll } from "./dom-fake.mjs";

test("Bug condition: JEV_MODELS is only jev-latest and it is the default", () => {
  assert.deepEqual(JEV_MODELS, ["jev-latest"]);
  assert.equal(SHARED_DEFAULTS.jevDecisionModel, "jev-latest");
});

const storedValues = ["jev-1.13", "jev-1.14", "jev-latest", "", "old-unknown"];
let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = 0; i < 8; i++) storedValues.push(Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => "abcdefghij-.0123456789"[Math.floor(rnd() * 21)]).join(""));

for (const stored of storedValues) {
  test(`Bug condition: stored jevDecisionModel ${JSON.stringify(stored)} is sent as jev-latest`, async () => {
    mock.queue.push(reply({ answers: { decision: { noul: 0.9 } } }));
    const result = await decideWithJev({ settings: { jevApiKey: "k", jevDecisionModel: stored }, state: "facts", question: yesNo });
    assert.equal(mock.calls[0].body.model, "jev-latest");
    assert.equal(result.model, "jev-latest");
  });
}

test("Bug condition: a missing jevDecisionModel is sent as jev-latest", async () => {
  mock.queue.push(reply({ answers: { decision: { noul: 0.9 } } }));
  await decideWithJev({ settings: { jevApiKey: "k" }, state: "facts", question: yesNo });
  assert.equal(mock.calls[0].body.model, "jev-latest");
});

test("Bug condition: the Jev settings panel has no Model select and shows no stale value", async () => {
  const data = { reader_jevDecisionModel: "jev-1.13" };
  const storage = {
    async get(keys) { return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])); },
    async set(obj) { Object.assign(data, obj); },
  };
  const encryption = createVault({ dbName: `jev_${Math.random()}`, storeName: "keys", keyId: "k", prefix: "enc:v1:" });
  const store = createSettingsStore({ app: "reader", encryption, storage });
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  await mountSettings({ container, store, deps: {}, config: { title: "T", legalNotice: "n", toggles: [], webIntegrations: WEB_INTEGRATIONS } });
  const jev = findAll(container, (n) => n.className === "panel" && n.children[0]?.textContent === "Jev")[0];
  assert.ok(jev, "Jev panel exists");
  assert.equal(byTag(jev, "select").length, 0, "no select in the Jev panel");
  assert.equal(findAll(jev, (n) => n.tagName === "LABEL" && n.textContent === "Model").length, 0, "no Model field");
  assert.equal(findAll(jev, (n) => n.tagName === "OPTION" || n.value === "jev-1.13").length, 0, "no options or stale value");
  assert.ok(findAll(jev, (n) => n.tagName === "LABEL" && n.textContent === "API key").length === 1, "API key field stays");
});
