// Talks to the content script in each frame of a tab. `api` supplies the chrome calls, so this runs in Node too.
//   api.getAllFrames(tabId) -> [{ frameId, url }]   (see `makeFrameApi`)
//   api.sendMessage(tabId, frameId, message) -> reply from that frame's content script

import { CONTENT_TARGET } from "./bridge.js";
import { sanitizeTool } from "../shared/webmcp/index.js";

/**
 * Runs in every frame of the tab, through `chrome.scripting.executeScript`. It only reads the frame's address.
 * Each result carries the `frameId` of the frame it ran in, which is how the agent learns which frames exist
 * without the `webNavigation` permission (whose install warning reads "Read your browsing history").
 */
export const FRAME_PROBE = () => location.href;

/**
 * Builds the `api` object the functions below expect, from the extension's `chrome` object.
 * A tab that does not allow extensions (such as a chrome:// page) gives no frames instead of an error.
 */
export function makeFrameApi(chromeApi) {
  return {
    async getAllFrames(tabId) {
      try {
        const results = await chromeApi.scripting.executeScript({ target: { tabId, allFrames: true }, func: FRAME_PROBE });
        return (Array.isArray(results) ? results : [])
          .filter((r) => Number.isInteger(r?.frameId))
          .map((r) => ({ frameId: r.frameId, url: typeof r.result === "string" ? r.result : "" }));
      } catch {
        return [];
      }
    },
    sendMessage: (tabId, frameId, message) => chromeApi.tabs.sendMessage(tabId, message, { frameId }),
  };
}

export const MAX_FRAMES = 50;
export const MAX_TOOLS_PER_FRAME = 100;

function withTimeout(promise, ms, what) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000} s.`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function frameList(api, tabId) {
  const frames = (await api.getAllFrames(tabId)) ?? [];
  return frames.filter((f) => Number.isInteger(f?.frameId)).slice(0, MAX_FRAMES);
}

/**
 * Lists the tools in every frame. Each tool gets the real `frameId` of the frame that answered and
 * that frame's real `origin`. Anything a page says about its own frame or origin is overwritten.
 * Frames that do not answer are skipped.
 */
export async function listFrameTools({ api, tabId, timeoutMs = 10000 }) {
  const frames = await frameList(api, tabId);
  const answers = await Promise.all(frames.map(async (frame) => {
    try {
      const reply = await withTimeout(api.sendMessage(tabId, frame.frameId, { target: CONTENT_TARGET, op: "list" }), timeoutMs, "Listing tools");
      if (!reply?.ok || typeof reply.origin !== "string") return null;
      const tools = (Array.isArray(reply.tools) ? reply.tools : [])
        .slice(0, MAX_TOOLS_PER_FRAME)
        .map((t) => sanitizeTool({ ...t, frameId: frame.frameId }))
        .filter(Boolean)
        .map((t) => ({ ...t, origin: reply.origin }));
      return { frameId: frame.frameId, origin: reply.origin, url: frame.url, tools, unavailable: reply.unavailable };
    } catch {
      return null;
    }
  }));
  return answers.filter(Boolean);
}

/** Map of frameId -> current origin, read from each frame's own content script. */
export async function frameOrigins({ api, tabId, timeoutMs = 3000 }) {
  const frames = await frameList(api, tabId);
  const map = new Map();
  await Promise.all(frames.map(async (frame) => {
    try {
      const reply = await withTimeout(api.sendMessage(tabId, frame.frameId, { target: CONTENT_TARGET, op: "origin" }), timeoutMs, "Reading the frame origin");
      if (reply?.ok && typeof reply.origin === "string") map.set(frame.frameId, reply.origin);
    } catch {
      // a frame that does not answer is treated as gone
    }
  }));
  return map;
}

/** Runs a page tool in one frame. Throws with the page's message on failure. */
export async function executeInFrame({ api, tabId, tool, args, expectReadOnly = false, timeoutMs = 25000 }) {
  const reply = await withTimeout(
    api.sendMessage(tabId, tool.frameId, {
      target: CONTENT_TARGET, op: "execute", name: tool.name, args: args ?? {}, expectReadOnly, expectedOrigin: tool.origin,
    }),
    timeoutMs,
    "Running the tool",
  );
  if (!reply) throw new Error("The frame did not answer.");
  if (!reply.ok) throw new Error(reply.error || "The tool failed.");
  return reply.result;
}
