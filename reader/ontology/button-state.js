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

export const STUDY_LABEL = "Suggest questions and reading";
export const STUDY_CANCEL_LABEL = "Cancel";

/**
 * The Study button on the Topics page, as a pure function of the page's state.
 * @returns {{ disabled: boolean, running: boolean, label: string, hint: string }} `hint` says why it is off, or what it will use.
 */
export function studyButtonState({ hasRecord, selected, running, providerReady }) {
  if (running) return { disabled: false, running: true, label: STUDY_CANCEL_LABEL, hint: "Working…" };
  const off = (hint) => ({ disabled: true, running: false, label: STUDY_LABEL, hint });
  if (!hasRecord) return off("Open a graph first.");
  if (!providerReady) return off("Set up a language model in Settings first.");
  if (!selected) return off("Select terms, or use Select all.");
  return { disabled: false, running: false, label: STUDY_LABEL, hint: `${selected} ${selected === 1 ? "topic" : "topics"} selected.` };
}
