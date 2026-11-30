// Content-script side of the agent bridge, as a pure function. content.js supplies the chrome transport.
// Messages come from the extension (sidebar or background). The reply tells the sender which frame answered.

export const CONTENT_TARGET = "ai-neev-kit/agent-content";

const fail = (error, code) => ({ ok: false, error, ...(code ? { code } : {}) });

/**
 * @param {object} options
 * @param {{ listTools(): Promise<any>, executeTool(name: string, args: object, options: object): Promise<any> }} options.client content client from shared/webmcp
 * @param {() => string} options.getOrigin the real origin of this frame (read from the document, not from the page's own claims)
 */
export function createBridgeHandler({ client, getOrigin }) {
  return async function handle(message) {
    if (!message || typeof message !== "object" || message.target !== CONTENT_TARGET) return null; // not for us
    try {
      switch (message.op) {
        case "origin":
          return { ok: true, origin: getOrigin() };
        case "list": {
          const tools = await client.listTools();
          if (Array.isArray(tools)) return { ok: true, origin: getOrigin(), tools };
          return { ok: true, origin: getOrigin(), tools: [], unavailable: String(tools?.error || "No tools.") };
        }
        case "execute": {
          if (typeof message.name !== "string" || !message.name) return fail("Tool name is required.");
          if (typeof message.expectedOrigin !== "string" || !message.expectedOrigin) return fail("expectedOrigin is required.");
          const args = message.args ?? {};
          if (typeof args !== "object" || Array.isArray(args)) return fail("Tool arguments must be an object.");
          // Last check before the page code runs: the frame must still be the one that was approved.
          if (getOrigin() !== message.expectedOrigin) return fail("The frame origin changed. Aborted.", "ORIGIN_CHANGED");
          const result = await client.executeTool(message.name, args, { expectReadOnly: message.expectReadOnly === true, frameId: 0 });
          return { ok: true, result };
        }
        default:
          return fail(`Unknown operation: ${String(message.op)}`);
      }
    } catch (err) {
      return fail(String(err?.message || err));
    }
  };
}
