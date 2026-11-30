// guardedExecute: the safety path for every page tool the model asks to run.
// All chrome-dependent work arrives as arguments, so this runs in Node.

import { isReadOnly } from "../shared/webmcp/index.js";

export const APPROVAL_TIMEOUT_MS = 60000;
export const APPROVAL_CHOICES = Object.freeze({ ONCE: "once", ALWAYS: "always", DENY: "deny" });

const NOT_READ_ONLY = /not read-only/i;

/**
 * @param {object} deps
 * @param {{ token: number, allowedOrigins: Set<string> }} deps.session the current tab's state
 * @param {() => object} deps.getSettings latest settings (reads `includeCrossOriginTools`)
 * @param {() => Promise<Map<number, string>>} deps.refreshFrames frameId -> current origin, read from the frames
 * @param {(tool: object, args: object, options: { expectReadOnly: boolean }) => Promise<any>} deps.execute runs the tool in its frame; it must check `tool.origin` again just before running
 * @param {(request: { tool: object, origin: string, args: object, signal: AbortSignal }) => Promise<"once" | "always" | "deny">} deps.requestApproval
 * @param {number} [deps.timeoutMs] defaults to 60,000
 */
export function createGuard({ session, getSettings, refreshFrames, execute, requestApproval, timeoutMs = APPROVAL_TIMEOUT_MS }) {
  async function askUser(request) {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ choice: APPROVAL_CHOICES.DENY, timedOut: true });
      }, timeoutMs);
    });
    const answer = Promise.resolve(requestApproval({ ...request, signal: controller.signal })).then(
      (choice) => ({ choice }),
      () => ({ choice: APPROVAL_CHOICES.DENY }),
    );
    try {
      return await Promise.race([answer, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Runs `tool` with `args` for the model. Throws an Error whose message goes back to the model. */
  async function guardedExecute(tool, args = {}) {
    const token = session.token;

    // 1. Refresh frame origins before any approval.
    const frames = await refreshFrames();
    const origin = frames.get(tool.frameId);
    if (origin === undefined) throw new Error("The frame that provides this tool is no longer available.");
    if (origin !== tool.origin) throw new Error("The frame origin changed since the tools were listed. Refresh and try again.");

    // 2. Cross-origin tools are refused unless the setting is on.
    const top = frames.get(0);
    if (origin !== top && getSettings().includeCrossOriginTools !== true) {
      throw new Error("Tools from cross-origin frames are turned off. Enable them in Settings to use this tool.");
    }

    // 3. Read-only tools run at once, but the page runtime must confirm the real annotations.
    if (isReadOnly(tool)) {
      try {
        return await execute(tool, args, { expectReadOnly: true });
      } catch (err) {
        if (!NOT_READ_ONLY.test(String(err?.message))) throw err;
        // The page changed the tool since it was listed. Treat it as mutating and ask.
      }
    }

    // 4. Mutating tools need approval, unless this origin was allowed earlier in this tab.
    if (!session.allowedOrigins.has(origin)) {
      const { choice, timedOut } = await askUser({ tool, origin, args });
      if (choice !== APPROVAL_CHOICES.ONCE && choice !== APPROVAL_CHOICES.ALWAYS) {
        throw new Error(timedOut ? "No approval within 60 seconds. The call was denied." : "The user denied this tool call.");
      }
      if (session.token !== token) throw new Error("The active tab changed while waiting for approval. Aborted.");
      if (choice === APPROVAL_CHOICES.ALWAYS) session.allowedOrigins.add(origin);
    }

    // 5. After approval, check that the target frame is still the one that was approved.
    const after = await refreshFrames();
    if (after.get(tool.frameId) !== origin) throw new Error("The frame origin changed after approval. Aborted.");
    if (session.token !== token) throw new Error("The active tab changed. Aborted.");
    return execute(tool, args, { expectReadOnly: false });
  }

  return { guardedExecute };
}
