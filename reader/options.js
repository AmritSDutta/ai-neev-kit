// Options page: the shared settings panel with the reader's toggles.

import { mountSettings } from "../shared/ui/settings.js";
import { WEB_INTEGRATIONS } from "../shared/web/registry.js";
import { applyTheme } from "../shared/ui/theme.js";
import { createReaderStore } from "./store.js";
import { hostPatternsFor } from "./permissions.js";
import { createNotes, NOTES_KEY } from "./notes.js";
import { mountNotesSection } from "./notes-section.js";
import { mountPageSwitch } from "./page-switch.js";
import { createOptionsTabs, closeThisPage } from "../shared/ui/options-tab.js";
import { showVersion } from "../shared/ui/version.js";

const store = createReaderStore();
showVersion({ ext: chrome, node: document.getElementById("app-version") });

async function requestHostAccess(settings) {
  const origins = hostPatternsFor(settings);
  if (!origins.length) return;
  try {
    // Chrome asks the user. This runs right after the Save click, so it counts as a user action.
    await chrome.permissions.request({ origins });
  } catch {
    // the user can try again by saving
  }
}

let settingsUi = null; // for Close: it asks first when the form has unsaved changes
mountSettings({
  container: document.getElementById("root"),
  store,
  config: {
    title: "Site Reader Assistant settings",
    legalNotice:
      "API keys are encrypted on this device and sent only to the provider you select. Page text, your questions, and tool results are sent to the model provider you select. A word you ask about goes to api.dictionaryapi.dev and a calculation goes to api.mathjs.org (only the word or the expressions). The reader reads the page you open it on and never changes it. When Topics is on, the page text is also sent to the model provider you select to build the topic graph, and graphs you save are kept on this device, unencrypted, until you delete them. If you use a custom endpoint, Chrome asks for access to that host when you save.",
    showConnectionTest: true,
    toggles: [
      { key: "includeSelection", label: "Include the text I select on the page", default: true },
      { key: "decisionRouting", label: "Route questions with the decision model", default: false },
      { key: "ontologyEnabled", label: "Show Topics (analyze the page into a glossary and graph)", default: false },
    ],
    webIntegrations: WEB_INTEGRATIONS,
    onSaved: (settings) => {
      applyTheme(document, settings.theme);
      requestHostAccess(settings);
    },
  },
}).then((ui) => { settingsUi = ui; }).catch((err) => {
  const p = document.createElement("p");
  p.textContent = `Could not load settings: ${err?.message || err}`;
  document.body.append(p);
});

// Saved notes, below the settings. The side panel links here with options.html#notes.
const notesSection = mountNotesSection({
  container: document.getElementById("notes"),
  notes: createNotes({ storage: chrome.storage.local }),
  confirm: (message) => window.confirm(message),
});
notesSection.refresh().then(() => {
  if (location.hash === "#notes") document.getElementById("notes")?.scrollIntoView?.();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && NOTES_KEY in changes) notesSection.refresh();
});

// The switch to Topics and to the notes below. Topics opens in its own tab (or the open one), so nothing here is left.
const topicsTabs = createOptionsTabs({ ext: chrome, page: "ontology.html" });
const pageSwitch = mountPageSwitch({
  container: document.getElementById("page-switch"),
  current: "settings",
  onSelect: (id) => {
    if (id === "close") {
      closeThisPage({ ext: chrome, isDirty: () => settingsUi?.isDirty() === true });
      return;
    }
    if (id === "topics") topicsTabs.open().catch(() => {});
    else if (id === "notes") document.getElementById("notes")?.scrollIntoView?.({ block: "start" });
    else window.scrollTo({ top: 0 });
  },
});
store.loadSettings().then((s) => pageSwitch.setTopicsEnabled(s.ontologyEnabled === true), () => {});
store.onChanged((s) => pageSwitch.setTopicsEnabled(s.ontologyEnabled === true)); // Topics turned on or off, here or elsewhere
