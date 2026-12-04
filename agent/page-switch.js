// The switch on the agent's settings page: Settings, the Tool check section below it, and Close for this page.
// The reader has its own switch (reader/page-switch.js); this one is kept in the agent on purpose, for now.
// DOM only, no chrome.* here: the page passes what a choice does. Labels are set with textContent.

import { docOf, el } from "../shared/ui/dom.js";

export const AGENT_PAGE_SWITCH_ITEMS = Object.freeze([
  { id: "settings", icon: "⚙", label: "Settings" },
  { id: "tool-check", icon: "🩺", label: "Tool check" },
  { id: "close", icon: "✕", label: "Close" },
]);

/**
 * Fills `container` with one button per item. `current` is the item shown now: it is marked, and still usable, so Settings
 * goes back to the top. `onSelect(id)` runs for every choice.
 */
export function mountAgentPageSwitch({ container, current = "settings", onSelect = () => {} }) {
  const doc = docOf(container);
  const buttons = AGENT_PAGE_SWITCH_ITEMS.map((item) => {
    const button = el(doc, "button", item.id === current ? "page-switch-item is-current" : "page-switch-item");
    button.type = "button";
    button.setAttribute("data-page", item.id);
    const icon = el(doc, "span", "page-switch-icon", item.icon);
    icon.setAttribute("aria-hidden", "true");
    button.append(icon, el(doc, "span", "page-switch-label", item.label));
    if (item.id === current) button.setAttribute("aria-current", "page");
    button.addEventListener("click", () => onSelect(item.id));
    return button;
  });
  container.setAttribute("aria-label", "Settings sections");
  container.replaceChildren(...buttons);
}
