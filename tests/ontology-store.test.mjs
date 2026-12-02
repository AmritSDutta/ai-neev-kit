import test from "node:test";
import assert from "node:assert/strict";
import { createGraphStore, createMemoryBackend, createIdbBackend, MAX_SAVED_GRAPHS, FULL_MESSAGE } from "../reader/ontology/store.js";
import { createDraftStore, DRAFT_KEY } from "../reader/ontology/draft.js";
import { buildRecord } from "../shared/ontology/build.js";
import { validateRecord } from "../shared/ontology/model.js";
import { sessionPage } from "./ontology-fixtures.mjs";

const NAMES = ["session", "session timeout", "idle connection", "load balancer", "cookie", "proxy"];
let n = 0;
/** A valid record for the given address. */
function recordFor(url, id = `id-${++n}`, title = "A page") {
  return buildRecord({ candidates: NAMES, relations: [{ from: "session", to: "cookie", type: "uses" }, { from: "proxy", to: "load balancer", type: "related-to" }], snapshot: sessionPage({ url, title }), meta: { id, analyzedAt: "2026-12-02T00:00:00.000Z", provider: "p", model: "m" } });
}

const clock = (...times) => { let i = 0; return () => new Date(times[Math.min(i++, times.length - 1)]); };

/* ---------- the graph store ---------- */

test("a saved graph can be listed, opened, and deleted", async () => {
  const store = createGraphStore({ backend: createMemoryBackend(), now: clock("2026-12-02T10:00:00Z") });
  const record = recordFor("https://a.example/one", "id-a", "One");
  assert.deepEqual(await store.put(record), { replaced: false });
  assert.equal(await store.count(), 1);
  assert.deepEqual(await store.list(), [{ id: "id-a", title: "One", url: "https://a.example/one", savedAt: "2026-12-02T10:00:00.000Z", termCount: record.terms.length }]);
  assert.deepEqual(await store.get("id-a"), record);
  assert.equal(await store.get("nope"), null);
  assert.equal(await store.remove("id-a"), true);
  assert.equal(await store.remove("id-a"), false);
  assert.equal(await store.count(), 0);
});

test("saving the same page again replaces its graph and never makes a second one", async () => {
  const store = createGraphStore({ backend: createMemoryBackend() });
  await store.put(recordFor("https://a.example/one#top", "id-1", "Old"));
  const result = await store.put(recordFor("https://a.example/one#other", "id-2", "New"));
  assert.deepEqual(result, { replaced: true });
  const list = await store.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "id-2");
  assert.equal(list[0].title, "New");
  assert.equal(await store.get("id-1"), null);
});

test("two different pages are two graphs, newest first", async () => {
  const store = createGraphStore({ backend: createMemoryBackend(), now: clock("2026-12-02T10:00:00Z", "2026-12-02T11:00:00Z", "2026-12-02T09:00:00Z") });
  await store.put(recordFor("https://a.example/1", "id-1"));
  await store.put(recordFor("https://a.example/2", "id-2"));
  await store.put(recordFor("https://a.example/3", "id-3"));
  assert.deepEqual((await store.list()).map((i) => i.id), ["id-2", "id-1", "id-3"]);
});

test(`at most ${MAX_SAVED_GRAPHS} graphs are kept: a new page over the cap is refused, and a replacement still works`, async () => {
  const store = createGraphStore({ backend: createMemoryBackend() });
  for (let i = 0; i < MAX_SAVED_GRAPHS; i++) await store.put(recordFor(`https://a.example/${i}`, `id-${i}`));
  assert.equal(await store.count(), MAX_SAVED_GRAPHS);
  await assert.rejects(store.put(recordFor("https://a.example/new", "id-new")), (e) => e.message === FULL_MESSAGE);
  assert.equal(FULL_MESSAGE, "You have 100 saved topic graphs. Delete one to save another.");
  assert.equal(await store.count(), MAX_SAVED_GRAPHS);
  await store.put(recordFor("https://a.example/5", "id-replaced"));
  assert.equal(await store.count(), MAX_SAVED_GRAPHS);
  assert.ok(await store.get("id-replaced"));
  await store.remove("id-0");
  await store.put(recordFor("https://a.example/new", "id-new"));
  assert.ok(await store.get("id-new"));
});

