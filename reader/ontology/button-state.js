// What the side panel's "Analyze topics" button looks like, as a pure function of the panel's state. Kept apart from
// sidebar.js so every state can be tested without a browser.

export const ANALYZE_LABEL = "Analyze topics";
export const CANCEL_LABEL = "Cancel the topic analysis";

/**
 * @param {object} state
 * @param {boolean} state.enabled the `ontologyEnabled` setting
 * @param {boolean} state.running an analysis is in progress
 * @param {boolean} state.hasTab there is an active tab
 * @param {boolean} state.paused the tab is paused
 * @param {boolean} state.providerReady a language model is set up
 * @param {boolean} state.hasText page text was read from the tab
 * @returns {{ hidden: boolean, disabled: boolean, label: string, icon: string }}
 *   `label` is the tooltip and the accessible name, and it says why the button is off when it is.
 */
export function topicsButtonState({ enabled, running, hasTab, paused, providerReady, hasText }) {
  if (!enabled) return { hidden: true, disabled: true, label: ANALYZE_LABEL, icon: "🗺" };
  if (running) return { hidden: false, disabled: false, label: CANCEL_LABEL, icon: "✕" };
  const reason = !hasTab
    ? "No active tab."
    : paused
      ? "This tab is paused. Resume it to analyze it."
      : !providerReady
        ? "Set up a language model in Settings first."
        : !hasText
          ? "No page text was read from this tab."
          : "";
  return { hidden: false, disabled: reason !== "", label: reason || ANALYZE_LABEL, icon: "🗺" };
}
