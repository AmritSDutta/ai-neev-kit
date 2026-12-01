// Options page: the shared settings panel with the agent's toggles.

import { mountSettings } from "../shared/ui/settings.js";
import { WEB_INTEGRATIONS } from "../shared/web/registry.js";
import { applyTheme } from "../shared/ui/theme.js";
import { createAgentStore } from "./store.js";

const store = createAgentStore();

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
}).catch((err) => {
  const p = document.createElement("p");
  p.textContent = `Could not load settings: ${err?.message || err}`;
  document.body.append(p);
});
