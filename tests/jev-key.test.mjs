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
  await decideWithJev({ settings: { jevApiKey: key, jevDecisionModel: "jev-1.14" }, state: "facts", question: yesNo });
  const [c] = mock.calls;
  assert.equal(c.url, "https://jev-ai.org/api/v1/systemone/");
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
const jevSettings = (key) => ({ decisionProvider: "jev", jevDecisionModel: "jev-1.14", jevApiKey: key });

test("Jev 401 error keeps format, redacts the key, and caps the body at 300 chars", async () => {
  const key = "sk-glm5-secretvalue123";
  const body = `Invalid API key ${key}. ` + "x".repeat(600);
  mock.queue.push(reply(body, { status: 401, statusText: "Unauthorized" }));
  await assert.rejects(
    () => decideWithJev({ settings: jevSettings(key), state: "facts", question: yesNo }),
    (err) => {
      assert.match(err.message, /^Jev 401 Unauthorized: /);
      assert.ok(err.message.includes("[redacted]"));
      assert.ok(!err.message.includes(key));
      assert.ok(err.message.slice("Jev 401 Unauthorized: ".length).length <= 300);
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
  assert.equal(mock.calls[0].url, "https://jev-ai.org/api/v1/systemone/");
  assert.equal(mock.calls[0].init.headers.Authorization, `Bearer ${oddKey}`);
});

test("Test connection asks every decision provider the same yes/no sky question", async () => {
  const { DECISION_TEST_QUESTION } = await import("../shared/ui/settings.js");
  assert.equal(DECISION_TEST_QUESTION, "Does a clear sky appear blue to human eyes mostly?");
  const base = { jevApiKey: "J", geminiApiKey: "G", openaiApiKey: "O", openaiBaseUrl: "https://api.openai.com/v1", jevDecisionModel: "jev-1.14", decisionGeminiModel: "gemini-decision-1", decisionOpenaiModel: "gpt-6-luna" };
  const replies = {
    jev: reply({ answers: { decision: { noul: 0.9 } } }),
    gemini: reply({ candidates: [{ content: { parts: [{ text: JSON.stringify({ value: true, confidence: 0.9 }) }] } }] }),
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
