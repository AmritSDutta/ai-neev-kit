// Settings store: shared defaults, encrypted API keys, change notifications.

import { STORAGE_APPS, storedName, settingName } from "./storage-names.js";

export const PROVIDERS = [
  { id: "gemini", label: "Google Gemini", needsKey: "geminiApiKey" },
  { id: "openai", label: "OpenAI", needsKey: "openaiApiKey" },
  { id: "custom", label: "OpenAI-compatible", needsKey: "customApiKey" },
];

export const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemma-4-31b-it",
  "gemma-4-26b-a4b-it",
];

// Models offered for the Gemini decision model. Supplied by the maintainer and tested by hand by the maintainer (reported 2026-12-01); not checked against provider documentation.
export const GEMINI_DECISION_MODELS = ["gemini-decision-1"];

export const DEFAULT_OPENAI_MODEL = "gpt-6-luna";
/** OpenAI is always reached at this address, for chat and for decisions. Another host uses the OpenAI-compatible provider. */
export const OPENAI_BASE_URL = "https://api.openai.com/v1";

export const JEV_MODELS = ["jev-latest"];

export const THEMES = [
  { id: "aurora", label: "Aurora" },
  { id: "midnight", label: "Midnight" },
  { id: "ember", label: "Ember" },
  { id: "forest", label: "Forest" },
  { id: "paper", label: "Paper" },
  { id: "mono", label: "Mono" },
];

export const SENSITIVE_KEYS = [
  "geminiApiKey",
  "openaiApiKey",
  "customApiKey",
  "tavilyApiKey",
  "firecrawlApiKey",
  "tinyfishApiKey",
  "jevApiKey",
];

export const SHARED_DEFAULTS = Object.freeze({
  llmProvider: "gemini",
  geminiApiKey: "",
  geminiModel: GEMINI_MODELS[0],
  openaiApiKey: "",
  openaiModel: DEFAULT_OPENAI_MODEL,
  customApiKey: "",
  customBaseUrl: "",
  customModel: DEFAULT_OPENAI_MODEL,
  theme: "aurora",
  webSearchEnabled: false,
  webSearchProvider: "none",
  tavilyApiKey: "",
  firecrawlApiKey: "",
  tinyfishApiKey: "",
  decisionProvider: "none",
  jevApiKey: "",
  jevDecisionModel: "jev-latest",
  decisionGeminiModel: GEMINI_DECISION_MODELS[0],
  decisionOpenaiModel: DEFAULT_OPENAI_MODEL,
  decisionAsTool: false,
  maxWebResults: 5,
});

/** Settings limited to a fixed list. A stored value outside the list (for example a chat model saved as the Gemini decision model) reads as the default. */
const ALLOWED = { decisionGeminiModel: GEMINI_DECISION_MODELS };

function defaultStorageArea() {
  return globalThis["chrome"]?.storage?.local ?? null;
}

function defaultChangeSource() {
  return globalThis["chrome"]?.storage?.onChanged ?? null;
}

/**
 * @param {object} options
 * @param {"reader"|"explorer"} options.app The app's storage name. Every setting is stored as `<app>_<name>`.
 * @param {{encryptString(s:string):Promise<string>, decryptString(s:string):Promise<string>}} options.encryption
 * @param {object} [options.defaults]     App-specific defaults, merged over SHARED_DEFAULTS.
 * @param {object} [options.storage]      Storage area with promise get/set. Defaults to the extension's local storage.
 * @param {object} [options.changeSource] Object with addListener/removeListener. Defaults to the extension's storage change event.
 */
