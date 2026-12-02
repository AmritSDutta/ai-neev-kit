// The side column of the Topics page as tabs: Top terms, Details, and Glossary, one shown at a time. It works like the
// settings page tabs: a click selects a tab, and with a tab focused the arrow keys, Home, and End move between them.
// Nothing is stored.

/**
 * @param {object} args
 * @param {HTMLElement} args.list the element with role="tablist"
 * @param {{ id: string, tab: HTMLElement, panel: HTMLElement }[]} args.tabs in order
 * @param {string} [args.initial] the id shown first (the first tab when not given)
 * @returns {{ show(id: string, options?: { focus?: boolean }): void, active(): string }}
 */
export function createSideTabs({ list, tabs, initial }) {
  if (!list || !Array.isArray(tabs) || !tabs.length) throw new Error("createSideTabs needs a tab list and tabs.");
  list.setAttribute("role", "tablist");
  for (const { tab, panel } of tabs) {
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
  }
  let current = 0;

  function show(id, { focus = false } = {}) {
    const index = tabs.findIndex((t) => t.id === id);
    if (index < 0) return;
    current = index;
    tabs.forEach(({ tab, panel }, i) => {
      const on = i === current;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
    });
    if (focus) tabs[current].tab.focus?.();
  }

  tabs.forEach(({ id, tab }) => tab.addEventListener("click", () => show(id)));
  list.addEventListener("keydown", (event) => {
    const last = tabs.length - 1;
    const next = { ArrowRight: current === last ? 0 : current + 1, ArrowLeft: current === 0 ? last : current - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault?.();
    show(tabs[next].id, { focus: true });
  });

  show(tabs.some((t) => t.id === initial) ? initial : tabs[0].id);
  return { show, active: () => tabs[current].id };
}
