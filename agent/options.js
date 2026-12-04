// Options page: the shared settings panel with the agent's toggles.

import { mountSettings } from "../shared/ui/settings.js";
import { closeThisPage } from "../shared/ui/options-tab.js";
import { WEB_INTEGRATIONS } from "../shared/web/registry.js";
import { applyTheme } from "../shared/ui/theme.js";
import { createAgentStore } from "./store.js";
import { createToolCheckStore, TOOL_CHECK_KEY, TOOL_CHECK_HASH } from "./tool-check/store.js";
import { mountToolCheckSection } from "./tool-check/settings-section.js";
import { mountAgentPageSwitch } from "./page-switch.js";
import { showVersion } from "../shared/ui/version.js";

const store = createAgentStore();
showVersion({ ext: chrome, node: document.getElementById("app-version") });

let settingsUi = null; // for Close: it asks first when the form has unsaved changes
mountSettings({
  container: document.getElementById("root"),
  store,
  config: {
    title: "WebMCP Explorer settings",
    legalNotice:
      "API keys are encrypted on this device and sent only to the provider you select. Page text, your questions, and tool results are sent to the model provider you select. A word you ask about goes to api.dictionaryapi.dev and a calculation goes to api.mathjs.org (only the word or the expressions). Web pages can offer tools that change the page. You approve each change before it runs.",
    showConnectionTest: true,
    toggles: [{ key: "includeCrossOriginTools", label: "Include tools from cross-origin frames", default: false }],
    webIntegrations: WEB_INTEGRATIONS,
    onSaved: (settings) => applyTheme(document, settings.theme),
  },
}).then((ui) => { settingsUi = ui; }).catch((err) => {
  const p = document.createElement("p");
  p.textContent = `Could not load settings: ${err?.message || err}`;
  document.body.append(p);
});

// The last tool check result, below the settings. The side panel links here with options.html#tool-check.
const toolCheckSection = mountToolCheckSection({
  container: document.getElementById("tool-check"),
  store: createToolCheckStore({ storage: chrome.storage.local }),
  confirm: (message) => window.confirm(message),
});
toolCheckSection.refresh().then(() => {
  if (location.hash === TOOL_CHECK_HASH) document.getElementById("tool-check")?.scrollIntoView?.();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && TOOL_CHECK_KEY in changes) toolCheckSection.refresh();
});

// The switch at the top: back to the settings, or down to the Tool check section. Both are on this page.
mountAgentPageSwitch({
  container: document.getElementById("page-switch"),
  current: "settings",
  onSelect: (id) => {
    if (id === "close") {
      closeThisPage({ ext: chrome, isDirty: () => settingsUi?.isDirty() === true });
      return;
    }
    if (id === "tool-check") document.getElementById("tool-check")?.scrollIntoView?.({ block: "start" });
    else window.scrollTo({ top: 0 });
  },
});
