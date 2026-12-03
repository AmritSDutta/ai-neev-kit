// builtin_calculate: exact math via the math.js web service, with clear next steps for the model when it fails.
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  getMathTools, isMathTool, executeMathTool, resetMathToolBudget, cleanExpressions, MATH_URL, MATH_BUDGET, MATH_LIMITS, BAD_INPUT_ERROR,
} from "../shared/math/index.js";
import { buildReaderTools, executeReaderTool } from "../reader/tools.js";
import { buildSystemInstruction as readerPrompt } from "../reader/prompt.js";
import { buildSystemInstruction as agentPrompt, buildToolsWithReport, nameOf, PAGE_TOOL_LIMITS, BUILTIN_TOOL_LIMITS } from "../agent/tools.js";
import { toGeminiSchema } from "../shared/llm/schema.js";
import { installFetchMock, reply } from "./web-helpers.mjs";

let mock;
beforeEach(() => { mock = installFetchMock(); resetMathToolBudget(); });
afterEach(() => mock.restore());

/** The example from the math.js docs. */
const DOC_EXPR = ["a = 1.2 * (2 + 4.5)", "a / 2", "5.08 cm in inch", "sin(45 deg) ^ 2", "9 / 3 + 2i", "b = [-1, 2; 3, 1]", "det(b)"];
const DOC_RESULT = ["7.8", "3.9", "2 inch", "0.5", "3 + 2i", "[[-1, 2], [3, 1]]", "-7"];

test("one POST to https://api.mathjs.org/v4/ with { expr, precision }, results paired with their expressions", async () => {
  mock.queue.push(reply({ result: DOC_RESULT, error: null }));
  const out = await executeMathTool("builtin_calculate", { expressions: DOC_EXPR, precision: 14 });
  const [c] = mock.calls;
  assert.equal(c.url, MATH_URL);
  assert.equal(MATH_URL, "https://api.mathjs.org/v4/", "HTTPS, not the http:// in the examples");
  assert.equal(c.init.method, "POST");
  assert.equal(c.init.headers["Content-Type"], "application/json");
  assert.equal(c.init.redirect, "error");
  assert.deepEqual(c.body, { expr: DOC_EXPR, precision: 14 });
  assert.deepEqual(out, { results: DOC_EXPR.map((expression, i) => ({ expression, result: DOC_RESULT[i] })), precision: 14 });
});

test("precision is sent only when given, and a single string is accepted as one expression", async () => {
  mock.queue.push(reply({ result: ["0.66666666666667"], error: null }));
  await executeMathTool("builtin_calculate", { expressions: "2/3" });
  assert.deepEqual(mock.calls[0].body, { expr: ["2/3"] });
});

test("input is checked before any request: 1 to 10 non-empty expressions of up to 500 characters, precision 1 to 64", async () => {
  assert.deepEqual(cleanExpressions({ expressions: [" 2*(7-3) "] }), { expr: ["2*(7-3)"] });
  for (const bad of [
    {}, { expressions: [] }, { expressions: [""] }, { expressions: ["  "] }, { expressions: [1] },
    { expressions: Array(MATH_LIMITS.maxExpressions + 1).fill("1") }, { expressions: ["x".repeat(MATH_LIMITS.maxExpression + 1)] },
    { expressions: ["1"], precision: 0 }, { expressions: ["1"], precision: 65 }, { expressions: ["1"], precision: 2.5 }, { expressions: ["1"], precision: "3" },
  ]) assert.throws(() => cleanExpressions(bad), { message: BAD_INPUT_ERROR }, JSON.stringify(bad).slice(0, 60));
  await assert.rejects(executeMathTool("builtin_calculate", { expressions: [] }), { message: BAD_INPUT_ERROR });
  assert.equal(mock.calls.length, 0);
});

test("an expression math.js cannot evaluate (HTTP 400) returns its error and how to fix the syntax", async () => {
  mock.queue.push(reply({ result: null, error: "Undefined symbol x" }, { status: 400, statusText: "Bad Request" }));
  await assert.rejects(executeMathTool("builtin_calculate", { expressions: ["x + 1"] }), {
    message: "math.js could not evaluate the expressions: Undefined symbol x. Check the math.js syntax (for example 2^3, sqrt(16), 5 cm to inch, det([1, 2; 3, 4])) and try again with a corrected expression.",
  });
  mock.queue.push(reply("Error: Unexpected end of expression", { status: 400, statusText: "Bad Request" }));
  await assert.rejects(executeMathTool("builtin_calculate", { expressions: ["2 +"] }), /could not evaluate the expressions: Error: Unexpected end of expression\. Check the math\.js syntax/);
  mock.queue.push(reply({ result: null, error: "Unexpected operator" }));
  await assert.rejects(executeMathTool("builtin_calculate", { expressions: ["2 ** 3"] }), /could not evaluate the expressions: Unexpected operator\./, "an error in a 200 answer counts too");
});

