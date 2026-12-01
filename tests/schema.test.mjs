import test from "node:test";
import assert from "node:assert/strict";
import {
  capTools, originalTool, toOpenAITools, toGeminiDeclarations, toGeminiSchema,
  encodeToolName, decodeToolName, generateTemplateFromSchema,
} from "../shared/llm/schema.js";

const tool = (name, extra = {}) => ({
  name, description: `desc ${name}`, inputSchema: { type: "object", properties: { q: { type: "string" } } }, ...extra,
});

test("capTools keeps at most 23 tools: the page budget (15) and the built-in budget (8) together", () => {
  const tools = Array.from({ length: 30 }, (_, i) => tool(`t${i}`));
  const capped = capTools(tools);
  assert.equal(capped.length, 23);
  assert.equal(capped[0].name, "t0");
  assert.equal(capped[22].name, "t22");
});

test("capTools cuts descriptions to 2,000 characters", () => {
  const [t] = capTools([tool("a", { description: "x".repeat(5000) })]);
  assert.equal(t.description.length, 2000);
});

test("capTools replaces a schema over 8,000 characters and keeps one at the limit", () => {
  const big = { type: "object", properties: { p: { type: "string", description: "y".repeat(9000) } } };
  const [t] = capTools([tool("a", { inputSchema: big })]);
  assert.deepEqual(t.inputSchema, { type: "object", additionalProperties: true });
  const base = { type: "object", properties: { p: { type: "string", description: "" } } };
  const pad = 8000 - JSON.stringify(base).length;
  const exact = { type: "object", properties: { p: { type: "string", description: "z".repeat(pad) } } };
  assert.equal(JSON.stringify(exact).length, 8000);
  assert.equal(capTools([tool("a", { inputSchema: exact })])[0].inputSchema, exact);
});

test("capTools stops when the 44,000-character total would be exceeded", () => {
  const mk = (name) => tool(name, { description: "d".repeat(2000), inputSchema: { type: "object", properties: { p: { type: "string", description: "s".repeat(7000) } } } });
  const capped = capTools(Array.from({ length: 10 }, (_, i) => mk(`t${i}`)));
  const total = capped.reduce((n, t) => n + t.name.length + t.description.length + JSON.stringify(t.inputSchema).length, 0);
  assert.ok(capped.length > 0 && capped.length < 10);
  assert.ok(total <= 44000);
});

test("capTools skips nameless and repeated tools, defaults missing schema, keeps extra fields", () => {
  const capped = capTools([null, { description: "no name" }, tool("a"), tool("a"), { name: "b", annotations: { readOnlyHint: true }, frameId: 3 }]);
  assert.deepEqual(capped.map((t) => t.name), ["a", "b"]);
  assert.deepEqual(capped[1].inputSchema, { type: "object", properties: {} });
  assert.equal(capped[1].frameId, 3);
  assert.deepEqual(capTools(undefined), []);
});

test("toOpenAITools uses name by default and a custom nameOf", () => {
  const t = tool("search");
  assert.deepEqual(toOpenAITools([t]), [{
    type: "function", function: { name: "search", description: "desc search", parameters: t.inputSchema },
  }]);
  const custom = toOpenAITools([{ ...t, frameId: 2 }], { nameOf: (x) => encodeToolName(x.frameId, x.name) });
  assert.equal(custom[0].function.name, "_2_search");
});

test("toGeminiDeclarations maps names and drops unsupported keywords", () => {
  const t = tool("search", {
    inputSchema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      type: "object", additionalProperties: false, required: ["q", "ghost"],
      properties: {
        q: { type: "string", format: "uri", minLength: 1 },
        n: { type: ["integer", "null"], minimum: 1 },
        mode: { type: "string", enum: ["a", "b"] },
        tags: { type: "array", items: { type: "string" }, maxItems: 3 },
      },
    },
  });
  const [d] = toGeminiDeclarations([{ ...t, frameId: 1 }], { nameOf: (x) => encodeToolName(x.frameId, x.name) });
  assert.equal(d.name, "_1_search");
  assert.deepEqual(d.parameters, {
    type: "object",
    required: ["q"],
    properties: {
      q: { type: "string" },
      n: { type: "integer", nullable: true, minimum: 1 },
      mode: { type: "string", enum: ["a", "b"] },
      tags: { type: "array", items: { type: "string" }, maxItems: "3" },
    },
  });
});

