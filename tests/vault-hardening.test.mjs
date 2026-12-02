// Code review fixes: the vault. Unreadable keys are reported, keys are never saved under a volatile key,
// and two contexts creating the master key at once end up with one key.
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createVault, VaultUnavailableError } from "../shared/data/crypto.js";
import { createSettingsStore } from "../shared/data/settings.js";

const realIndexedDb = globalThis.indexedDB;
afterEach(() => {
  if (realIndexedDb === undefined) delete globalThis.indexedDB;
  else globalThis.indexedDB = realIndexedDb;
});

const name = (label) => `${label}_${Math.random()}`;
const make = (extra = {}) => createVault({ dbName: name("v"), storeName: "keys", keyId: "k", prefix: "enc:v1:", ...extra });

/**
 * A small IndexedDB stand-in. Each request runs in its own task. A readwrite transaction holds a lock until it has no
 * requests left, so other readwrite transactions wait, as in a real browser. `puts` counts every put.
 */
function fakeIndexedDb() {
  const dbs = new Map(); // dbName -> Map(storeName -> Map(key -> value))
  const stats = { puts: 0 };
  let writeChain = Promise.resolve();

  function makeTransaction(data, mode) {
    const queue = [];
    let running = false;
    let release;
    const done = new Promise((resolve) => { release = resolve; });
    const pump = () => {
      if (!queue.length) { release(); return; }
      const op = queue.shift();
      setTimeout(() => { op(); pump(); }, 0);
    };
    const tx = {
      start() { running = true; pump(); },
      done,
      objectStore() {
        const request = (run) => {
          const req = { result: undefined, onsuccess: null, onerror: null };
          queue.push(() => { req.result = run(); req.onsuccess?.(); });
          if (running && queue.length === 1) { /* the pump picks it up after the current op */ }
          return req;
        };
        return {
          get: (key) => request(() => data.get(key)),
          put: (value, key) => request(() => { stats.puts += 1; data.set(key, value); return key; }),
        };
      },
    };
    const ready = mode === "readwrite" ? writeChain : Promise.resolve();
    if (mode === "readwrite") writeChain = done;
    ready.then(() => tx.start());
    return tx;
  }

  const idb = {
    open(dbName) {
      const req = { onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, result: null };
      setTimeout(() => {
        const isNew = !dbs.has(dbName);
        if (isNew) dbs.set(dbName, new Map());
        const stores = dbs.get(dbName);
        req.result = {
          objectStoreNames: { contains: (n) => stores.has(n) },
          createObjectStore: (n) => { stores.set(n, new Map()); },
          transaction: (storeName, mode) => makeTransaction(stores.get(storeName), mode),
          close() {},
        };
        if (isNew) req.onupgradeneeded?.();
        req.onsuccess?.();
      }, 0);
      return req;
    },
  };
  return { idb, stats };
}

/* ---------- unreadable values are reported ---------- */

test("tryDecryptString reports success, plain legacy text, and failure", async () => {
  const a = make();
  const b = make();
  const stored = await a.encryptString("sk-secret");
  assert.deepEqual(await a.tryDecryptString(stored), { ok: true, value: "sk-secret" });
  assert.deepEqual(await a.tryDecryptString(""), { ok: true, value: "" });
  assert.deepEqual(await a.tryDecryptString("plain-old-key"), { ok: true, value: "plain-old-key" });
  const wrong = await b.tryDecryptString(stored);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.value, "");
  assert.equal((await a.tryDecryptString("enc:v1:garbage")).ok, false);
  assert.equal(await b.decryptString(stored), "", "decryptString still returns an empty string on failure");
});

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

test("loadSettingsWithStatus names the keys that could not be unlocked, and loadSettings is unchanged", async () => {
  const other = make();
  const mine = make();
  const storage = fakeStorage({
    reader_geminiApiKey: await other.encryptString("G-KEY"),
    reader_openaiApiKey: await mine.encryptString("O-KEY"),
  });
  const store = createSettingsStore({ app: "reader", encryption: mine, storage });
  const status = await store.loadSettingsWithStatus();
  assert.deepEqual(status.unreadable, ["geminiApiKey"]);
  assert.equal(status.unavailable, false);
  assert.equal(status.settings.geminiApiKey, "");
  assert.equal(status.settings.openaiApiKey, "O-KEY");
  const plain = await store.loadSettings();
  assert.equal(plain.geminiApiKey, "");
  assert.equal(plain.openaiApiKey, "O-KEY");
});

test("a key that was never entered is not reported as unreadable", async () => {
  const store = createSettingsStore({ app: "reader", encryption: make(), storage: fakeStorage() });
  assert.deepEqual((await store.loadSettingsWithStatus()).unreadable, []);
});

test("saving other settings does not overwrite a key that could not be unlocked", async () => {
  const other = make();
  const mine = make();
  const lost = await other.encryptString("G-KEY");
  const storage = fakeStorage({ reader_geminiApiKey: lost });
  const store = createSettingsStore({ app: "reader", encryption: mine, storage });
  await store.saveSettings({ theme: "aurora", geminiApiKey: "" }); // the form sends the empty value it was shown
  assert.equal(storage.data.reader_geminiApiKey, lost, "the stored value is kept");
  await store.saveSettings({ geminiApiKey: "NEW-KEY" });
  assert.equal((await store.loadSettings()).geminiApiKey, "NEW-KEY", "typing a new key replaces it");
});

