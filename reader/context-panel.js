// The "Page context" accordion body. DOM only, no chrome.* here. Page values are set with textContent.

import { docOf, el, uniqueId } from "../shared/ui/dom.js";

function checkbox(doc, labelText, checked, onChange) {
  const wrap = el(doc, "div", "check");
  const input = el(doc, "input");
  input.type = "checkbox";
  input.id = uniqueId("ctx");
  input.checked = checked === true;
  input.addEventListener("change", () => onChange(input.checked));
  const label = el(doc, "label", "", labelText);
  label.htmlFor = input.id;
  wrap.append(input, label);
  return wrap;
}

/** The header's status line: the page's origin from the snapshot, or "unknown" when there is none. */
export function originLine(snapshot) {
  try {
    const origin = new URL(snapshot.url).origin;
    if (origin && origin !== "null") return `Tab origin: ${origin}`;
  } catch {
    // no snapshot, no URL, or an invalid URL
  }
  return "Tab origin unknown.";
}

/**
 * @param {object} options
 * @param {HTMLElement} options.container
 * @param {object | null} options.snapshot result of extractPage
 * @param {string} [options.message] shown when there is no snapshot (for example, access not granted)
 * @param {{ includeSelection: boolean, decisionRouting: boolean }} options.settings
 * @param {boolean} [options.routingAvailable] whether a decision provider is ready
 * @param {(key: string, value: boolean) => void} options.onToggle
 * @param {() => void} options.onRefresh
 * @param {boolean} [options.paused] the tab is paused: no Refresh button
 */
export function renderContextPanel({ container, snapshot, message = "", settings, routingAvailable = false, onToggle, onRefresh, paused = false }) {
  const doc = docOf(container);
  const nodes = [];

  if (snapshot) {
    const rows = el(doc, "dl", "context-rows");
    rows.append(el(doc, "dt", "", "Title"), el(doc, "dd", "context-title", snapshot.title || "(untitled)"));
    rows.append(el(doc, "dt", "", "URL"), el(doc, "dd", "context-url", snapshot.url));
    rows.append(el(doc, "dt", "", "Words"), el(doc, "dd", "context-words", String(snapshot.wordCount)));
    rows.append(
      el(doc, "dt", "", "Selection"),
      el(doc, "dd", "context-selection", snapshot.selection ? `${snapshot.selection.length} characters` : "none"),
    );
    nodes.push(rows);
  } else {
    nodes.push(el(doc, "p", "context-message", message || "No page content yet."));
  }

  nodes.push(checkbox(doc, "Include my selection", settings.includeSelection, (v) => onToggle("includeSelection", v)));
  nodes.push(checkbox(doc, "Route with decision model", settings.decisionRouting, (v) => onToggle("decisionRouting", v)));
  if (settings.decisionRouting && !routingAvailable) {
    nodes.push(el(doc, "p", "muted", "No decision model is set up, so routing is skipped. Choose one in Settings."));
  }

  if (!paused) {
    const refresh = el(doc, "button", "", "Refresh");
    refresh.type = "button";
    refresh.addEventListener("click", () => onRefresh());
    nodes.push(refresh);
  }

  container.replaceChildren(...nodes);
}
