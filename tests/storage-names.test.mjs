import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { STORAGE_APPS, storedName, settingName } from "../shared/data/storage-names.js";
import { createSettingsStore, SHARED_DEFAULTS, SENSITIVE_KEYS } from "../shared/data/settings.js";
import { createVault } from "../shared/data/crypto.js";
import { NOTES_KEY } from "../reader/notes.js";
import { DRAFT_KEY } from "../reader/ontology/draft.js";
import { TOOL_CHECK_KEY } from "../agent/tool-check/store.js";
import { pauseKey } from "../shared/ui/pause.js";

const area = () => {
  const data = {};
  return { data, get: async (keys) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])), set: async (o) => { Object.assign(data, o); } };
};
const vault = () => createVault({ dbName: `names_${Math.random()}`, storeName: "keys", keyId: "k", prefix: "enc:v1:" });

test("the storage names are reader and explorer, and a stored name is the app, an underscore, and the setting", () => {
  assert.deepEqual([...STORAGE_APPS], ["reader", "explorer"]);
  assert.equal(storedName("reader", "openaiApiKey"), "reader_openaiApiKey");
  assert.equal(storedName("explorer", "customBaseUrl"), "explorer_customBaseUrl");
  assert.equal(settingName("reader", "reader_openaiApiKey"), "openaiApiKey");
  assert.equal(settingName("reader", "explorer_openaiApiKey"), null, "another app's name");
  assert.equal(settingName("reader", "openaiApiKey"), null, "an old, unprefixed name");
  assert.equal(settingName("reader", "reader_"), null);
  for (const bad of ["agent", "", undefined, "Reader"]) assert.throws(() => storedName(bad, "x"), /Unknown storage app/);
  assert.throws(() => storedName("reader", ""), /needs a setting name/);
});

test("every other stored value has its app's prefix", () => {
  assert.equal(NOTES_KEY, "reader_notes");
  assert.equal(DRAFT_KEY, "reader_ontologyDraft");
  assert.equal(TOOL_CHECK_KEY, "explorer_toolCheck");
  assert.equal(pauseKey("reader"), "reader_pausedTabs");
  assert.equal(pauseKey("explorer"), "explorer_pausedTabs");
});

test("the settings store needs its app, and stores every setting, every key included, under the app's prefix", async () => {
  assert.throws(() => createSettingsStore({ encryption: vault(), storage: area() }), /storage name/);
  assert.throws(() => createSettingsStore({ app: "agent", encryption: vault(), storage: area() }), /storage name/);
  const storage = area();
  const store = createSettingsStore({ app: "explorer", encryption: vault(), storage });
  const all = Object.fromEntries(Object.entries(SHARED_DEFAULTS).map(([k, v]) => [k, typeof v === "string" ? `${v}x` : v]));
  for (const k of SENSITIVE_KEYS) all[k] = `secret-${k}`;
  delete all.decisionGeminiModel; // limited to a list
  const saved = await store.saveSettings(all);
  assert.ok(Object.keys(storage.data).length >= Object.keys(all).length);
  assert.ok(Object.keys(storage.data).every((k) => k.startsWith("explorer_")), Object.keys(storage.data).join(","));
  for (const k of SENSITIVE_KEYS) {
    assert.match(storage.data[`explorer_${k}`], /^enc:v1:/, k);
    assert.equal(saved[k], `secret-${k}`, "callers keep the plain names");
  }
});

test("two apps sharing one storage area never see each other's settings, keys included", async () => {
  const storage = area();
  const reader = createSettingsStore({ app: "reader", encryption: vault(), storage });
  const explorer = createSettingsStore({ app: "explorer", encryption: vault(), storage });
  await reader.saveSettings({ llmProvider: "openai", openaiApiKey: "R-KEY", customBaseUrl: "https://r.example/v1" });
  await explorer.saveSettings({ llmProvider: "custom", openaiApiKey: "E-KEY", customBaseUrl: "https://e.example/v1" });
  const r = await reader.loadSettings();
  const e = await explorer.loadSettings();
  assert.deepEqual([r.llmProvider, r.openaiApiKey, r.customBaseUrl], ["openai", "R-KEY", "https://r.example/v1"]);
  assert.deepEqual([e.llmProvider, e.openaiApiKey, e.customBaseUrl], ["custom", "E-KEY", "https://e.example/v1"]);
});

test("values under the old, unprefixed names are ignored: no migration", async () => {
  const storage = area();
  storage.data.openaiApiKey = "plain-old";
  storage.data.llmProvider = "openai";
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage });
  const s = await store.loadSettings();
  assert.equal(s.openaiApiKey, "");
  assert.equal(s.llmProvider, "gemini");
  await store.saveSettings({ theme: "ember" });
  assert.equal(storage.data.openaiApiKey, "plain-old", "the old value is not touched either");
});

test("a change event of the other app, or of an old name, does not wake this app's listener", async () => {
  const listeners = new Set();
  const changeSource = { addListener: (l) => listeners.add(l), removeListener: (l) => listeners.delete(l) };
  const emit = (changes) => Promise.all([...listeners].map((l) => l(changes, "local")));
  const store = createSettingsStore({ app: "reader", encryption: vault(), storage: area(), changeSource });
  const seen = [];
  store.onChanged((s) => seen.push(s));
  await emit({ explorer_theme: {} });
  await emit({ theme: {} });
  assert.equal(seen.length, 0);
  await emit({ reader_theme: {} });
  assert.equal(seen.length, 1);
});

/* ---------- no stored name escapes the rule ---------- */

const ROOT = new URL("../", import.meta.url);
function sources(dir) {
  const out = [];
  for (const name of readdirSync(new URL(dir, ROOT))) {
    const rel = join(dir, name);
    if (statSync(new URL(rel, ROOT)).isDirectory()) out.push(...sources(`${rel}/`));
    else if (name.endsWith(".js")) out.push(rel.replaceAll("\\", "/"));
  }
  return out;
}

test("every storage read and write in the apps and the shared library goes through a prefixed name", () => {
  const files = [...sources("reader/"), ...sources("agent/"), ...sources("shared/")].filter((f) => !f.includes("/dist/"));
  const calls = /\b(?:area|storage|chrome\.storage\.(?:local|session))(?:\(\))?\.(get|set|remove)\(([^)]*)\)/g;
  let seen = 0;
  for (const file of files) {
    const code = readFileSync(new URL(file, ROOT), "utf8").replace(/\r\n/g, "\n");
    for (const m of code.matchAll(calls)) {
      seen += 1;
      const arg = m[2];
      const ok = /\b(DRAFT_KEY|NOTES_KEY|TOOL_CHECK_KEY|key|toStoredNames|toWrite)\b/.test(arg);
      assert.ok(ok, `${file}: storage.${m[1]}(${arg}) does not use a prefixed name`);
      assert.doesNotMatch(arg, /["'`][a-zA-Z]/, `${file}: a literal stored name in storage.${m[1]}(${arg})`);
    }
  }
  assert.ok(seen >= 12, `found ${seen} storage calls`);
  assert.match(readFileSync(new URL("shared/ui/pause.js", ROOT), "utf8"), /const key = pauseKey\(app\);/);
});
