// Settings panel: LLM, web search, and decision model. The theme is chosen in the side panel header, not here. Every value is rendered with textContent.

import { PROVIDERS, GEMINI_MODELS, GEMINI_DECISION_MODELS, JEV_MODELS, SENSITIVE_KEYS } from "../data/settings.js";
import { assertSecureBaseUrl, sendChat } from "../llm/providers.js";
import { decide, decisionReady } from "../decision/index.js";
import { activeWebIntegration } from "../web/registry.js";
import { redact } from "../web/http.js";
import { applyTheme } from "./theme.js";
import { docOf, el, uniqueId } from "./dom.js";

const WEB_NONE = { id: "none", label: "None" };
const JEV_KEY_HINT = "A TypeSafe API key from console.typesafe.ai. Paste the full key, not the masked one.";
/** The yes/no question every decision provider gets from Test connection. */
export const DECISION_TEST_QUESTION = "Does a clear sky appear blue to human eyes mostly?";
const KEYLESS_HINT = "Optional. Leave empty to use Tavily keyless mode (free, rate-limited).";
const DECISION_CHOICES = [
  { id: "none", label: "None" },
  { id: "jev", label: "Jev" },
  { id: "gemini", label: "Gemini" },
  { id: "openai", label: "OpenAI" },
];

/** Network checks used by the Test buttons. Each resolves to `{ ok, latencyMs, detail? }`. */
export const defaultDeps = {
  async testLlm(settings) {
    const start = Date.now();
    await sendChat({ settings, message: "Reply with the single word OK.", history: [], tools: [] });
    return { ok: true, latencyMs: Date.now() - start };
  },
  async testWeb(settings) {
    const active = activeWebIntegration({ ...settings, webSearchEnabled: true });
    if (!active) return { ok: false, latencyMs: 0, detail: "No web provider with a key is selected." };
    return active.module.testConnection(settings);
  },
  async testDecision(settings) {
    const start = Date.now();
    const result = await decide({
      settings,
      state: "A clear daytime sky, seen by human eyes.",
      question: { type: "yes_no", instructions: DECISION_TEST_QUESTION },
    });
    return { ok: true, latencyMs: Date.now() - start, detail: `answered ${result.value}` };
  },
};

