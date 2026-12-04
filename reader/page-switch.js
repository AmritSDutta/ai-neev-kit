// The switch between the reader's own pages: Settings, Topics, and the saved Notes (a section of the settings page), and Close for this page.
// DOM only, no chrome.* here: each page passes what a choice does. Labels are set with textContent.

import { docOf, el } from "../shared/ui/dom.js";

export const PAGE_SWITCH_ITEMS = Object.freeze([
  { id: "settings", icon: "⚙", label: "Settings" },
  { id: "topics", icon: "🗺", label: "Topics" },
  { id: "notes", icon: "📝", label: "Notes" },
  { id: "close", icon: "✕", label: "Close" },
]);

export const TOPICS_OFF_HINT = "Turn on Topics in Settings";

/**
 * Fills `container` with one button per page. `current` is the page shown now: it is marked, and still usable, so Settings
 * on the settings page goes back to the top. Topics is greyed out while `topicsEnabled` is false: it stays focusable so its
 * tooltip can be read, says why, and does nothing when chosen. `onSelect(id)` runs for every other choice, including "close",
 * which no page is ever "current" for: the page decides how to close itself.
 * Returns `{ setTopicsEnabled }` for a change made while the page is open.
 */
export function mountPageSwitch({ container, current, topicsEnabled = false, onSelect = () => {} }) {
  const doc = docOf(container);
  let enabled = topicsEnabled === true;
  const buttons = new Map();
  for (const item of PAGE_SWITCH_ITEMS) {
    const button = el(doc, "button", item.id === current ? "page-switch-item is-current" : "page-switch-item");
    button.type = "button";
    button.setAttribute("data-page", item.id);
    const icon = el(doc, "span", "page-switch-icon", item.icon);
    icon.setAttribute("aria-hidden", "true");
    button.append(icon, el(doc, "span", "page-switch-label", item.label));
    if (item.id === current) button.setAttribute("aria-current", "page");
    button.addEventListener("click", () => {
      if (item.id === "topics" && !enabled && current !== "topics") return;
      onSelect(item.id);
    });
    buttons.set(item.id, button);
  }
  function drawTopics() {
    const topics = buttons.get("topics");
    if (!enabled && current !== "topics") {
      topics.setAttribute("aria-disabled", "true");
      topics.title = TOPICS_OFF_HINT;
    } else {
      topics.removeAttribute("aria-disabled");
      topics.title = current === "topics" ? "Topics" : "Open Topics";
    }
  }
  drawTopics();
  container.setAttribute("aria-label", "Reader pages");
  container.replaceChildren(...buttons.values());
  return {
    setTopicsEnabled(value) {
      enabled = value === true;
      drawTopics();
    },
  };
}