test("a record that is not valid is refused on save", async () => {
  const store = createGraphStore({ backend: createMemoryBackend() });
  const bad = recordFor("https://a.example/x");
  bad.extra = "field";
  await assert.rejects(store.put(bad), /not valid/);
  await assert.rejects(store.put(null), /not valid/);
  assert.equal(await store.count(), 0);
});

test("a record of another version is refused when saving, and a stored one reads as no record", async () => {
  const store = createGraphStore({ backend: createMemoryBackend() });
  const old = recordFor("https://a.example/old", "id-old");
  old.version = 2;
  for (const rel of old.relations) { delete rel.origin; rel.level = 1; }
  await assert.rejects(store.put(old), /not valid/);
  assert.equal(await store.count(), 0);
});

test("a stored record that no longer validates is ignored with a warning, and the others still load", async () => {
  const backend = createMemoryBackend();
  const warnings = [];
  const store = createGraphStore({ backend, warn: (m) => warnings.push(m) });
  await store.put(recordFor("https://a.example/good", "id-good"));
  const broken = recordFor("https://a.example/broken", "id-broken");
  broken.version = 2;
  await backend.put({ urlKey: "https://a.example/broken", savedAt: "2026-12-02T00:00:00.000Z", record: broken });
  await backend.put({ urlKey: "https://a.example/junk", savedAt: "2026-12-02T00:00:00.000Z", record: { hello: "world" } });
  await backend.put({ urlKey: "https://a.example/nodate", record: recordFor("https://a.example/nodate") });
  assert.deepEqual((await store.list()).map((i) => i.id), ["id-good"]);
  assert.equal(await store.count(), 1);
  assert.equal(await store.get("id-broken"), null);
  assert.equal(warnings.length >= 3, true);
  assert.ok(warnings.every((w) => !w.includes("junk") && !w.includes("hello")), "a warning does not repeat what was stored");
});

test("clear removes every graph", async () => {
  const store = createGraphStore({ backend: createMemoryBackend() });
  await store.put(recordFor("https://a.example/1"));
  await store.put(recordFor("https://a.example/2"));
  await store.clear();
  assert.equal(await store.count(), 0);
  assert.deepEqual(await store.list(), []);
});

test("what comes back is a copy, so changing it does not change the saved graph", async () => {
  const store = createGraphStore({ backend: createMemoryBackend() });
  const record = recordFor("https://a.example/1", "id-1");
  await store.put(record);
  record.terms[0].label = "changed after saving";
  const opened = await store.get("id-1");
  assert.notEqual(opened.terms[0].label, "changed after saving");
  opened.terms[0].label = "changed after opening";
  assert.notEqual((await store.get("id-1")).terms[0].label, "changed after opening");
  assert.ok(validateRecord(await store.get("id-1")));
});

/* ---------- the IndexedDB backend, against a minimal fake ---------- */

function fakeIndexedDb() {
  const stores = new Map();
  const log = [];
  const dbs = [];
  const later = (fn) => setTimeout(fn, 0);
  return {
    log,
    dbs,
    open(name, version) {
      log.push(["open", name, version]);
      const req = {};
      const db = {
        close() { log.push(["close"]); },
        objectStoreNames: { contains: (s) => stores.has(s) },
        createObjectStore(s, options) { stores.set(s, { options, rows: new Map() }); log.push(["createObjectStore", s, options]); return {}; },
        transaction(s, mode) {
          log.push(["transaction", s, mode]);
          const tx = {};
          const table = stores.get(s);
          const reply = (value) => {
            const r = {};
            later(() => { r.result = value; r.onsuccess?.(); later(() => tx.oncomplete?.()); });
            return r;
          };
          tx.objectStore = () => ({
            getAll: () => reply([...table.rows.values()]),
            put: (row) => { table.rows.set(row[table.options.keyPath], row); return reply(row[table.options.keyPath]); },
            delete: (key) => { table.rows.delete(key); return reply(undefined); },
            clear: () => { table.rows.clear(); return reply(undefined); },
          });
          return tx;
        },
      };
      dbs.push(db);
      later(() => { req.result = db; req.onupgradeneeded?.(); req.onsuccess?.(); });
      return req;
    },
  };
}