export function createSettingsStore({ app, encryption, defaults = {}, storage, changeSource } = {}) {
  if (!STORAGE_APPS.includes(app)) throw new Error("createSettingsStore requires the app's storage name");
  if (!encryption) throw new Error("createSettingsStore requires an encryption vault");
  const allDefaults = { ...SHARED_DEFAULTS, ...defaults };
  const knownKeys = Object.keys(allDefaults);
  const sensitive = new Set(SENSITIVE_KEYS);
  // the only place a setting name becomes a stored name and back
  const toStoredNames = (names) => names.map((name) => storedName(app, name));
  const fromStored = (raw) => {
    const out = {};
    for (const [key, value] of Object.entries(raw ?? {})) {
      const name = settingName(app, key);
      if (name !== null) out[name] = value;
    }
    return out;
  };
  const readArea = async (names) => fromStored(await area().get(toStoredNames(names)));

  const area = () => {
    const a = storage ?? defaultStorageArea();
    if (!a) throw new Error("No storage area available.");
    return a;
  };

  function sanitize(input) {
    const out = {};
    for (const key of knownKeys) {
      const fallback = allDefaults[key];
      const value = input?.[key];
      const ok = value !== undefined && value !== null && typeof value === typeof fallback && (!ALLOWED[key] || ALLOWED[key].includes(value));
      out[key] = ok ? value : fallback;
    }
    return out;
  }

  /** Decrypts one stored secret and says whether that worked. A vault without `tryDecryptString` is trusted. */
  async function unlock(stored) {
    if (typeof encryption.tryDecryptString === "function") return encryption.tryDecryptString(stored);
    return { ok: true, value: await encryption.decryptString(stored) };
  }

  /**
   * Like `loadSettings`, with what could not be unlocked: `unreadable` lists the keys that hold a stored value this
   * vault cannot decrypt, and `unavailable` is true when the vault has no stored key at all. Such a key reads as empty,
   * and the settings page uses this to say so instead of showing it as never entered.
   */
  async function loadSettingsWithStatus() {
    const raw = await readArea(knownKeys);
    const merged = sanitize(raw);
    const unreadable = [];
    let unavailable = false;
    for (const key of knownKeys) {
      if (!sensitive.has(key)) continue;
      const result = await unlock(merged[key]);
      merged[key] = result.value;
      if (!result.ok) {
        unreadable.push(key);
        if (result.unavailable) unavailable = true;
      }
    }
    return { settings: merged, unreadable, unavailable };
  }

  async function loadSettings() {
    return (await loadSettingsWithStatus()).settings;
  }

  /** Saves a partial update. Unknown keys are dropped. Resolves to the full decrypted settings. */
  async function saveSettings(partial = {}) {
    const toWrite = {};
    // A key that is stored but cannot be unlocked shows as empty in the form. Saving that empty value would erase
    // it for good, so an empty value never replaces one that could not be read. Typing a new key does.
    const stored = await readArea(SENSITIVE_KEYS.filter((key) => key in partial && partial[key] === ""));
    for (const key of knownKeys) {
      if (!(key in partial)) continue;
      const fallback = allDefaults[key];
      const value = partial[key];
      if (typeof value !== typeof fallback) continue;
      if (ALLOWED[key] && !ALLOWED[key].includes(value)) continue;
      if (sensitive.has(key) && value === "" && stored[key] && !(await unlock(stored[key])).ok) continue;
      toWrite[storedName(app, key)] = sensitive.has(key) ? await encryption.encryptString(value) : value;
    }
    if (Object.keys(toWrite).length) await area().set(toWrite);
    return loadSettings();
  }

  function providerReady(settings) {
    const provider = settings?.llmProvider;
    const entry = PROVIDERS.find((p) => p.id === provider);
    if (!entry) return false;
    if (!String(settings[entry.needsKey] || "").trim()) return false;
    if (provider === "custom" && !String(settings.customBaseUrl || "").trim()) return false;
    return true;
  }

  /** Calls callback(settings) after any stored setting changes. Returns an unsubscribe function. */
  function onChanged(callback) {
    const source = changeSource ?? defaultChangeSource();
    if (!source) return () => {};
    const listener = async (changes, areaName) => {
      if (areaName && areaName !== "local") return;
      if (!knownKeys.some((key) => storedName(app, key) in changes)) return; // another app's names, or not a setting
      callback(await loadSettings());
    };
    source.addListener(listener);
    return () => source.removeListener(listener);
  }

  return { loadSettings, loadSettingsWithStatus, saveSettings, providerReady, onChanged };
}
