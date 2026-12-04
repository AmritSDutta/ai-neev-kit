// The app's own options page, opened in a tab. The side panels use this to open Settings and to ignore the
// options tab when it becomes active, so opening Settings does not count as a tab change and clear the chat.
// The extension API is passed in as `ext` so tests can use a fake.

/**
 * @param {object} options
 * @param {object} options.ext The extension API (runtime.getURL, runtime.getContexts, tabs.create, tabs.update, tabs.remove).
 * @param {string} [options.page] The options page path inside the extension.
 */
export function createOptionsTabs({ ext, page = "options.html" }) {
  const base = ext.runtime.getURL(page);
  const known = new Set();
  let pending = null;

  /** Tab IDs whose document is this app's options page. */
  async function openTabIds() {
    let contexts = [];
    try {
      contexts = (await ext.runtime.getContexts({ contextTypes: ["TAB"] })) ?? [];
    } catch {
      contexts = [];
    }
    const ids = contexts
      .filter((c) => typeof c?.documentUrl === "string" && c.documentUrl.startsWith(base) && Number.isInteger(c.tabId) && c.tabId >= 0)
      .map((c) => c.tabId);
    for (const id of ids) known.add(id);
    return ids;
  }

  /** Focuses the open options tab, or opens one. `hash` (for example "#notes") picks a section. Resolves to the tab ID. */
  function open(hash = "") {
    const run = (async () => {
      const [existing] = await openTabIds();
      if (existing !== undefined) {
        await ext.tabs.update(existing, hash ? { active: true, url: base + hash } : { active: true });
        return existing;
      }
      const tab = await ext.tabs.create({ url: base + hash, active: true });
      if (Number.isInteger(tab?.id)) known.add(tab.id);
      return tab?.id;
    })();
    pending = run;
    const done = () => { if (pending === run) pending = null; };
    run.then(done, done);
    return run;
  }

  /**
   * The Settings button: closes the options tab when one is open (all of them, wherever they are), otherwise opens it.
   * Resolves to "closed" or "opened". Opening and focusing for any other reason stays `open()`.
   */
  async function toggle() {
    if (pending) await pending.catch(() => {});
    const ids = await openTabIds();
    if (!ids.length) {
      await open();
      return "opened";
    }
    await ext.tabs.remove(ids);
    for (const id of ids) known.delete(id);
    return "closed";
  }

  /** True when `tabId` is this app's options page. Waits for an `open()` in progress first. */
  async function isOptionsTab(tabId) {
    if (pending) await pending.catch(() => {});
    if (known.has(tabId)) return true;
    return (await openTabIds()).includes(tabId);
  }

  return { open, toggle, isOptionsTab, forget: (tabId) => known.delete(tabId) };
}

/**
 * Wraps an `onActivated` handler: activations of the options tab are dropped, and when several arrive quickly only the
 * latest one reaches `setTab`.
 */
export function filterActivations({ optionsTabs, setTab }) {
  let seq = 0;
  return async (tabId) => {
    const mine = ++seq;
    if (await optionsTabs.isOptionsTab(tabId)) return false;
    if (mine !== seq) return false;
    setTab(tabId);
    return true;
  };
}
