// The Tool check section at the bottom of the agent settings page. DOM only; `store` and `confirm` are passed in.
// Modeled on reader/notes-section.js. Reuses renderCheckCard with no onOpenFull, so the full review shows uncapped.

import { docOf, el } from "../../shared/ui/dom.js";
import { renderCheckCard } from "./view.js";

const dateFormat = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
};

/**
 * @param {object} options
 * @param {HTMLElement} options.container Receives the section. Its id should be "tool-check" so
 *   `options.html#tool-check` scrolls to it.
 * @param {{ load(): Promise<object|null>, clear(): Promise<void> }} options.store
 * @param {(message: string) => boolean} options.confirm Asks before the stored review is deleted.
 * @returns {{ refresh(): Promise<void> }}
 */
export function mountToolCheckSection({ container, store, confirm }) {
  const doc = docOf(container);
  const heading = el(doc, "h2", "", "Tool check");
  const status = el(doc, "p", "muted tool-check-section-status");
  status.setAttribute("role", "status");
  const clearButton = el(doc, "button", "", "Clear");
  clearButton.type = "button";
  const actions = el(doc, "div", "actions");
  actions.append(clearButton);
  const result = el(doc, "div", "tool-check-section-result");
  container.replaceChildren(heading, status, actions, result);

  async function refresh() {
    const record = await store.load();
    if (!record) {
      status.textContent = "No tool check has been run yet.";
      clearButton.disabled = true;
      result.replaceChildren();
      return;
    }
    status.textContent = `Last checked ${dateFormat(record.checkedAt)}.`;
    clearButton.disabled = false;
    const { card } = renderCheckCard(doc, {
      kind: "review",
      review: record.review,
      checked: record.checked,
      origins: record.origins,
      hostsRead: record.hostsRead,
      webToolCount: record.webToolCount,
      baseline: record.baseline,
    });
    result.replaceChildren(card);
  }

  clearButton.addEventListener("click", async () => {
    if (!confirm("Delete the saved tool check result? This cannot be undone.")) return;
    await store.clear();
    await refresh();
  });

  return { refresh };
}