test("toGeminiDeclarations omits parameters for tools without properties", () => {
  const [d] = toGeminiDeclarations([{ name: "ping", description: "p", inputSchema: { type: "object", properties: {} } }]);
  assert.equal("parameters" in d, false);
  assert.deepEqual(toGeminiSchema(undefined), { type: "string" });
});

test("encodeToolName and decodeToolName round trip", () => {
  assert.equal(encodeToolName(0, "get_page_info"), "_0_get_page_info");
  assert.deepEqual(decodeToolName("_12_do_it"), { frameId: 12, name: "do_it" });
  assert.deepEqual(decodeToolName(encodeToolName(3, "_x_y")), { frameId: 3, name: "_x_y" });
  assert.equal(decodeToolName("builtin_tavily_search"), null);
  assert.equal(decodeToolName("_a_b"), null);
});

test("generateTemplateFromSchema builds example arguments", () => {
  const schema = {
    type: "object",
    properties: {
      title: { type: "string" },
      count: { type: "integer", minimum: 2 },
      flag: { type: "boolean" },
      mode: { type: "string", enum: ["fast", "slow"] },
      note: { type: "string", default: "hi" },
      list: { type: "array", items: { type: "number" } },
      nested: { type: "object", properties: { a: { type: ["string", "null"] } } },
    },
  };
  assert.deepEqual(generateTemplateFromSchema(schema), {
    title: "", count: 2, flag: false, mode: "fast", note: "hi", list: [0], nested: { a: "" },
  });
  assert.deepEqual(generateTemplateFromSchema(undefined), {});
  assert.deepEqual(generateTemplateFromSchema({ type: "object" }), {});
});

test("capTools keeps same-named tools from different frames when nameOf tells them apart", () => {
  const a = { ...tool("click"), frameId: 0 };
  const b = { ...tool("click"), frameId: 1 };
  const nameOf = (t) => encodeToolName(t.frameId, t.name);
  const capped = capTools([a, b], { nameOf });
  assert.equal(capped.length, 2);
  assert.equal(originalTool(capped[1]), b);
  assert.equal(capTools([a, b]).length, 1);
});

test("capTools lowers its limits when asked, and never raises them", () => {
  const many = Array.from({ length: 30 }, (_, i) => tool(`t${i}`));
  assert.equal(capTools(many, { maxTools: 5 }).length, 5);
  assert.equal(capTools(many, { maxTools: 0 }).length, 0);
  assert.equal(capTools(many, { maxTools: 99 }).length, 23, "the global limit still holds");
  assert.equal(capTools(many, { maxTools: undefined }).length, 23);
  assert.equal(capTools(many, { maxTools: NaN }).length, 23);
  const size = (t) => t.name.length + t.description.length + JSON.stringify(t.inputSchema).length;
  const sample = capTools([tool("t0")])[0];
  const capped = capTools(many, { maxTotalChars: size(sample) * 3 + 2 });
  assert.equal(capped.length, 3);
  assert.equal(capTools(many, { maxTotalChars: 10_000_000 }).length, 23);
  assert.equal(capTools(many, { maxTotalChars: 1 }).length, 0);
});

test("capTools with a lower limit keeps the first tools and still resolves each copy to the original", () => {
  const originals = Array.from({ length: 8 }, (_, i) => tool(`t${i}`));
  const capped = capTools(originals, { maxTools: 3 });
  assert.deepEqual(capped.map((t) => t.name), ["t0", "t1", "t2"]);
  capped.forEach((copy, i) => assert.equal(originalTool(copy), originals[i]));
});
