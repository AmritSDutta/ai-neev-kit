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

/** Why a tab could not be scanned. The messages are fixed text and never include the error's own text. */
export const SCAN_MESSAGES = {
  accessNotGranted: "Click the extension icon to grant page access.",
  restricted: "This page does not allow extensions.",
  loading: "The page has not finished loading. Try Refresh in a moment.",
  error: "Could not scan this tab.",
};

/** Thrown by `getAllFrames` when the scan fails. `category` is a key of `SCAN_MESSAGES`. */
export class FrameScanError extends Error {
  constructor(category) {
    super(SCAN_MESSAGES[category] ?? SCAN_MESSAGES.error);
    this.name = "FrameScanError";
    this.category = SCAN_MESSAGES[category] ? category : "error";
  }
}

/** Sorts an `executeScript` failure into one category. Pages Chrome never lets an extension touch come first. */
export function classifyScanError(err) {
  const text = String(err?.message ?? err ?? "");
  if (/chrome:\/\/|chrome-extension:\/\/|chrome-error:|devtools:\/\/|extensions gallery|web store|cannot be scripted/i.test(text)) return "restricted";
  if (/must request permission|cannot access contents of (the page|url)|activeTab/i.test(text)) return "accessNotGranted";
  if (/loading|was removed|no frame with id|frame.*(not|no longer) (exist|available)|error page|no tab with id/i.test(text)) return "loading";
  return "error";
}

/**
 * Builds the `api` object the functions below expect, from the extension's `chrome` object.
 * `getAllFrames` throws a `FrameScanError` when the scan fails, so a missing grant, a restricted page
 * (such as chrome://), a page still loading, and an unexpected error stay distinguishable.
 */
export function makeFrameApi(chromeApi) {
  return {
    async getAllFrames(tabId) {
      let results;
      try {
        results = await chromeApi.scripting.executeScript({ target: { tabId, allFrames: true }, func: FRAME_PROBE });
      } catch (err) {
        throw new FrameScanError(classifyScanError(err));
      }
      return (Array.isArray(results) ? results : [])
        .filter((r) => Number.isInteger(r?.frameId))
        .map((r) => ({ frameId: r.frameId, url: typeof r.result === "string" ? r.result : "" }));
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
 * Frames that do not answer are skipped. Throws a `FrameScanError` when the tab cannot be scanned at all.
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
  let frames;
  try {
    frames = await frameList(api, tabId);
  } catch (err) {
    if (err instanceof FrameScanError) return new Map(); // an unscannable tab has no frames to compare
    throw err;
  }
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