test("an unreachable or failing service tells the model to work it out itself and say it was not checked", async () => {
  mock.queue.push(reply("down", { status: 500, statusText: "Server Error" }));
  await assert.rejects(executeMathTool("builtin_calculate", { expressions: ["1+1"] }), {
    message: "The math service is unavailable: math.js had an error on its side (HTTP 500). down. Work the calculation out step by step yourself and tell the user it was not checked by the calculator.",
  });
  mock.queue.push(reply("<html>"));
  await assert.rejects(executeMathTool("builtin_calculate", { expressions: ["1+1"] }), /math service is unavailable: math\.js returned a response that is not valid JSON\. Work/);
  mock.queue.push(reply({ result: ["2"], error: null }));
  await assert.rejects(executeMathTool("builtin_calculate", { expressions: ["1+1", "2+2"] }), /unexpected answer/, "a result count that does not match");
});

test("the service's 10 s limit is covered by a 15 s timeout; long results are capped", async () => {
  assert.equal(MATH_LIMITS.timeoutMs, 15000);
  mock.queue.push(reply({ result: ["9".repeat(5000)], error: null }));
  const out = await executeMathTool("builtin_calculate", { expressions: ["9^5000"] });
  assert.equal(out.results[0].result.length, MATH_LIMITS.maxResult);
  assert.ok(out.results[0].result.endsWith("…"));
});

test("at most 10 calls per turn, reset each turn", async () => {
  for (let i = 0; i < MATH_BUDGET.maxCalls; i++) {
    mock.queue.push(reply({ result: ["2"], error: null }));
    await executeMathTool("builtin_calculate", { expressions: ["1+1"] });
  }
  await assert.rejects(executeMathTool("builtin_calculate", { expressions: ["1+1"] }), /Calculation limit reached for this turn \(10\)\./);
  resetMathToolBudget();
  mock.queue.push(reply({ result: ["2"], error: null }));
  assert.equal((await executeMathTool("builtin_calculate", { expressions: ["1+1"] })).results[0].result, "2");
});

test("one shared, read-only tool for both apps; its schema converts for Gemini; the reader routes it", async () => {
  const [tool] = getMathTools();
  assert.equal(tool.name, "builtin_calculate");
  assert.deepEqual(tool.annotations, { readOnlyHint: true, consequentialHint: false });
  assert.match(tool.description, /do not put personal data in them/);
  const gemini = toGeminiSchema(tool.inputSchema);
  assert.equal(gemini.properties.expressions.type, "array");
  assert.deepEqual(gemini.properties.expressions.items, { type: "string" }, "array items survive the conversion");
  assert.deepEqual([gemini.properties.expressions.minItems, gemini.properties.expressions.maxItems], ["1", "10"]);
  assert.deepEqual(gemini.required, ["expressions"]);
  assert.ok(isMathTool("builtin_calculate") && !isMathTool("calc"));
  assert.ok(buildReaderTools({}).some((t) => t.name === "builtin_calculate"));
  const seen = [];
  assert.equal(await executeReaderTool({ tool, args: { expressions: ["1"] }, settings: {}, runMath: async (n, a) => { seen.push([n, a]); return "ok"; } }), "ok");
  assert.deepEqual(seen, [["builtin_calculate", { expressions: ["1"] }]]);
  await assert.rejects(executeMathTool("other", {}), /Unknown math tool/);
});

test("both apps tell the model to use the calculator and keep personal data out", () => {
  const line = /For arithmetic, unit conversions, and matrix or complex-number math, call builtin_calculate instead of working it out yourself\. Do not put personal data in the expressions\./;
  assert.match(readerPrompt({ snapshot: null }), line);
  assert.match(agentPrompt(), line);
});

test("agent: built-ins have their own budget (8 tools, 12,000 characters), and everything fits with every built-in on", () => {
  assert.equal(PAGE_TOOL_LIMITS.maxTools, 15);
  assert.equal(BUILTIN_TOOL_LIMITS.maxTools, 8);
  for (const provider of ["tavily", "firecrawl", "tinyfish"]) {
    const settings = { webSearchEnabled: true, webSearchProvider: provider, tavilyApiKey: "", firecrawlApiKey: "f", tinyfishApiKey: "t", decisionProvider: "jev", jevApiKey: "j", decisionAsTool: true };
    const { tools } = buildToolsWithReport({ pageTools: [], settings, canReadPage: true });
    const names = tools.map(nameOf);
    for (const required of ["builtin_read_page", "builtin_define_word", "builtin_calculate", "builtin_decide"]) assert.ok(names.includes(required), `${provider}: ${required}`);
    assert.ok(names.length <= BUILTIN_TOOL_LIMITS.maxTools);
    const chars = tools.reduce((n, t) => n + t.name.length + t.description.length + JSON.stringify(t.inputSchema).length, 0);
    assert.ok(chars <= BUILTIN_TOOL_LIMITS.maxTotalChars, `${provider}: ${chars} characters`);
  }
});