test("the IndexedDB backend keeps rows by address in one object store and works through the same store rules", async () => {
  const idb = fakeIndexedDb();
  const store = createGraphStore({ backend: createIdbBackend(idb) });
  await store.put(recordFor("https://a.example/1", "id-1", "One"));
  await store.put(recordFor("https://a.example/1", "id-2", "One again"));
  await store.put(recordFor("https://a.example/2", "id-3", "Two"));
  assert.equal(await store.count(), 2);
  assert.ok(await store.get("id-2"));
  assert.equal(await store.get("id-1"), null);
  await store.remove("id-3");
  assert.equal(await store.count(), 1);
  await store.clear();
  assert.equal(await store.count(), 0);
  assert.deepEqual(idb.log.find((l) => l[0] === "createObjectStore"), ["createObjectStore", "graphs", { keyPath: "urlKey" }]);
  assert.equal(idb.log.filter((l) => l[0] === "open").length, 1, "the database is opened once");
});

test("the IndexedDB backend lets go of the database when another tab or version wants to change it, and opens it again after", async () => {
  const idb = fakeIndexedDb();
  const store = createGraphStore({ backend: createIdbBackend(idb) });
  await store.put(recordFor("https://a.example/v", "id-v"));
  assert.equal(typeof idb.dbs[0].onversionchange, "function");
  idb.dbs[0].onversionchange();
  assert.ok(idb.log.some((l) => l[0] === "close"), "the connection was closed");
  assert.equal(await store.count(), 1, "the next call opens the database again and still sees the data");
  assert.equal(idb.log.filter((l) => l[0] === "open").length, 2);
});

test("without IndexedDB, saving says so plainly", () => {
  assert.throws(() => createIdbBackend(undefined), /no IndexedDB/);
  assert.throws(() => createGraphStore({}), /no IndexedDB/);
});

/* ---------- the draft ---------- */

function fakeArea() {
  const data = {};
  return {
    data,
    get: async (key) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (obj) => Object.assign(data, structuredClone(obj)),
    remove: async (key) => { delete data[key]; },
  };
}

test("the draft is saved in session storage, read back, and cleared", async () => {
  const area = fakeArea();
  const drafts = createDraftStore({ area });
  assert.equal(await drafts.load(), null);
  const record = recordFor("https://a.example/d", "id-d");
  await drafts.save(record);
  assert.ok(DRAFT_KEY in area.data);
  assert.deepEqual(await drafts.load(), record);
  await drafts.clear();
  assert.equal(await drafts.load(), null);
});

test("a new analysis replaces the draft, and a draft that is not valid is never kept or read", async () => {
  const area = fakeArea();
  const drafts = createDraftStore({ area });
  await drafts.save(recordFor("https://a.example/1", "id-1"));
  await drafts.save(recordFor("https://a.example/2", "id-2"));
  assert.equal((await drafts.load()).id, "id-2");
  await assert.rejects(drafts.save({ nope: true }), /not valid/);
  assert.equal((await drafts.load()).id, "id-2");
  area.data[DRAFT_KEY] = { version: 9 };
  assert.equal(await drafts.load(), null);
});

test("the draft reports a change made by another page, and only in session storage", () => {
  const listeners = new Set();
  const changes = { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) };
  const drafts = createDraftStore({ area: fakeArea(), changes });
  const seen = [];
  const stop = drafts.onChanged((r) => seen.push(r?.id ?? null));
  const record = recordFor("https://a.example/c", "id-c");
  const fire = (list, area) => [...listeners].forEach((f) => f(list, area));
  fire({ [DRAFT_KEY]: { newValue: record } }, "session");
  fire({ [DRAFT_KEY]: { newValue: record } }, "local");
  fire({ other: { newValue: 1 } }, "session");
  fire({ [DRAFT_KEY]: { newValue: { bad: true } } }, "session");
  fire({ [DRAFT_KEY]: {} }, "session");
  assert.deepEqual(seen, ["id-c", null, null]);
  stop();
  assert.equal(listeners.size, 0);
  assert.doesNotThrow(() => createDraftStore({ area: fakeArea() }).onChanged(() => {})());
});
