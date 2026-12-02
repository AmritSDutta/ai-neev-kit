// State that belongs to one tab. Switching tabs clears all of it. Going to another site in the same tab clears the
// conversation and the "Always allow" grants, so the next site never gets what was said on the last one.

export const MAX_HISTORY_ENTRIES = 30;

export function createTabSession() {
  let tabId = null;
  let token = 0;
  const state = { history: [], allowedOrigins: new Set(), tools: [], topHost: null, topUrl: null, topOrigin: null };

  return {
    /** Makes `nextTabId` the current tab. Returns true, and clears everything, when the tab changed. */
    activate(nextTabId) {
      if (nextTabId === tabId) return false;
      tabId = nextTabId;
      token += 1;
      state.history = [];
      state.allowedOrigins = new Set();
      state.tools = [];
      state.topHost = null;
      state.topUrl = null;
      state.topOrigin = null;
      return true;
    },
    /**
     * Records the top frame's origin after a scan. Returns true, and clears the history and the "Always allow" grants,
     * when the tab moved to another origin. An unknown origin (a failed or empty scan) is not a change.
     */
    changeOrigin(origin) {
      if (typeof origin !== "string" || !origin) return false;
      const moved = state.topOrigin !== null && state.topOrigin !== origin;
      state.topOrigin = origin;
      if (moved) {
        state.history = [];
        state.allowedOrigins = new Set();
      }
      return moved;
    },
    get tabId() { return tabId; },
    /** Changes whenever the active tab changes, so a pending action can tell it is out of date. */
    get token() { return token; },
    get history() { return state.history; },
    get allowedOrigins() { return state.allowedOrigins; },
    get tools() { return state.tools; },
    /** The host of the tab's top frame (lowercase, no port), or null when unknown. Fetches of this host need no approval. */
    get topHost() { return state.topHost; },
    /** The address of the tab's top frame, or null. A fetch of exactly this address needs no approval, even with a query string. */
    get topUrl() { return state.topUrl; },
    setTopUrl(url) { state.topUrl = typeof url === "string" && url ? url : null; },
    setTopHost(host) { state.topHost = typeof host === "string" && host ? host : null; },
    setTools(tools) { state.tools = Array.isArray(tools) ? tools : []; },
    addTurn(user, assistant) {
      state.history.push({ role: "user", text: user }, { role: "assistant", text: assistant });
      if (state.history.length > MAX_HISTORY_ENTRIES) state.history = state.history.slice(-MAX_HISTORY_ENTRIES);
    },
  };
}
