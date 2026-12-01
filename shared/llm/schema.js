// Tool declaration helpers: caps, provider conversions, frame-prefixed names, templates.

/**
 * Two separate budgets for the tools sent to the model: page tools (from WebMCP pages) and the app's built-in tools
 * (page read, dictionary, math, web search, decision). Neither can use the other's room. The global limits below are
 * the two budgets added together, so they never cut a list that fits both budgets.
 */
export const TOOL_BUDGETS = Object.freeze({
  page: Object.freeze({ maxTools: 15, maxTotalChars: 32000 }),
  builtin: Object.freeze({ maxTools: 8, maxTotalChars: 12000 }),
});

export const TOOL_LIMITS = Object.freeze({
  maxTools: TOOL_BUDGETS.page.maxTools + TOOL_BUDGETS.builtin.maxTools,
  maxDescriptionChars: 2000,
  maxSchemaChars: 8000,
  maxTotalChars: TOOL_BUDGETS.page.maxTotalChars + TOOL_BUDGETS.builtin.maxTotalChars,
});

const EMPTY_SCHEMA = Object.freeze({ type: "object", properties: {} });

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function jsonLength(value) {
  try {
    return JSON.stringify(value).length;
  } catch {
    return Infinity;
  }
}

const originals = new WeakMap();

/** The tool object that was passed to `capTools` for this capped copy. */
export function originalTool(capped) {
  return originals.get(capped) ?? capped;
}

/**
 * Applies the declaration caps (C11). Input order is priority order.
 * - at most TOOL_LIMITS.maxTools tools (23: the page and built-in budgets together)
 * - descriptions cut to 2,000 characters
 * - a schema over 8,000 characters is replaced by an open object schema
 * - the sum of name + description + schema stays within TOOL_LIMITS.maxTotalChars (44,000); the first tool
 *   that would exceed it, and every tool after it, is dropped
 * Tools without a string name and repeated names (as given by `nameOf`) are skipped, so the same
 * tool name in two frames is kept when `nameOf` tells them apart.
 * Each result is a copy; `originalTool(copy)` returns the object that was passed in.
 * `maxTools` and `maxTotalChars` (optional) lower the tool-count and total-size limits for this call. They cannot raise them.
 */
export function capTools(tools, { nameOf = (t) => t.name, maxTools, maxTotalChars } = {}) {
  // Callers may ask for less than the global limits, never for more.
  const toolLimit = Math.min(TOOL_LIMITS.maxTools, Number.isFinite(maxTools) ? Math.max(0, Math.floor(maxTools)) : TOOL_LIMITS.maxTools);
  const charLimit = Math.min(TOOL_LIMITS.maxTotalChars, Number.isFinite(maxTotalChars) ? Math.max(0, Math.floor(maxTotalChars)) : TOOL_LIMITS.maxTotalChars);
  const out = [];
  const seen = new Set();
  let total = 0;
  for (const tool of Array.isArray(tools) ? tools : []) {
    if (out.length >= toolLimit) break;
    if (!tool || typeof tool.name !== "string" || !tool.name) continue;
    const key = nameOf(tool);
    if (typeof key !== "string" || !key || seen.has(key)) continue;
    const description = String(tool.description ?? "").slice(0, TOOL_LIMITS.maxDescriptionChars);
    let inputSchema = isPlainObject(tool.inputSchema) ? tool.inputSchema : EMPTY_SCHEMA;
    if (jsonLength(inputSchema) > TOOL_LIMITS.maxSchemaChars) {
      inputSchema = { type: "object", additionalProperties: true };
    }
    const size = tool.name.length + description.length + jsonLength(inputSchema);
    if (total + size > charLimit) break;
    total += size;
    seen.add(key);
    const copy = { ...tool, description, inputSchema };
    originals.set(copy, tool);
    out.push(copy);
  }
  return out;
}

const defaultNameOf = (tool) => tool.name;

