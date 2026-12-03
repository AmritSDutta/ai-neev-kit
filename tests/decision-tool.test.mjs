import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  getDecisionTools, isDecisionTool, executeDecisionTool, resetDecisionToolBudget, DECISION_BUDGET,
} from "../shared/decision/index.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); resetDecisionToolBudget(); });
afterEach(() => mock.restore());

const ready = { decisionProvider: "jev", jevApiKey: "jk", jevDecisionModel: "jev-latest", decisionAsTool: true };
const question = { type: "yes_no", instructions: "go?" };
const yes = () => reply({ answers: { decision: { noul: 0.9 } } });

test("declared only when a provider is ready AND decisionAsTool is true", () => {
  assert.equal(getDecisionTools(ready).length, 1);
  assert.deepEqual(getDecisionTools({ ...ready, decisionAsTool: false }), []);
  assert.deepEqual(getDecisionTools({ ...ready, decisionAsTool: "true" }), []);
  assert.deepEqual(getDecisionTools({ ...ready, decisionProvider: "none" }), []);
  assert.deepEqual(getDecisionTools({ ...ready, jevApiKey: "" }), []);
  assert.deepEqual(getDecisionTools({ ...ready, decisionProvider: "gemini" }), []);
  assert.deepEqual(getDecisionTools({}), []);
  assert.deepEqual(getDecisionTools(undefined), []);
});

test("the declaration is read-only and well formed", () => {
  const [tool] = getDecisionTools(ready);
  assert.equal(tool.name, "builtin_decide");
  assert.deepEqual(tool.annotations, { readOnlyHint: true, consequentialHint: false });
  assert.deepEqual(tool.inputSchema.required, ["state", "question"]);
  assert.equal(tool.inputSchema.type, "object");
  assert.match(tool.inputSchema.properties.state.description, /20,000/, "the state limit is stated once, in the schema");
  assert.match(tool.inputSchema.properties.question.properties.options.description, /2 to 24/);
  assert.match(tool.inputSchema.properties.question.properties.tiers.description, /2 to 10/);
  assert.equal(isDecisionTool("builtin_decide"), true);
  assert.equal(isDecisionTool("builtin_tavily_search"), false);
  assert.equal(isDecisionTool("_0_builtin_decide"), false);
});

test("routes to the active provider and returns the normalized result", async () => {
  mock.queue.push(yes());
  const r = await executeDecisionTool("builtin_decide", { state: "facts", question }, ready);
  assert.equal(r.provider, "jev");
  assert.equal(r.type, "yes_no");
  assert.equal(r.value, true);
  assert.equal(mock.calls[0].url, "https://api.typesafe.ai/v1/systemone");
  assert.equal(mock.calls[0].body.state, "facts");
});

test("rejects unknown names and re-checks readiness at execution time", async () => {
  await assert.rejects(executeDecisionTool("builtin_other", { state: "s", question }, ready), /Unknown decision tool/);
  await assert.rejects(executeDecisionTool("builtin_decide", { state: "s", question }, { ...ready, decisionProvider: "none" }), /^Error: No decision provider is configured\.$/);
  await assert.rejects(executeDecisionTool("builtin_decide", { state: "s", question }, { ...ready, jevApiKey: "" }), /No decision provider is configured/);
  await assert.rejects(executeDecisionTool("builtin_decide", { state: "s", question }, { ...ready, decisionAsTool: false }), /not enabled/);
  assert.equal(mock.calls.length, 0);
});

test("a state over 20,000 characters is rejected before any request; 20,000 is accepted", async () => {
  await assert.rejects(executeDecisionTool("builtin_decide", { state: "x".repeat(20001), question }, ready), /Decision: state must be at most 20000/);
  assert.equal(mock.calls.length, 0);
  mock.queue.push(yes());
  await executeDecisionTool("builtin_decide", { state: "x".repeat(20000), question }, ready);
  assert.equal(mock.calls.length, 1);
});

test("rejects bad arguments before any request", async () => {
  for (const args of [null, [], {}, { state: "s" }, { state: "s", question: { type: "free" } }, { state: 5, question }]) {
    await assert.rejects(executeDecisionTool("builtin_decide", args, ready), /^Error: Decision: /, JSON.stringify(args));
  }
  assert.equal(mock.calls.length, 0);
});

test("at most 10 decision calls per turn, reset by resetDecisionToolBudget", async () => {
  for (let i = 0; i < DECISION_BUDGET.maxCalls; i++) {
    mock.queue.push(yes());
    await executeDecisionTool("builtin_decide", { state: `s${i}`, question }, ready);
  }
  await assert.rejects(executeDecisionTool("builtin_decide", { state: "extra", question }, ready), /^Error: Decision tool budget exceeded for this turn\.$/);
  assert.equal(mock.calls.length, 10);
  resetDecisionToolBudget();
  mock.queue.push(yes());
  await executeDecisionTool("builtin_decide", { state: "again", question }, ready);
  assert.equal(mock.calls.length, 11);
});
