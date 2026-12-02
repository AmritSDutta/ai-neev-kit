import test from "node:test";
import assert from "node:assert/strict";
import { createVault } from "../shared/data/crypto.js";
import {
  createSettingsStore, PROVIDERS, GEMINI_MODELS, THEMES, SENSITIVE_KEYS,
} from "../shared/data/settings.js";

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    async get(keys) {
      const out = {};
      for (const k of keys) if (k in data) out[k] = data[k];
      return out;
    },
    async set(obj) { Object.assign(data, obj); },
  };
}

function fakeChanges() {
  const listeners = new Set();
  return {
    addListener: (l) => listeners.add(l),
    removeListener: (l) => listeners.delete(l),
    emit: (changes, area = "local") => Promise.all([...listeners].map((l) => l(changes, area))),
    size: () => listeners.size,
  };
}

const vault = () => createVault({ dbName: `settings_${Math.random()}`, storeName: "keys", keyId: "k", prefix: "enc:v1:" });

test("exports", () => {
  assert.deepEqual(PROVIDERS.map((p) => p.id), ["gemini", "openai", "custom"]);
  assert.ok(GEMINI_MODELS.length >= 4);
  assert.equal(THEMES.length, 6);
  assert.equal(SENSITIVE_KEYS.length, 7);
});

test("defaults on empty storage", async () => {
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage: fakeStorage() });
  const s = await store.loadSettings();
  assert.equal(s.llmProvider, "gemini");
  assert.equal(s.geminiModel, GEMINI_MODELS[0]);
  assert.equal(s.decisionGeminiModel, "gemini-decision-1");
  assert.equal(s.theme, "aurora");
  assert.equal(s.webSearchEnabled, false);
  assert.equal(s.webSearchProvider, "none");
  assert.equal(s.decisionProvider, "none");
  assert.equal(s.decisionAsTool, false);
  assert.equal(s.maxWebResults, 5);
  assert.equal("openaiBaseUrl" in s, false, "OpenAI has a fixed address and no setting for it");
  assert.equal(s.jevDecisionModel, "jev-latest");
});

test("app-specific defaults are merged", async () => {
  const store = createSettingsStore({
    app: "reader",
    encryption: vault(), storage: fakeStorage(),
    defaults: { confirmToolCalls: true, includeCrossOriginTools: false },
  });
  const s = await store.loadSettings();
  assert.equal(s.confirmToolCalls, true);
  assert.equal(s.includeCrossOriginTools, false);
});

test("sensitive keys are encrypted at rest and decrypted on load", async () => {
  const storage = fakeStorage();
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage });
  const secrets = Object.fromEntries(SENSITIVE_KEYS.map((k) => [k, `value-of-${k}`]));
  const saved = await store.saveSettings({ ...secrets, theme: "ember" });
  for (const k of SENSITIVE_KEYS) {
    assert.match(storage.data[`reader_${k}`], /^enc:v1:/, k);
    assert.ok(!storage.data[`reader_${k}`].includes(`value-of-${k}`));
    assert.equal(saved[k], `value-of-${k}`);
  }
  assert.equal(storage.data.reader_theme, "ember");
  const loaded = await store.loadSettings();
  for (const k of SENSITIVE_KEYS) assert.equal(loaded[k], `value-of-${k}`);
  assert.ok(!JSON.stringify(storage.data).includes("value-of-"));
});

test("empty sensitive values are stored as empty strings", async () => {
  const storage = fakeStorage();
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage });
  await store.saveSettings({ geminiApiKey: "" });
  assert.equal(storage.data.reader_geminiApiKey, "");
});

test("unknown keys are ignored on save and load", async () => {
  const storage = fakeStorage({ bogus: "x" });
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage });
  await store.saveSettings({ evil: "y", theme: "mono" });
  assert.ok(!("evil" in storage.data));
  const s = await store.loadSettings();
  assert.ok(!("bogus" in s));
  assert.ok(!("evil" in s));
  assert.equal(s.theme, "mono");
});

test("values of the wrong type fall back to defaults", async () => {
  const storage = fakeStorage({ reader_maxWebResults: "lots", reader_webSearchEnabled: "yes" });
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage });
  const s = await store.loadSettings();
  assert.equal(s.maxWebResults, 5);
  assert.equal(s.webSearchEnabled, false);
  await store.saveSettings({ maxWebResults: "9" });
  assert.equal(storage.data.reader_maxWebResults, "lots");
});

test("saving a partial update keeps other stored values", async () => {
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage: fakeStorage() });
  await store.saveSettings({ geminiApiKey: "k1", theme: "forest" });
  const s = await store.saveSettings({ openaiApiKey: "k2" });
  assert.equal(s.geminiApiKey, "k1");
  assert.equal(s.openaiApiKey, "k2");
  assert.equal(s.theme, "forest");
});

test("providerReady checks only the selected LLM provider", () => {
  const { providerReady } = createSettingsStore({ app: "reader", encryption: vault(), storage: fakeStorage() });
  assert.equal(providerReady({ llmProvider: "gemini", geminiApiKey: "" }), false);
  assert.equal(providerReady({ llmProvider: "gemini", geminiApiKey: "k" }), true);
  assert.equal(providerReady({ llmProvider: "openai", openaiApiKey: "k" }), true);
  assert.equal(providerReady({ llmProvider: "custom", customApiKey: "k", customBaseUrl: "" }), false);
  assert.equal(providerReady({ llmProvider: "custom", customApiKey: "k", customBaseUrl: "https://x/v1" }), true);
  assert.equal(providerReady({ llmProvider: "nope", geminiApiKey: "k" }), false);
  // web and decision settings never matter
  assert.equal(providerReady({
    llmProvider: "gemini", geminiApiKey: "",
    webSearchEnabled: true, webSearchProvider: "tavily", tavilyApiKey: "t",
    decisionProvider: "jev", jevApiKey: "j",
  }), false);
});

test("onChanged notifies with decrypted settings and unsubscribes", async () => {
  const storage = fakeStorage();
  const changes = fakeChanges();
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage, changeSource: changes });
  const seen = [];
  const off = store.onChanged((s) => seen.push(s));
  await store.saveSettings({ geminiApiKey: "abc" });
  await changes.emit({ reader_geminiApiKey: {} });
  await changes.emit({ unrelated: {} });
  await changes.emit({ geminiApiKey: {} }, "sync");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].geminiApiKey, "abc");
  off();
  assert.equal(changes.size(), 0);
});

test("sensitive key plain text from legacy storage still loads", async () => {
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage: fakeStorage({ reader_geminiApiKey: "legacy" }) });
  assert.equal((await store.loadSettings()).geminiApiKey, "legacy");
});

test("a stored Gemini decision model outside GEMINI_DECISION_MODELS reads as gemini-decision-1 and cannot be saved", async () => {
  const storage = fakeStorage();
  await storage.set({ reader_decisionGeminiModel: "gemini-3.8-flash" });
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage });
  assert.equal((await store.loadSettings()).decisionGeminiModel, "gemini-decision-1");
  const saved = await store.saveSettings({ decisionGeminiModel: "gemini-3.7-flash", geminiModel: "gemini-3.7-flash" });
  assert.equal(saved.decisionGeminiModel, "gemini-decision-1");
  assert.equal(saved.geminiModel, "gemini-3.7-flash", "the chat model list is unaffected");
});