test("clearing a key that can be unlocked still clears it", async () => {
  const mine = make();
  const storage = fakeStorage({ reader_geminiApiKey: await mine.encryptString("G-KEY") });
  const store = createSettingsStore({ app: "reader", encryption: mine, storage });
  await store.saveSettings({ geminiApiKey: "" });
  assert.equal(storage.data.reader_geminiApiKey, "");
});

/* ---------- no saving on a volatile key ---------- */

test("requirePersistentKey: without IndexedDB nothing is encrypted, and the error says why", async () => {
  delete globalThis.indexedDB;
  const vault = make({ requirePersistentKey: true });
  await assert.rejects(vault.encryptString("sk-secret"), (err) => err instanceof VaultUnavailableError && /cannot be saved/.test(err.message));
  assert.equal(await vault.encryptString(""), "", "an empty value needs no key");
});

test("requirePersistentKey: stored keys come back as unavailable, not as never entered", async () => {
  delete globalThis.indexedDB;
  const maker = make();
  const vault = make({ requirePersistentKey: true });
  const storage = fakeStorage({ reader_geminiApiKey: await maker.encryptString("G-KEY") });
  const store = createSettingsStore({ app: "reader", encryption: vault, storage });
  const status = await store.loadSettingsWithStatus();
  assert.equal(status.unavailable, true);
  assert.equal(status.settings.geminiApiKey, "");
  await assert.rejects(store.saveSettings({ openaiApiKey: "O-KEY" }), /Secure key storage is not available/);
  assert.equal(storage.data.reader_openaiApiKey, undefined, "nothing is written");
});

test("by default the vault still falls back to a key in memory", async () => {
  delete globalThis.indexedDB;
  const vault = make();
  assert.equal(await vault.decryptString(await vault.encryptString("x")), "x");
});

/* ---------- one master key ---------- */

test("two contexts that create the master key at once end up with one key", async () => {
  const { idb, stats } = fakeIndexedDb();
  globalThis.indexedDB = idb;
  const opts = { dbName: name("shared"), storeName: "keys", keyId: "master", prefix: "enc:v1:" };
  const a = createVault(opts);
  const b = createVault(opts);
  await Promise.all([a.getMasterKey(), b.getMasterKey()]);
  assert.equal(stats.puts, 1, "exactly one key is stored");
  const stored = await a.encryptString("sk-secret");
  assert.equal(await b.decryptString(stored), "sk-secret", "both contexts use the same key");
});

test("a key that already exists is reused and nothing is written", async () => {
  const { idb, stats } = fakeIndexedDb();
  globalThis.indexedDB = idb;
  const opts = { dbName: name("shared"), storeName: "keys", keyId: "master", prefix: "enc:v1:" };
  const first = createVault(opts);
  const stored = await first.encryptString("sk-secret");
  assert.equal(stats.puts, 1);
  const second = createVault(opts);
  assert.equal(await second.decryptString(stored), "sk-secret");
  assert.equal(stats.puts, 1);
});

/* ---------- the settings page says so ---------- */

import { mountSettings } from "../shared/ui/settings.js";
import { FakeDocument, byClass } from "./dom-fake.mjs";

async function mountWith(store) {
  const doc = new FakeDocument();
  const container = doc.createElement("div");
  await mountSettings({ container, store, config: { title: "t", toggles: [] } });
  return { container, notice: byClass(container, "unlock-notice")[0] };
}

test("the settings page says a saved key could not be unlocked, naming it", async () => {
  const other = make();
  const mine = make();
  const store = createSettingsStore({ app: "reader", encryption: mine, storage: fakeStorage({ reader_geminiApiKey: await other.encryptString("G-KEY") }) });
  const { notice } = await mountWith(store);
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /Your saved key could not be unlocked\. Please enter it again: Gemini\./);
});

test("the settings page shows no notice when every key can be read", async () => {
  const mine = make();
  const store = createSettingsStore({ app: "reader", encryption: mine, storage: fakeStorage({ reader_geminiApiKey: await mine.encryptString("G-KEY") }) });
  const { notice } = await mountWith(store);
  assert.equal(notice.hidden, true);
  assert.equal(notice.textContent, "");
});

test("the settings page says when secure key storage is not available", async () => {
  delete globalThis.indexedDB;
  const maker = make();
  const store = createSettingsStore({
    app: "reader",
    encryption: make({ requirePersistentKey: true }),
    storage: fakeStorage({ reader_geminiApiKey: await maker.encryptString("G-KEY") }),
  });
  const { notice } = await mountWith(store);
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /Secure key storage is not available in this browser profile, so keys cannot be saved\./);
});

test("a store without status support still mounts, with no notice", async () => {
  const store = { loadSettings: async () => ({}), saveSettings: async (p) => p };
  const { notice } = await mountWith(store);
  assert.equal(notice.hidden, true);
});
