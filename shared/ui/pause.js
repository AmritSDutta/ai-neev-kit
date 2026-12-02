// "Pause this tab": the per-tab switch that stops an app seeing a tab, the header button, and the paused notice.
// No extension APIs are used directly: the storage area and its change events are passed in.

import { storedName } from "../data/storage-names.js";

/** The storage key for one app's paused tabs. Kept in storage.session: it survives closing the panel, not a restart. */
export const pauseKey = (app) => storedName(app, "pausedTabs");

const cleanIds = (value) => (Array.isArray(value) ? value.filter((id) => Number.isInteger(id) && id >= 0) : []);

/**
 * @param {object} options
 * @param {{ get(keys: string[]): Promise<object>, set(items: object): Promise<void> }} options.area storage.session
 * @param {"reader" | "explorer"} options.app the app's storage name
 * @param {{ addListener(fn): void, removeListener?(fn): void }} [options.changes] storage.onChanged
 */
export function createPauseStore({ area, app, changes }) {
  const key = pauseKey(app);
  let paused = new Set();
  const listeners = new Set();

  async function load() {
    paused = new Set(cleanIds((await area.get([key]))?.[key]));
    return paused;
  }

  async function write() {
    await area.set({ [key]: [...paused] });
  }

  changes?.addListener((delta, areaName) => {
    if (areaName && areaName !== "session") return;
    if (!delta || !(key in delta)) return;
    paused = new Set(cleanIds(delta[key]?.newValue));
    for (const fn of listeners) fn(new Set(paused));
  });

  return {
    key,
    load,
    /** Synchronous, from the last load or change. */
    isPaused: (tabId) => tabId != null && paused.has(tabId),
    async setPaused(tabId, on) {
      if (!Number.isInteger(tabId)) return false;
      if (on) paused.add(tabId);
      else paused.delete(tabId);
      await write();
      return Boolean(on);
    },
    /** Called when a tab closes, so a closed tab never stays paused. */
    async forget(tabId) {
      if (!paused.delete(tabId)) return;
      await write();
    },
    /** `fn(pausedSet)` after another page or the service worker changed the list. */
    onChanged(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/**
 * The ⏸ / ▶ toggle in the header. `onToggle(next)` does the work; the button shows `set()` state.
 * @returns {{ set(paused: boolean): void, setEnabled(on: boolean): void }}
 */
export function mountPauseButton({ button, appName, onToggle }) {
  let paused = false;
  const render = () => {
    button.textContent = paused ? "▶" : "⏸";
    const label = paused ? `Resume: let ${appName} see this tab` : `Pause: stop ${appName} seeing this tab`;
    button.setAttribute("aria-pressed", String(paused));
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
  };
  button.addEventListener("click", () => {
    if (button.disabled) return;
    onToggle?.(!paused);
  });
  render();
  return {
    set(next) {
      paused = Boolean(next);
      render();
    },
    setEnabled(on) {
      button.disabled = !on;
    },
  };
}

/** The line under the header while the tab is paused, with a Clear chat button. Hidden when not paused. */
export function renderPausedNotice({ node, appName, paused, onClearChat }) {
  if (!node) return;
  if (!paused) {
    node.hidden = true;
    node.replaceChildren();
    return;
  }
  const doc = node.ownerDocument || globalThis.document;
  const text = doc.createElement("span");
  text.textContent = `⏸ Paused: ${appName} can't see this tab. Earlier messages may still contain page content.`;
  const clear = doc.createElement("button");
  clear.type = "button";
  clear.className = "link-button";
  clear.textContent = "Clear chat";
  clear.addEventListener("click", () => onClearChat?.());
  node.replaceChildren(text, clear);
  node.hidden = false;
}
