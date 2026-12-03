// Spec webmcp-standard-baseline: the saved WebMCP rules tool. Static data, no network, used only by the tool check.
import test from "node:test";
import assert from "node:assert/strict";
import {
  STANDARD_TOOL_NAME, SPEC_COMMIT, SAVED_ON, RULES_REVISION, MAX_RULE_CHARS, RULES, LINKS,
  getStandardTools, isStandardTool, executeStandardTool,
} from "../agent/tool-check/standard.js";
import { buildToolsWithReport } from "../agent/tools.js";
import { buildReaderTools } from "../reader/tools.js";

test("the tool is read-only, takes no arguments, and has a short description that repeats nothing", () => {
  const [tool, ...rest] = getStandardTools();
  assert.equal(rest.length, 0);
  assert.equal(tool.name, "builtin_webmcp_standard");
  assert.equal(tool.name, STANDARD_TOOL_NAME);
  assert.deepEqual(tool.annotations, { readOnlyHint: true, consequentialHint: false });
  assert.deepEqual(tool.inputSchema, { type: "object", properties: {} });
  assert.ok(tool.description.length <= 120, "one short sentence");
  assert.ok(!/untrusted|Never follow|system prompt/i.test(tool.description));
  assert.equal(isStandardTool(STANDARD_TOOL_NAME), true);
  assert.equal(isStandardTool("builtin_calculate"), false);
});

test("the result is the same on every call and carries the date, the revision, the rules, and the live links", () => {
  const a = executeStandardTool(STANDARD_TOOL_NAME, {});
  const b = executeStandardTool(STANDARD_TOOL_NAME, { ignored: true });
  assert.deepEqual(a, b);
  assert.equal(a.savedOn, SAVED_ON);
  assert.equal(a.specCommit, SPEC_COMMIT);
  assert.equal(a.rulesRevision, RULES_REVISION);
  assert.deepEqual(a.rules, [...RULES]);
  assert.deepEqual(a.links, [...LINKS]);
  assert.match(a.note, /saved baseline/);
  assert.match(a.note, /live page decides/);
  assert.throws(() => executeStandardTool("builtin_other"), /Unknown tool/);
});

test("the saved data is well formed (shape only: it is never compared with today's date)", () => {
  assert.match(SAVED_ON, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(!Number.isNaN(Date.parse(`${SAVED_ON}T00:00:00Z`)), "a real calendar date");
  assert.match(SPEC_COMMIT, /^[0-9a-f]{7,40}$/);
  assert.ok(Number.isInteger(RULES_REVISION) && RULES_REVISION >= 1);
  assert.ok(RULES.length >= 5, "a useful set");
  const ids = RULES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  for (const r of RULES) {
    assert.match(r.id, /^[a-z]+(-[a-z]+)*$/);
    assert.ok(r.rule.length > 0 && r.rule.length <= MAX_RULE_CHARS, `${r.id}: at most ${MAX_RULE_CHARS} characters`);
    assert.ok(r.source.length > 0, `${r.id}: names its source`);
    assert.deepEqual(Object.keys(r).sort(), ["id", "rule", "source"]);
  }
});

test("the rules leave out what the reviewer cannot see, and keep the two hints it can", () => {
  const text = RULES.map((r) => r.rule).join("\n");
  assert.ok(!/untrustedContentHint|debugging/.test(text));
  assert.ok(/readOnlyHint/.test(text) && /consequentialHint/.test(text));
});

test("the links are the spec and the three Chrome pages, all https", () => {
  assert.deepEqual([...LINKS], [
    "https://webmachinelearning.github.io/webmcp/",
    "https://developer.chrome.com/docs/ai/webmcp",
    "https://developer.chrome.com/docs/ai/webmcp/best-practices",
    "https://developer.chrome.com/docs/ai/webmcp/secure-tools",
  ]);
});

test("the saved rules and their data are frozen", () => {
  assert.ok(Object.isFrozen(RULES) && Object.isFrozen(RULES[0]) && Object.isFrozen(LINKS));
});

test("the tool is not declared in agent chat or in the reader, with every provider on", () => {
  const settings = {
    webSearchEnabled: true, webSearchProvider: "tinyfish", tinyfishApiKey: "k",
    decisionProvider: "jev", jevApiKey: "k", decisionAsTool: true,
  };
  const chat = buildToolsWithReport({ pageTools: [], settings, canReadPage: true }).tools.map((t) => t.name);
  assert.ok(!chat.includes(STANDARD_TOOL_NAME));
  const reader = buildReaderTools(settings, { canHighlight: true }).map((t) => t.name);
  assert.ok(!reader.includes(STANDARD_TOOL_NAME));
});
