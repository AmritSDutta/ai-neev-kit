// Runs in the page (MAIN world). Adapts document.modelContext and answers requests from the content client.
// No extension APIs here: the app supplies the transport.

import {
  CHANNEL, DIRECTIONS, MESSAGE_TYPES, createEnvelope, isEnvelope, targetOriginFor, toPlain,
} from "./protocol.js";
import { normalizeTool, isReadOnly } from "./tool-model.js";

export const NO_MODEL_CONTEXT = "WebMCP is not available on this page: no modelContext was found. The page may not use WebMCP, or this Chrome does not offer it yet. WebMCP is a preview that needs Chrome 146 or later with the #enable-webmcp-testing flag.";

/**
 * @param {object} options
 * @param {Window} options.window
 * @param {Document} [options.document]
 * @param {string} [options.channel]
 * @param {(toolWindow: Window) => number} [options.resolveFrameId] frameId for a tool that lives in another window. Default: 0.
 */
export function createPageRuntime({ window, document, channel = CHANNEL, resolveFrameId = () => 0 } = {}) {
  if (!window) throw new Error("createPageRuntime requires a window.");

  const getContext = () => document?.modelContext || window.navigator?.modelContext || window.modelContext || null;

  // Chrome 160 renamed a tool's `window` to `source`. Read the new name first, then the old one.
  function frameIdOf(rawTool) {
    const toolWindow = rawTool.source ?? rawTool.window;
    if (!toolWindow || toolWindow === window) return 0;
    const id = resolveFrameId(toolWindow);
    return Number.isInteger(id) && id >= 0 ? id : null;
  }

  async function readTools(fromOrigins) {
    const mc = getContext();
    if (!mc || typeof mc.getTools !== "function") throw new Error(NO_MODEL_CONTEXT);
    const raw = await mc.getTools(fromOrigins ? { fromOrigins } : undefined);
    if (!Array.isArray(raw)) throw new Error("modelContext.getTools() did not return an array.");
    const entries = [];
    for (const rawTool of raw) {
      if (!rawTool || typeof rawTool !== "object") continue;
      const frameId = frameIdOf(rawTool);
      if (frameId === null) continue; // frame could not be identified: do not guess
      const tool = normalizeTool(rawTool, { frameId });
      if (tool) entries.push({ raw: rawTool, tool, mc });
    }
    return entries;
  }

  /** Normalized tools, or `{ error }` when they cannot be read. Same-origin tools unless `fromOrigins` is given. */
  async function listTools({ fromOrigins } = {}) {
    ensureBound();
    try {
      return (await readTools(fromOrigins)).map((e) => e.tool);
    } catch (err) {
      return { error: String(err?.message || err) };
    }
  }

  /**
   * Runs a tool. The real tool is read again from `getTools()` and its annotations are checked now.
   * With `expectReadOnly`, it throws unless the real tool is read-only. `frameId` picks between
   * same-named tools in different frames.
   */
  async function executeTool(name, args, { expectReadOnly = false, frameId = 0, fromOrigins } = {}) {
    if (typeof name !== "string" || !name) throw new Error("Tool name is required.");
    if (args === undefined || args === null) args = {};
    if (typeof args !== "object" || Array.isArray(args)) throw new Error("Tool arguments must be an object.");
    const entry = (await readTools(fromOrigins)).find((e) => e.tool.name === name && e.tool.frameId === frameId);
    if (!entry) throw new Error(`Tool "${name}" was not found.`);
    if (expectReadOnly && !isReadOnly(entry.tool)) {
      throw new Error(`Tool "${name}" is not read-only. Refusing to run it without approval.`);
    }
    // A tool from the older shape carries its own execute function. Chrome's Tool interface has none:
    // modelContext.executeTool takes the Tool object itself, and only one from the getTools() call that was just read.
    let result;
    if (typeof entry.raw.execute === "function") result = await entry.raw.execute(args);
    else if (typeof entry.mc?.executeTool === "function") result = await entry.mc.executeTool(entry.raw, args);
    else throw new Error(`Tool "${name}" cannot be executed: the page gave no way to run it.`);
    return toPlain(result);
  }

  /* ---- tool change events ---- */

  const subscribers = new Set();
  let binding = null; // { mc, unbind }

  function notify(event) {
    if (event && typeof event === "object") {
      if (seenEvents.has(event)) return; // ontoolchange and addEventListener can both see one event
      seenEvents.add(event);
    }
    for (const cb of [...subscribers]) {
      try {
        cb();
      } catch {
        // one failing subscriber must not stop the others
      }
    }
  }
  const seenEvents = new WeakSet();

  function bind(mc) {
    const undo = [];
    try {
      if ("ontoolchange" in mc) {
        const previous = mc.ontoolchange;
        const handler = function (event) {
          if (typeof previous === "function") {
            try {
              previous.call(this, event);
            } catch {
              // the page's own handler must not break ours
            }
          }
          notify(event);
        };
        mc.ontoolchange = handler;
        undo.push(() => {
          if (mc.ontoolchange === handler) mc.ontoolchange = previous;
        });
      }
    } catch {
      // read-only property: ignore
    }
    try {
      if (typeof mc.addEventListener === "function") {
        const listener = (event) => notify(event);
        mc.addEventListener("toolchange", listener);
        undo.push(() => mc.removeEventListener?.("toolchange", listener));
      }
    } catch {
      // ignore
    }
    return () => undo.forEach((fn) => fn());
  }

  function ensureBound() {
    if (!subscribers.size) return;
    const mc = getContext();
    if (binding && binding.mc === mc) return;
    binding?.unbind();
    binding = mc && typeof mc === "object" ? { mc, unbind: bind(mc) } : null;
  }

  /** Calls `callback()` when the page changes its tools. Returns an unsubscribe function. */
  function onToolChange(callback) {
    subscribers.add(callback);
    ensureBound();
    return () => {
      subscribers.delete(callback);
      if (!subscribers.size && binding) {
        binding.unbind();
        binding = null;
      }
    };
  }

  /* ---- bridge to the content client ---- */

  function post(envelope) {
    window.postMessage(envelope, targetOriginFor(window));
  }

  async function handleRequest(envelope) {
    const { id, type, payload } = envelope;
    try {
      let result;
      if (type === MESSAGE_TYPES.LIST_TOOLS) {
        result = await listTools({ fromOrigins: payload?.fromOrigins });
      } else if (type === MESSAGE_TYPES.EXECUTE_TOOL) {
        result = await executeTool(payload?.name, payload?.args, {
          expectReadOnly: payload?.expectReadOnly === true,
          frameId: Number.isInteger(payload?.frameId) ? payload.frameId : 0,
          fromOrigins: payload?.fromOrigins,
        });
      } else {
        return;
      }
      post(createEnvelope({ channel, type: MESSAGE_TYPES.RESPONSE, id, ok: true, payload: result }));
    } catch (err) {
      post(createEnvelope({ channel, type: MESSAGE_TYPES.RESPONSE, id, ok: false, error: err?.message || err }));
    }
  }

  /** Starts answering requests. Returns an uninstall function. */
  function install() {
    const listener = (event) => {
      if (event.source !== window) return;
      if (!isEnvelope(event.data, { channel, direction: DIRECTIONS.TO_PAGE })) return;
      handleRequest(event.data);
    };
    window.addEventListener("message", listener);
    const off = onToolChange(() => post(createEnvelope({ channel, type: MESSAGE_TYPES.TOOLS_CHANGED })));
    return () => {
      window.removeEventListener("message", listener);
      off();
    };
  }

  return { install, listTools, executeTool, onToolChange };
}
