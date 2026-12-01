// The "this tab is visible" banner drawn at the top of the web page itself, while the app can see that tab.
//
// The banner lives in its own shadow root, so page CSS cannot restyle it and it touches none of the page's content.
// It ignores the mouse (clicks reach the page) and removes itself unless the side panel renews it, so it disappears
// soon after access ends or the panel closes. The extension API is passed in as `ext` so tests can use a fake.

/** How often the panel renews the banner, and how long one renewal keeps it alive. */
export const BANNER_RENEW_MS = 4000;
export const BANNER_TTL_MS = 10000;

/**
 * Runs inside the page (via scripting.executeScript), so it must not use anything outside itself.
 * `cmd` is `{ app, show, text, colors: { bg, text, edge }, ttlMs }`.
 */
export function pageBannerInPage(cmd) {
  const WRAP = "ai-neev-kit-banners";
  const BAR = "ai-neev-kit-banner";
  const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([0-9\s.,%]+\)|hsla?\([0-9\s.,%a-z]+\))$/i;
  const safe = (value, fallback) => (typeof value === "string" && COLOR.test(value.trim()) ? value.trim() : fallback);
  const app = cmd?.app === "agent" ? "agent" : "reader";
  const timers = (globalThis.__aiNeevKitBannerTimers ??= {});
  const root = document.documentElement;
  if (!root) return false;

  const isTag = (node, tag) => String(node?.tagName || "").toLowerCase() === tag;
  const find = () => {
    const wrap = [...root.children].find((n) => isTag(n, WRAP)) ?? null;
    const bar = wrap ? [...wrap.children].find((n) => isTag(n, BAR) && n.getAttribute("data-app") === app) ?? null : null;
    return { wrap, bar };
  };
  const remove = () => {
    clearTimeout(timers[app]);
    const { wrap, bar } = find();
    bar?.remove();
    if (wrap && ![...wrap.children].some((n) => isTag(n, BAR))) wrap.remove();
    return false;
  };

  if (!cmd?.show) return remove();

  let { wrap, bar } = find();
  if (!wrap) {
    wrap = document.createElement(WRAP);
    const shadow = wrap.attachShadow({ mode: "closed" });
    const css = document.createElement("style");
    css.textContent =
      ":host{all:initial;position:fixed;top:0;left:0;right:0;z-index:2147483647;pointer-events:none;display:flex;flex-direction:column}";
    shadow.append(css, document.createElement("slot"));
    root.append(wrap);
  }
  if (!bar) {
    bar = document.createElement(BAR);
    bar.setAttribute("data-app", app);
    bar.attachShadow({ mode: "open" });
    wrap.append(bar);
  }
  const bg = safe(cmd.colors?.bg, "#1f2d3d");
  const fg = safe(cmd.colors?.text, "#e6edf3");
  const edge = safe(cmd.colors?.edge, "#f2c14e");
  const css = document.createElement("style");
  css.textContent =
    ":host{all:initial;display:block}" +
    `.bar{box-sizing:border-box;width:100%;padding:4px 12px;background:${bg};color:${fg};` +
    `border-bottom:2px solid ${edge};border-left:4px solid ${edge};` +
    "font:600 12px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;" +
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis}";
  const line = document.createElement("div");
  line.className = "bar";
  line.setAttribute("role", "status");
  line.textContent = String(cmd.text ?? "");
  bar.shadowRoot.replaceChildren(css, line);

  clearTimeout(timers[app]);
  timers[app] = setTimeout(remove, Number(cmd.ttlMs) > 0 ? Number(cmd.ttlMs) : 10000);
  return true;
}

/**
 * Keeps the banner on the tab the panel is working with.
 * @param {object} options
 * @param {object} options.ext The extension API (scripting.executeScript).
 * @param {"reader" | "agent"} options.app
 * @param {() => { bg: string, text: string, edge: string }} options.getColors The panel's current theme colors.
 * @param {(url: string) => string} options.textFor The banner line for a page URL.
 * @param {(fn: Function, ms: number) => any} [options.setInterval]
 */
export function createPageBanner({ ext, app, getColors, textFor, setInterval: every = globalThis.setInterval }) {
  let current = null; // { tabId, url }
  let timer = null;

  async function inject(tabId, show, url) {
    try {
      const cmd = { app, show, ttlMs: BANNER_TTL_MS };
      if (show) Object.assign(cmd, { text: textFor(url), colors: getColors() });
      await ext.scripting.executeScript({ target: { tabId, frameIds: [0] }, func: pageBannerInPage, args: [cmd] });
      return true;
    } catch {
      return false; // no access (any more): the banner, if drawn, expires on its own
    }
  }

  function renew() {
    if (current) inject(current.tabId, true, current.url);
  }

  return {
    /** Draws (or redraws) the banner on `tabId`. If the panel was on another tab, that tab's banner goes. */
    show(tabId, url) {
      if (tabId == null) return this.hide();
      if (current && current.tabId !== tabId) inject(current.tabId, false);
      current = { tabId, url };
      if (!timer) timer = every(renew, BANNER_RENEW_MS);
      return inject(tabId, true, url);
    },
    /** Removes the banner from the tab it is on. */
    hide() {
      const was = current;
      current = null;
      return was ? inject(was.tabId, false) : Promise.resolve(false);
    },
    /** Redraws with the current theme colors. */
    refresh: renew,
    get current() { return current; },
  };
}
