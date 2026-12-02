// Saved topic graphs. One graph per page: saving the same page again replaces its graph. At most 100 graphs.
//
// The store keeps rows `{ urlKey, savedAt, record }` in a backend. The backend is a few async calls (`all`, `put`, `remove`,
// `clear`), so the rules here (replace, the cap, ignoring a record that no longer validates) run the same on IndexedDB and on
// the in-memory backend the tests use. IndexedDB belongs to the extension's own origin, so a web page cannot read it.

import { validateRecord } from "../../shared/ontology/model.js";

export const MAX_SAVED_GRAPHS = 100;
export const FULL_MESSAGE = `You have ${MAX_SAVED_GRAPHS} saved topic graphs. Delete one to save another.`;
const DB_NAME = "ai_neev_kit_reader_topics";
const STORE_NAME = "graphs";

/** A backend that keeps rows in memory. Used by tests, and as a stand-in when IndexedDB is unavailable. */
export function createMemoryBackend() {
  const rows = new Map();
  return {
    async all() { return [...rows.values()].map((r) => structuredClone(r)); },
    async put(row) { rows.set(row.urlKey, structuredClone(row)); },
    async remove(urlKey) { rows.delete(urlKey); },
    async clear() { rows.clear(); },
  };
}

const request = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

/** A backend on IndexedDB, in this page's own origin. */
export function createIdbBackend(idb = globalThis.indexedDB) {
  if (!idb) throw new Error("Saving is not available: this browser profile has no IndexedDB.");
  let dbPromise = null;
  const open = () => {
    dbPromise ??= new Promise((resolve, reject) => {
      const req = idb.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME, { keyPath: "urlKey" });
      };
      req.onsuccess = () => {
        const db = req.result;
        // Another tab or a newer version wants to change or delete the database: let go of it, and open it again when next needed.
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error("IndexedDB open blocked"));
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
    return dbPromise;
  };
  const run = async (mode, fn) => {
    const db = await open();
    const tx = db.transaction(STORE_NAME, mode);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("The save was cancelled."));
    });
    const result = await fn(tx.objectStore(STORE_NAME));
    await done;
    return result;
  };
  return {
    all: () => run("readonly", (store) => request(store.getAll())),
    put: (row) => run("readwrite", (store) => request(store.put(row))).then(() => undefined),
    remove: (urlKey) => run("readwrite", (store) => request(store.delete(urlKey))).then(() => undefined),
    clear: () => run("readwrite", (store) => request(store.clear())).then(() => undefined),
  };
}

/**
 * @param {object} [options]
 * @param {object} [options.backend] `{ all, put, remove, clear }`. Defaults to IndexedDB.
 * @param {() => Date} [options.now]
 * @param {(message: string) => void} [options.warn] Called for a stored record that fails validation.
 */
export function createGraphStore({ backend, now = () => new Date(), warn = (m) => console.warn(m) } = {}) {
  const store = backend ?? createIdbBackend();

  /** Rows whose record still validates. A record that does not is ignored, with a warning. */
  async function validRows() {
    const rows = (await store.all()) ?? [];
    const good = [];
    for (const row of rows) {
      if (row && typeof row.urlKey === "string" && typeof row.savedAt === "string" && validateRecord(row.record)) good.push(row);
      else warn("A saved topic graph was ignored because it is not a valid record.");
    }
    return good;
  }

  return {
    /** Summaries of the saved graphs, newest first. */
    async list() {
      const rows = await validRows();
      rows.sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : a.urlKey < b.urlKey ? -1 : 1));
      return rows.map((r) => ({ id: r.record.id, title: r.record.source.title, url: r.record.source.url, savedAt: r.savedAt, termCount: r.record.terms.length }));
    },
    /** The record with this id, or null. */
    async get(id) {
      const row = (await validRows()).find((r) => r.record.id === id);
      return row ? structuredClone(row.record) : null;
    },
    /** Saves a record. The same page (same `urlKey`) is replaced. Throws a plain message when the store is full or the record is not valid. */
    async put(record) {
      if (!validateRecord(record)) throw new Error("This topic graph cannot be saved because it is not valid.");
      const rows = await validRows();
      const key = record.source.url;
      const replaced = rows.some((r) => r.urlKey === key);
      if (!replaced && rows.length >= MAX_SAVED_GRAPHS) throw new Error(FULL_MESSAGE);
      await store.put({ urlKey: key, savedAt: now().toISOString(), record: structuredClone(record) });
      return { replaced };
    },
    async remove(id) {
      const row = (await validRows()).find((r) => r.record.id === id);
      if (row) await store.remove(row.urlKey);
      return Boolean(row);
    },
    async clear() { await store.clear(); },
    async count() { return (await validRows()).length; },
  };
}
