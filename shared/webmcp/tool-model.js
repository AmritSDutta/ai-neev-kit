// Normalizes a page-registered tool and decides whether it is read-only.

import { sanitizeTool } from "./protocol.js";

/**
 * Turns a raw page tool into `{ name, description, inputSchema, annotations, frameId }`, or `null`
 * when it is unusable. An annotation is `true` only when the page value is exactly `true`.
 */
export function normalizeTool(raw, { frameId = 0 } = {}) {
  if (!raw || typeof raw !== "object") return null;
  return sanitizeTool({
    name: raw.name,
    description: raw.description,
    inputSchema: raw.inputSchema,
    annotations: raw.annotations,
    frameId,
  });
}

/** `readOnlyHint === true && consequentialHint !== true`. Works on raw or normalized tools. */
export function isReadOnly(tool) {
  const a = tool?.annotations;
  return Boolean(a) && a.readOnlyHint === true && a.consequentialHint !== true;
}

/** Returns the tool when it is read-only. Throws otherwise. */
export function verifyReadOnly(tool) {
  if (!isReadOnly(tool)) throw new Error(`Tool "${tool?.name}" is not read-only.`);
  return tool;
}
