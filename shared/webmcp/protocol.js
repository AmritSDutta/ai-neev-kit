// Message shapes shared by the page runtime (page side) and the content client (extension side).
// Pure data: no extension APIs and no DOM access.

export const CHANNEL = "ai-neev-kit/webmcp";

export const DIRECTIONS = Object.freeze({ TO_PAGE: "to-page", TO_CONTENT: "to-content" });

export const MESSAGE_TYPES = Object.freeze({
  LIST_TOOLS: "LIST_TOOLS",
  EXECUTE_TOOL: "EXECUTE_TOOL",
  RESPONSE: "RESPONSE",
  TOOLS_CHANGED: "TOOLS_CHANGED",
});

const TYPE_DIRECTION = {
  [MESSAGE_TYPES.LIST_TOOLS]: DIRECTIONS.TO_PAGE,
  [MESSAGE_TYPES.EXECUTE_TOOL]: DIRECTIONS.TO_PAGE,
  [MESSAGE_TYPES.RESPONSE]: DIRECTIONS.TO_CONTENT,
  [MESSAGE_TYPES.TOOLS_CHANGED]: DIRECTIONS.TO_CONTENT,
};

export const TOOL_NAME_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;
export const MAX_DESCRIPTION_CHARS = 2000;

/**
 * Builds a message. Requests (`LIST_TOOLS`, `EXECUTE_TOOL`) go to the page and carry an `id`.
 * Responses and `TOOLS_CHANGED` go to the content side. The direction follows from the type.
 */
export function createEnvelope({ type, id, payload, ok, error, channel = CHANNEL }) {
  const direction = TYPE_DIRECTION[type];
  if (!direction) throw new Error(`Unknown WebMCP message type: ${type}`);
  const envelope = { channel, direction, type };
  if (id !== undefined) envelope.id = id;
  if (payload !== undefined) envelope.payload = payload;
  if (type === MESSAGE_TYPES.RESPONSE) {
    envelope.ok = ok === true;
    if (error !== undefined) envelope.error = String(error);
  }
  return envelope;
}

/** True for a well-formed message on `channel`. Pass `direction` to also require it. */
export function isEnvelope(value, { channel = CHANNEL, direction } = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (value.channel !== channel) return false;
  if (TYPE_DIRECTION[value.type] !== value.direction) return false;
  if (direction && value.direction !== direction) return false;
  if (value.type !== MESSAGE_TYPES.TOOLS_CHANGED && (typeof value.id !== "string" || !value.id)) return false;
  return true;
}

function toPlainJson(value, fallback) {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? fallback : JSON.parse(text);
  } catch {
    return fallback;
  }
}

/** Converts any value to plain JSON data that is safe to post. Unserializable values become `null`. */
export function toPlain(value) {
  return toPlainJson(value, null);
}

/**
 * Reduces a tool to plain, whitelisted data, or returns `null` when it is not usable.
 * Keeps `name`, `description`, `inputSchema`, `annotations` (two booleans, true only when the source
 * value is exactly `true`), and `frameId`. Functions, DOM nodes, and other fields never pass through.
 */
export function sanitizeTool(tool) {
  if (!tool || typeof tool !== "object") return null;
  const name = tool.name;
  if (typeof name !== "string" || !TOOL_NAME_PATTERN.test(name)) return null;
  const schema = toPlainJson(tool.inputSchema, null);
  const frameId = Number.isInteger(tool.frameId) && tool.frameId >= 0 ? tool.frameId : 0;
  const annotations = tool.annotations && typeof tool.annotations === "object" ? tool.annotations : {};
  return {
    name,
    description: typeof tool.description === "string" ? tool.description.slice(0, MAX_DESCRIPTION_CHARS) : "",
    inputSchema: schema && typeof schema === "object" && !Array.isArray(schema) ? schema : { type: "object", properties: {} },
    annotations: {
      readOnlyHint: annotations.readOnlyHint === true,
      consequentialHint: annotations.consequentialHint === true,
    },
    frameId,
  };
}

/** What a frame with no named origin (a sandboxed frame, for example) reports. Many frames can share it. */
export const OPAQUE_ORIGIN = "null";

/** The `targetOrigin` to use when posting to `window`. Opaque origins fall back to `*`. */
export function targetOriginFor(win) {
  const origin = win?.location?.origin;
  return typeof origin === "string" && origin && origin !== "null" ? origin : "*";
}