function option(doc, value, label) {
  const o = doc.createElement("option");
  o.value = value;
  o.textContent = label;
  return o;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.container
 * @param {{ loadSettings(): Promise<object>, saveSettings(partial: object): Promise<object> }} options.store
 * @param {object} options.config
 * @param {string} [options.config.title]
 * @param {string} [options.config.legalNotice]
 * @param {boolean} [options.config.showConnectionTest]
 * @param {{ key: string, label: string, default?: boolean }[]} [options.config.toggles]
 * @param {{ id: string, label: string, apiKeyKey: string }[]} [options.config.webIntegrations]
 * @param {(settings: object) => void} [options.config.onSaved]
 * @param {object} [options.deps] replaces the network checks (used by tests)
 */
export async function mountSettings({ container, store, config = {}, deps = {} } = {}) {
  if (!container) throw new Error("mountSettings requires a container.");
  if (!store) throw new Error("mountSettings requires a store.");
  const doc = docOf(container);
  const checks = { ...defaultDeps, ...deps };
  const webIntegrations = config.webIntegrations ?? [];
  const toggles = config.toggles ?? [];

  /** key -> { get(), set(value) } for every stored setting shown in the form. */
  const fields = new Map();

  /* ---------- builders ---------- */

  function section(title) {
    const node = el(doc, "section", "settings-section");
    node.append(el(doc, "h2", "", title));
    return node;
  }

  function field(labelText, control, hint) {
    const wrap = el(doc, "div", "field");
    const id = uniqueId("f");
    control.id = id;
    const label = el(doc, "label", "", labelText);
    label.htmlFor = id;
    wrap.append(label, control);
    if (hint) wrap.append(el(doc, "span", "muted", hint));
    return wrap;
  }

  function textInput(key, { type = "text", placeholder } = {}) {
    const input = el(doc, "input");
    input.type = type;
    if (placeholder) input.placeholder = placeholder;
    input.setAttribute("autocomplete", "off");
    input.setAttribute("spellcheck", "false");
    fields.set(key, { get: () => input.value, set: (v) => { input.value = v ?? ""; }, input });
    return input;
  }

  function numberInput(key, { min, max }) {
    const input = el(doc, "input");
    input.type = "number";
    input.setAttribute("min", String(min));
    input.setAttribute("max", String(max));
    input.setAttribute("step", "1");
    fields.set(key, { get: () => input.value, set: (v) => { input.value = String(v ?? ""); }, input });
    return input;
  }

  function selectInput(key, choices, onChange) {
    const select = el(doc, "select");
    select.replaceChildren(...choices.map((c) => option(doc, c.id, c.label)));
    fields.set(key, {
      get: () => select.value,
      set: (v) => {
        if (v && !choices.some((c) => c.id === v)) select.append(option(doc, v, v));
        select.value = v ?? choices[0]?.id ?? "";
      },
      input: select,
    });
    if (onChange) select.addEventListener("change", onChange);
    return select;
  }

  function checkbox(key, labelText) {
    const wrap = el(doc, "div", "check");
    const input = el(doc, "input");
    input.type = "checkbox";
    const id = uniqueId("c");
    input.id = id;
    const label = el(doc, "label", "", labelText);
    label.htmlFor = id;
    wrap.append(input, label);
    fields.set(key, { get: () => input.checked, set: (v) => { input.checked = v === true; }, input });
    return { wrap, input };
  }

  /** Password input with a Show/Hide button. */
  function secretField(key, labelText, hint) {
    const input = textInput(key, { type: "password" });
    const toggle = el(doc, "button", "", "Show");
    toggle.type = "button";
    toggle.setAttribute("aria-pressed", "false");
    toggle.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      toggle.textContent = show ? "Hide" : "Show";
      toggle.setAttribute("aria-pressed", String(show));
    });
    const row = el(doc, "div", "field-row");
    row.append(input, toggle);
    const wrap = el(doc, "div", "field");
    const id = uniqueId("f");
    input.id = id;
    const label = el(doc, "label", "", labelText);
    label.htmlFor = id;
    wrap.append(label, row);
    if (hint) wrap.append(el(doc, "span", "muted", hint));
    return wrap;
  }

  function panel(title) {
    const node = el(doc, "div", "panel");
    node.append(el(doc, "p", "panel-title", title));
    return node;
  }

  function button(text, className, onClick) {
    const b = el(doc, "button", className, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  /* ---------- state helpers ---------- */

  function readForm() {
    const out = {};
    for (const [key, f] of fields) out[key] = f.get();
    return out;
  }

  function fillForm(settings) {
    for (const [key, f] of fields) {
      if (key in settings) f.set(settings[key]);
    }
    baseline = snapshot();
    savedForm = toStored(readForm());
    refreshVisibility();
  }

  let baseline = "";
  const snapshot = () => JSON.stringify(toStored(readForm()));

  const secrets = () => SENSITIVE_KEYS.map((k) => fields.get(k)?.get()).filter(Boolean);

  /* ---------- layout ---------- */

  const root = el(doc, "div", "settings");
  root.append(el(doc, "h1", "", config.title || "Settings"));
  if (config.legalNotice) root.append(el(doc, "p", "settings-notice", config.legalNotice));

  // --- LLM ---
  const llm = section("Language model");
  const llmSelect = selectInput("llmProvider", PROVIDERS.map((p) => ({ id: p.id, label: p.label })), () => refreshVisibility());
  llm.append(field("Provider", llmSelect));

  const llmPanels = {};
  {
    const gemini = panel("Google Gemini");
    gemini.append(
      field("Model", selectInput("geminiModel", GEMINI_MODELS.map((m) => ({ id: m, label: m })))),
      secretField("geminiApiKey", "API key"),
    );
    const openai = panel("OpenAI");
    openai.append(
      field("Model", textInput("openaiModel")),
      field("Base URL", textInput("openaiBaseUrl", { type: "url" }), "Must use https."),
      secretField("openaiApiKey", "API key"),
    );
    const custom = panel("OpenAI-compatible");
    custom.append(
      field("Model", textInput("customModel")),
      field("Base URL", textInput("customBaseUrl", { type: "url", placeholder: "https://host/v1" }), "https, or http for localhost only."),
      secretField("customApiKey", "API key"),
    );
    Object.assign(llmPanels, { gemini, openai, custom });
    llm.append(gemini, openai, custom);
  }

  for (const toggle of toggles) {
    const { wrap } = checkbox(toggle.key, toggle.label);
    llm.append(wrap);
  }

  // --- Web search ---
  const web = section("Web search");
  const webEnabled = checkbox("webSearchEnabled", "Enable web search tools");
  web.append(webEnabled.wrap);
  const webSelect = selectInput(
    "webSearchProvider",
    [WEB_NONE, ...webIntegrations.map((i) => ({ id: i.id, label: i.label }))],
    () => refreshVisibility(),
  );
  web.append(field("Active provider", webSelect, "Exactly one provider is active at a time. Keys for the others are kept and ignored."));
  const webPanels = new Map();
  for (const integration of webIntegrations) {
    const p = panel(integration.label);
    p.append(secretField(integration.apiKeyKey, "API key", integration.keyOptional ? KEYLESS_HINT : undefined));
    const status = el(doc, "span", "badge");
    status.hidden = true;
    p.append(status);
    webPanels.set(integration.id, { panel: p, status, integration });
    web.append(p);
  }
  web.append(field("Results per search", numberInput("maxWebResults", { min: 1, max: 10 }), "1 to 10."));
  const webTest = button("Test selected provider", "", () => runTests({ llm: false, web: true, decision: false }));
  const webActions = el(doc, "div", "actions");
  webActions.append(webTest);
  web.append(webActions);

  // --- Decision model ---
  const dec = section("Decision model");
  const decSelect = selectInput("decisionProvider", DECISION_CHOICES, () => refreshVisibility());
  dec.append(field("Active provider", decSelect, "Exactly one provider is active at a time. Keys for the others are kept and ignored."));
  const decPanels = {};
  {
    const jev = panel("Jev");
    jev.append(field("Model", selectInput("jevDecisionModel", JEV_MODELS.map((m) => ({ id: m, label: m })))), secretField("jevApiKey", "API key", JEV_KEY_HINT));
    const gemini = panel("Gemini");
    gemini.append(field("Model", selectInput("decisionGeminiModel", GEMINI_DECISION_MODELS.map((m) => ({ id: m, label: m })))));
    const geminiStatus = el(doc, "span", "badge");
    gemini.append(geminiStatus, el(doc, "span", "muted", "Uses the Gemini API key from the language model section."));
    const openai = panel("OpenAI");
    openai.append(field("Model", textInput("decisionOpenaiModel")));
    const openaiStatus = el(doc, "span", "badge");
    openai.append(openaiStatus, el(doc, "span", "muted", "Uses the OpenAI key and base URL from the language model section."));
    Object.assign(decPanels, { jev, gemini, openai });
    decPanels.geminiStatus = geminiStatus;
    decPanels.openaiStatus = openaiStatus;
    dec.append(jev, gemini, openai);
  }
  const asTool = checkbox("decisionAsTool", "Expose decision model to the LLM as a tool");
  dec.append(asTool.wrap);
  const decTest = button("Test decision model", "", () => runTests({ llm: false, web: false, decision: true }));
  const decActions = el(doc, "div", "actions");
  decActions.append(decTest);
  dec.append(decActions);

  // --- Keys that could not be unlocked ---
  // A stored key that cannot be decrypted reads as empty. Without this note it would look as if it was never entered.
  const KEY_NAMES = {
    geminiApiKey: "Gemini", openaiApiKey: "OpenAI", customApiKey: "OpenAI-compatible",
    tavilyApiKey: "Tavily", firecrawlApiKey: "Firecrawl", tinyfishApiKey: "TinyFish", jevApiKey: "Jev",
  };
  const unlockNotice = el(doc, "p", "unlock-notice");
  unlockNotice.setAttribute("role", "alert");
  unlockNotice.hidden = true;

  function showUnlockNotice({ unreadable = [], unavailable = false } = {}) {
    if (unavailable) {
      unlockNotice.textContent = "Secure key storage is not available in this browser profile, so keys cannot be saved.";
    } else if (unreadable.length) {
      const names = unreadable.map((key) => KEY_NAMES[key] || key).join(", ");
      unlockNotice.textContent = `Your saved key could not be unlocked. Please enter it again: ${names}.`;
    } else {
      unlockNotice.textContent = "";
    }
    unlockNotice.hidden = !unlockNotice.textContent;
  }

  async function loadWithStatus() {
    if (typeof store.loadSettingsWithStatus === "function") return store.loadSettingsWithStatus();
    return { settings: await store.loadSettings(), unreadable: [], unavailable: false };
  }

  // --- Save and tests ---
  const results = el(doc, "ul", "test-results");
  results.setAttribute("role", "status");
  const status = el(doc, "p", "status-line");
  status.setAttribute("role", "status");
  const actions = el(doc, "div", "actions");
  const saveButton = button("Save", "primary", () => save());
  saveButton.disabled = true;
  const saveHint = el(doc, "span", "muted", "");
  actions.append(saveButton);
  let llmTest = null;
  if (config.showConnectionTest !== false) {
    // Tests only the section that is open, never the other tabs.
    llmTest = button("Test connection", "", () => runTests(TAB_TESTS[activeTab]));
    actions.append(llmTest);
  }
  actions.append(saveHint);
  const TAB_TESTS = [{ llm: true, web: false, decision: false }, { llm: false, web: true, decision: false }, { llm: false, web: false, decision: true }];
  // --- Tabs: one section at a time, so the page fits without scrolling. Save and the test results stay below. ---
  const tabList = el(doc, "div", "settings-tabs");
  tabList.setAttribute("role", "tablist");
  tabList.setAttribute("aria-label", "Settings sections");
  const tabbed = [["Language model", llm], ["Web search", web], ["Decision model", dec]].map(([label, panelNode], index) => {
    const tab = el(doc, "button", "settings-tab", label);
    tab.type = "button";
    tab.id = uniqueId("settings-tab");
    panelNode.id = uniqueId("settings-panel");
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panelNode.id);
    panelNode.setAttribute("role", "tabpanel");
    panelNode.setAttribute("aria-labelledby", tab.id);
    tab.addEventListener("click", () => showTab(index));
    tabList.append(tab);
    return { tab, panel: panelNode };
  });
  let activeTab = 0;
  function showTab(index, { focus = false } = {}) {
    activeTab = (index + tabbed.length) % tabbed.length;
    tabbed.forEach(({ tab, panel: panelNode }, i) => {
      const on = i === activeTab;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      panelNode.hidden = !on;
    });
    if (focus) tabbed[activeTab].tab.focus?.();
  }
  tabList.addEventListener("keydown", (event) => {
    const next = { ArrowRight: activeTab + 1, ArrowLeft: activeTab - 1, Home: 0, End: tabbed.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault?.();
    showTab(next, { focus: true });
  });
  showTab(0);
  const sections = el(doc, "div", "settings-tabbed");
  sections.append(tabList, llm, web, dec);
  root.append(unlockNotice, sections, actions, status, results);

  // The page uses the saved theme. It is chosen in the side panel, and changes made there show here at once.
  const unsubscribe = typeof store.onChanged === "function"
    ? store.onChanged((next) => applyTheme(doc, next.theme))
    : () => {};

  container.replaceChildren(root);

  /* ---------- behavior ---------- */

  function safe(err) {
    return redact(err?.message || err, secrets());
  }

  function setStatus(text, isError = false) {
    status.textContent = text;
    status.className = `status-line ${isError ? "status-error" : "status-ok"}`;
  }

  function configuredText(isSet, optional = false) {
    if (isSet) return "configured";
    return optional ? "keyless" : "not configured";
  }

  function setBadge(node, isSet, optional = false) {
    node.textContent = configuredText(isSet, optional);
    node.className = `badge ${isSet || optional ? "ok" : "warn"}`;
  }

  function refreshVisibility() {
    const form = readForm();
    for (const [id, p] of Object.entries(llmPanels)) p.hidden = id !== form.llmProvider;

    for (const [id, entry] of webPanels) {
      const selected = id === form.webSearchProvider;
      entry.panel.hidden = !selected; // like the language model: one key box, for the provider chosen above
      entry.status.hidden = !selected;
      if (selected) setBadge(entry.status, Boolean(String(form[entry.integration.apiKeyKey] || "").trim()), entry.integration.keyOptional === true);
    }
    webTest.disabled = !activeWebIntegration({ ...form, webSearchEnabled: true });

    for (const id of ["jev", "gemini", "openai"]) decPanels[id].hidden = id !== form.decisionProvider;
    setBadge(decPanels.geminiStatus, Boolean(String(form.geminiApiKey || "").trim()));
    setBadge(decPanels.openaiStatus, Boolean(String(form.openaiApiKey || "").trim()));
    decTest.disabled = !decisionReady(form);
    updateSave();
  }

  /* ---------- Save gate: a changed section must pass its own test with the values now in the form ---------- */

  const TAB_NAMES = ["Language model", "Web search", "Decision model"];

  /** The values a section's connection test depends on. A change to any of them voids an earlier pass. */
  function testInputs(tab, f) {
    if (tab === 0) {
      const set = { gemini: ["geminiModel", "geminiApiKey"], openai: ["openaiModel", "openaiBaseUrl", "openaiApiKey"], custom: ["customModel", "customBaseUrl", "customApiKey"] };
      return ["llmProvider", ...(set[f.llmProvider] ?? [])].map((k) => f[k]);
    }
    if (tab === 1) {
      const active = activeWebIntegration({ ...f, webSearchEnabled: true });
      return [f.webSearchProvider, active ? f[active.apiKeyKey] : ""];
    }
    const set = { jev: ["jevDecisionModel", "jevApiKey"], gemini: ["decisionGeminiModel", "geminiApiKey"], openai: ["decisionOpenaiModel", "openaiApiKey", "openaiBaseUrl"] };
    return ["decisionProvider", ...(set[f.decisionProvider] ?? [])].map((k) => f[k]);
  }
  const testSignature = (tab, f) => JSON.stringify(testInputs(tab, f));
  const canTest = (tab, f) => (tab === 0 ? true : tab === 1 ? Boolean(activeWebIntegration({ ...f, webSearchEnabled: true })) : decisionReady(f));

  const passed = [null, null, null]; // signature of the values each section last passed with
  let savedForm = {};

  /** Sections whose test inputs changed since the last save/load, are testable, and have not passed with the current values. */
  function untested(f) {
    return TAB_NAMES.filter((_, tab) => {
      const sig = testSignature(tab, f);
      return sig !== testSignature(tab, savedForm) && canTest(tab, f) && passed[tab] !== sig;
    });
  }

  function updateSave() {
    if (config.showConnectionTest === false) {
      saveButton.disabled = false; // no Test button on this page, so there is nothing to gate on
      return;
    }
    const form = toStored(readForm());
    const changed = snapshot() !== baseline;
    const waiting = untested(form);
    saveButton.disabled = !changed || waiting.length > 0;
    saveHint.textContent = changed && waiting.length ? `Run Test connection and pass it to save: ${waiting.join(", ")}.` : "";
  }

  // keep "configured" badges and the Save gate current while typing
  for (const [key, f] of fields) {
    f.input.addEventListener("input", refreshVisibility);
    f.input.addEventListener("change", refreshVisibility);
  }

  /** Returns an error message, or `null` when the form can be saved. */
  function validate(form) {
    const urls = [
      ["OpenAI base URL", form.openaiBaseUrl, true],
      ["OpenAI-compatible base URL", form.customBaseUrl, false],
    ];
    for (const [label, value, required] of urls) {
      const text = String(value || "").trim();
      if (!text) {
        if (required) return `${label} is required.`;
        continue;
      }
      try {
        assertSecureBaseUrl(text);
      } catch (err) {
        return `${label}: ${err.message}`;
      }
    }
    const max = Number(form.maxWebResults);
    if (!Number.isInteger(max) || max < 1 || max > 10) return "Results per search must be a whole number from 1 to 10.";
    return null;
  }

  /** Values to store: trimmed text, numbers as numbers. */
  function toStored(form) {
    const out = { ...form };
    for (const key of Object.keys(out)) if (typeof out[key] === "string") out[key] = out[key].trim();
    out.maxWebResults = Number(out.maxWebResults);
    return out;
  }

  async function save() {
    const form = readForm();
    const problem = validate(form);
    if (problem) {
      setStatus(problem, true);
      return null;
    }
    saveButton.disabled = true;
    try {
      const saved = await store.saveSettings(toStored(form));
      fillForm(saved);
      applyTheme(doc, saved.theme);
      setStatus("Saved.");
      showUnlockNotice(await loadWithStatus()); // a key typed in again is no longer unreadable
      config.onSaved?.(saved);
      return saved;
    } catch (err) {
      setStatus(`Could not save: ${safe(err)}`, true);
      return null;
    } finally {
      updateSave();
    }
  }

  function addResult(label, outcome) {
    const li = el(doc, "li", outcome.ok ? "pass" : "fail");
    const detail = outcome.detail ? ` · ${redact(outcome.detail, secrets())}` : "";
    li.textContent = `${label}: ${outcome.ok ? "OK" : "Failed"} · ${Math.round(outcome.latencyMs ?? 0)} ms${detail}`;
    results.append(li);
  }

  async function check(label, run) {
    const start = Date.now();
    try {
      const outcome = await run();
      addResult(label, outcome);
      return outcome.ok === true;
    } catch (err) {
      addResult(label, { ok: false, latencyMs: Date.now() - start, detail: safe(err) });
      return false;
    }
  }

  /**
   * Tests use the values in the form, saved or not. The top button runs the language model plus the
   * selected web and decision providers when they are set up. The section buttons run one check and
   * explain when it cannot run.
   */
  async function runTests({ llm: doLlm, web: doWeb, decision: doDecision }) {
    const form = toStored(readForm());
    const single = !doLlm;
    results.replaceChildren();
    for (const b of [llmTest, webTest, decTest]) if (b) b.disabled = true;
    try {
      if (doLlm) {
        const label = PROVIDERS.find((p) => p.id === form.llmProvider)?.label || "Language model";
        if (store.providerReady && !store.providerReady(form)) addResult(label, { ok: false, latencyMs: 0, detail: "Not configured." });
        else if (await check(label, () => checks.testLlm(form))) passed[0] = testSignature(0, form);
      }
      if (doWeb) {
        const active = activeWebIntegration({ ...form, webSearchEnabled: true });
        if (active && (single || form.webSearchEnabled)) {
          if (await check(`${active.label} (web search)`, () => checks.testWeb(form))) passed[1] = testSignature(1, form);
        }
        else if (single) addResult("Web search", { ok: false, latencyMs: 0, detail: "Choose a provider and enter its key." });
      }
      if (doDecision) {
        if (decisionReady(form)) {
          const label = DECISION_CHOICES.find((c) => c.id === form.decisionProvider)?.label;
          if (await check(`${label} (decision model)`, () => checks.testDecision(form))) passed[2] = testSignature(2, form);
        } else if (single) {
          addResult("Decision model", { ok: false, latencyMs: 0, detail: "Choose a provider and enter its key." });
        }
      }
    } finally {
      for (const b of [llmTest, webTest, decTest]) if (b) b.disabled = false;
      refreshVisibility();
    }
  }

  async function reload() {
    const { settings, unreadable, unavailable } = await loadWithStatus();
    showUnlockNotice({ unreadable, unavailable });
    for (const toggle of toggles) {
      if (settings[toggle.key] === undefined && toggle.default !== undefined) settings[toggle.key] = toggle.default;
    }
    fillForm(settings);
    applyTheme(doc, settings.theme);
    return settings;
  }

  await reload();

  return {
    save,
    reload,
    getValues: () => toStored(readForm()),
    destroy() {
      unsubscribe?.();
      container.replaceChildren();
    },
  };
}
