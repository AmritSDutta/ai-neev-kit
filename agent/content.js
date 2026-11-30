// Isolated-world content script: a thin wrapper over shared/webmcp with the chrome transport.

import { createContentClient } from "../shared/webmcp/index.js";
import { CONTENT_TARGET, createBridgeHandler } from "./bridge.js";

const FLAG = Symbol.for("ai-neev-kit.agent.content");

function frameOrigin() {
  const origin = window.location.origin;
  return origin && origin !== "null" ? origin : window.origin || "null";
}

if (!window[FLAG]) {
  window[FLAG] = true;

  const client = createContentClient({
    window,
    sendToBackground: () => {
      try {
        chrome.runtime.sendMessage({ type: "WEBMCP_TOOLS_CHANGED" }).catch(() => {});
      } catch {
        // the extension may have been reloaded
      }
    },
  });
  const handle = createBridgeHandler({ client, getOrigin: frameOrigin });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || message?.target !== CONTENT_TARGET) return false;
    handle(message).then(sendResponse);
    return true;
  });
}