export function toOpenAITools(tools, { nameOf = defaultNameOf } = {}) {
  return tools.map((tool) => ({
    type: "function",
    function: {
      name: nameOf(tool),
      description: tool.description ?? "",
      parameters: isPlainObject(tool.inputSchema) ? tool.inputSchema : EMPTY_SCHEMA,
    },
  }));
}

const GEMINI_TYPES = new Set(["string", "number", "integer", "boolean", "array", "object"]);

/** Reduces a JSON Schema to the subset Gemini function declarations accept. */
export function toGeminiSchema(schema) {
  if (!isPlainObject(schema)) return { type: "string" };
  const out = {};
  let type = schema.type;
  if (Array.isArray(type)) {
    if (type.includes("null")) out.nullable = true;
    type = type.find((t) => t !== "null");
  }
  if (typeof type !== "string" || !GEMINI_TYPES.has(type)) {
    type = isPlainObject(schema.properties) ? "object" : schema.items ? "array" : undefined;
  }
  if (type) out.type = type;
  if (schema.nullable === true) out.nullable = true;
  if (typeof schema.description === "string") out.description = schema.description;
  if (Array.isArray(schema.enum)) {
    const values = schema.enum.filter((v) => typeof v === "string");
    if (values.length) {
      out.enum = values;
      out.type = "string";
    }
  }
  for (const key of ["minimum", "maximum"]) {
    if (typeof schema[key] === "number") out[key] = schema[key];
  }
  for (const key of ["minItems", "maxItems"]) {
    if (typeof schema[key] === "number") out[key] = String(schema[key]);
  }
  if (isPlainObject(schema.properties)) {
    out.properties = {};
    for (const [name, child] of Object.entries(schema.properties)) out.properties[name] = toGeminiSchema(child);
    if (Array.isArray(schema.required)) {
      const required = schema.required.filter((name) => name in out.properties);
      if (required.length) out.required = required;
    }
  }
  if (schema.items) out.items = toGeminiSchema(schema.items);
  if (Array.isArray(schema.anyOf) && schema.anyOf.length) out.anyOf = schema.anyOf.map(toGeminiSchema);
  return out;
}

export function toGeminiDeclarations(tools, { nameOf = defaultNameOf } = {}) {
  return tools.map((tool) => {
    const declaration = { name: nameOf(tool), description: tool.description ?? "" };
    const parameters = toGeminiSchema(tool.inputSchema);
    // Gemini rejects an object schema with no properties.
    if (parameters.properties && Object.keys(parameters.properties).length) declaration.parameters = parameters;
    return declaration;
  });
}

/** `_<frameId>_<name>` */
export function encodeToolName(frameId, name) {
  return `_${frameId}_${name}`;
}

/** Returns `{ frameId, name }`, or `null` when the value is not frame-prefixed. */
export function decodeToolName(encoded) {
  const match = /^_(\d+)_(.+)$/s.exec(String(encoded));
  return match ? { frameId: Number(match[1]), name: match[2] } : null;
}

/** Builds an example arguments object from a JSON Schema, for manual invocation. */
export function generateTemplateFromSchema(schema, depth = 0) {
  if (!isPlainObject(schema) || depth > 6) return {};
  if ("default" in schema) return schema.default;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  let type = schema.type;
  if (Array.isArray(type)) type = type.find((t) => t !== "null");
  if (!type) type = isPlainObject(schema.properties) ? "object" : "string";
  switch (type) {
    case "object": {
      const out = {};
      for (const [key, child] of Object.entries(isPlainObject(schema.properties) ? schema.properties : {})) {
        out[key] = generateTemplateFromSchema(child, depth + 1);
      }
      return out;
    }
    case "array":
      return schema.items ? [generateTemplateFromSchema(schema.items, depth + 1)] : [];
    case "number":
    case "integer":
      return typeof schema.minimum === "number" ? schema.minimum : 0;
    case "boolean":
      return false;
    case "null":
      return null;
    default:
      return "";
  }
}
