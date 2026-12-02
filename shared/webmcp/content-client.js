// Runs in the extension's content script. Talks to the page runtime through window.postMessage.
// No extension APIs here: `sendToBackground` is supplied by the app.

import {
  CHANNEL, DIRECTIONS, MESSAGE_TYPES, capPageResult, createEnvelope, isEnvelope, sanitizeTool, targetOriginFor,
} from "./protocol.js";

export const LIST_TIMEOUT_MS = 8000;
export const EXECUTE_TIMEOUT_MS = 20000;

/**
 * @param {object} options
 * @param {Window} options.window
 * @param {string} [options.channel]
 * @param {number} [options.timeoutMs] list timeout, default 8,000
 * @param {number} [options.executeTimeoutMs] execute timeout, default 20,000
 * @param {(message: object) => void} [options.sendToBackground] receives TOOLS_CHANGED envelopes
 */
export function createContentClient({
  window, channel = CHANNEL, timeoutMs = LIST_TIMEOUT_MS, executeTimeoutMs = EXECUTE_TIMEOUT_MS, sendToBackground,
} = {}) {
  if (!window) throw new Error("createContentClient requires a window.");

  const pending = new Map(); // id -> { resolve, reject, timer }
  let counter = 0;
  let destroyed = false;

  function onMessage(event) {
    if (event.source !== window) return;
    if (!isEnvelope(event.data, { channel, direction: DIRECTIONS.TO_CONTENT })) return;
    const message = event.data;
    if (message.type === MESSAGE_TYPES.TOOLS_CHANGED) {
      try {
        sendToBackground?.(createEnvelope({ channel, type: MESSAGE_TYPES.TOOLS_CHANGED }));
      } catch {
        // a failing transport must not break the client
      }
      return;
    }
    if (message.type !== MESSAGE_TYPES.RESPONSE) return;
    const entry = pending.get(message.id);
    if (!entry) return; // unknown or already settled
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.ok) entry.resolve(message.payload);
    else entry.reject(new Error(typeof message.error === "string" && message.error ? message.error : "WebMCP request failed."));
  }

  window.addEventListener("message", onMessage);

  function request(type, payload, limitMs, what) {
    if (destroyed) return Promise.reject(new Error("WebMCP client was destroyed."));
    const id = `${++counter}-${Math.random().toString(36).slice(2, 10)}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`WebMCP ${what} request timed out after ${limitMs / 1000} s.`));
      }, limitMs);
      pending.set(id, { resolve, reject, timer });
      try {
        window.postMessage(createEnvelope({ channel, type, id, payload }), targetOriginFor(window));
      } catch (err) {
        pending.delete(id);
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  /** Resolves to a list of tools, or `{ error }` when the page has no WebMCP. Rejects on timeout. */
  async function listTools({ fromOrigins } = {}) {
    const result = await request(MESSAGE_TYPES.LIST_TOOLS, fromOrigins ? { fromOrigins } : {}, timeoutMs, "list");
    if (Array.isArray(result)) return result.map(sanitizeTool).filter(Boolean);
    if (result && typeof result === "object" && typeof result.error === "string") return { error: result.error };
    return { error: "The page returned an unexpected tool list." };
  }

  /** Runs one tool in the page. `frameId` picks between same-named tools in different frames. */
  function executeTool(name, args, { expectReadOnly = false, frameId = 0, fromOrigins } = {}) {
    const payload = { name, args: args ?? {}, expectReadOnly: expectReadOnly === true, frameId };
    if (fromOrigins) payload.fromOrigins = fromOrigins;
    // the page controls the result: one too large is cut here, before it leaves the content script
    return request(MESSAGE_TYPES.EXECUTE_TOOL, payload, executeTimeoutMs, "execute").then(capPageResult);
  }

  /** Removes the listener, clears timers, and rejects every pending request. */
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    window.removeEventListener("message", onMessage);
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error("WebMCP client was destroyed."));
      pending.delete(id);
    }
  }

  return { listTools, executeTool, destroy };
}
