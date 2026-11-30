// State that belongs to one tab. Switching tabs clears all of it.

export const MAX_HISTORY_ENTRIES = 30;

export function createTabSession() {
  let tabId = null;
  let token = 0;
  const state = { history: [], allowedOrigins: new Set(), tools: [] };

  return {
    /** Makes `nextTabId` the current tab. Returns true, and clears everything, when the tab changed. */
    activate(nextTabId) {
      if (nextTabId === tabId) return false;
      tabId = nextTabId;
      token += 1;
      state.history = [];
      state.allowedOrigins = new Set();
      state.tools = [];
      return true;
    },
    get tabId() { return tabId; },
    /** Changes whenever the active tab changes, so a pending action can tell it is out of date. */
    get token() { return token; },
    get history() { return state.history; },
    get allowedOrigins() { return state.allowedOrigins; },
    get tools() { return state.tools; },
    setTools(tools) { state.tools = Array.isArray(tools) ? tools : []; },
    addTurn(user, assistant) {
      state.history.push({ role: "user", text: user }, { role: "assistant", text: assistant });
      if (state.history.length > MAX_HISTORY_ENTRIES) state.history = state.history.slice(-MAX_HISTORY_ENTRIES);
    },
  };
}
