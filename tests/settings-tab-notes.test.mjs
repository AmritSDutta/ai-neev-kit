// The options tab must not clear the conversation, and saved notes live on the settings page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createOptionsTabs, filterActivations } from "../shared/ui/options-tab.js";
import { createNotes, NOTES_KEY, NOTES_HASH } from "../reader/notes.js";
import { renderNotes, notesButtonLabel, notesButtonText } from "../reader/notes-view.js";
import { mountNotesSection } from "../reader/notes-section.js";
import { FakeDocument, byClass, findAll } from "./dom-fake.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const BASE = "chrome-extension://abc/options.html";
const flush = () => new Promise((r) => setTimeout(r, 0));

/** A fake extension API. `contexts` are the extension's open tab documents. */
function fakeExt({ contexts = [], createId = 42, onCreate } = {}) {
  const calls = [];
  return {
    calls,
    contexts,
    runtime: {
      getURL: (p) => `chrome-extension://abc/${p}`,
      getContexts: async (filter) => { calls.push(["getContexts", filter]); return contexts; },
    },
    tabs: {
      create: async (props) => { calls.push(["create", props]); onCreate?.(); return { id: createId }; },
      update: async (id, props) => { calls.push(["update", id, props]); return { id }; },
    },
  };
}

/* ---------- options tab ---------- */

test("Settings opens a new options tab when none is open, and remembers it", async () => {
  const ext = fakeExt();
  const tabs = createOptionsTabs({ ext });
  assert.equal(await tabs.open(), 42);
  assert.deepEqual(ext.calls.find((c) => c[0] === "create"), ["create", { url: BASE, active: true }]);
  assert.equal(await tabs.isOptionsTab(42), true);
  assert.equal(await tabs.isOptionsTab(7), false);
});

test("Settings focuses an options tab that is already open, and a hash moves it to a section without a new tab", async () => {
  const ext = fakeExt({ contexts: [{ contextType: "TAB", tabId: 9, documentUrl: BASE }, { contextType: "TAB", tabId: 3, documentUrl: "chrome-extension://abc/sidebar.html" }] });
  const tabs = createOptionsTabs({ ext });
  assert.equal(await tabs.open(), 9);
  assert.deepEqual(ext.calls.at(-1), ["update", 9, { active: true }]);
  assert.equal(await tabs.open(NOTES_HASH), 9);
  assert.deepEqual(ext.calls.at(-1), ["update", 9, { active: true, url: `${BASE}#notes` }]);
  assert.equal(ext.calls.some((c) => c[0] === "create"), false);
  assert.equal(await tabs.isOptionsTab(3), false, "another extension page is not the options page");
});

test("an options tab opened elsewhere is recognized once its page is loaded; forget drops a closed tab", async () => {
  const ext = fakeExt({ contexts: [{ tabId: 5, documentUrl: `${BASE}#notes` }] });
  const tabs = createOptionsTabs({ ext });
  assert.equal(await tabs.isOptionsTab(5), true);
  ext.contexts.length = 0;
  tabs.forget(5);
  assert.equal(await tabs.isOptionsTab(5), false);
});

test("bug condition: activating the options tab keeps the conversation; a page tab still clears it", async () => {
  // onActivated fires while tabs.create is still pending, as Chrome does.
  let activate;
  const ext = fakeExt({ onCreate: () => activate(42) });
  const tabs = createOptionsTabs({ ext });
  const switched = [];
  const onActivated = filterActivations({ optionsTabs: tabs, setTab: (id) => switched.push(id) });
  let during;
  activate = (id) => { during = onActivated(id); };
  await tabs.open();
  assert.equal(await during, false);
  assert.deepEqual(switched, [], "opening Settings is not a tab change");
  assert.equal(await onActivated(1), true, "back to the page: setTab runs (and is a no-op for the same tab in the panel)");
  assert.equal(await onActivated(2), true);
  assert.deepEqual(switched, [1, 2], "preservation: real page tabs still switch");
});

test("only the latest activation reaches setTab when checks overlap", async () => {
  let release;
  const slow = { isOptionsTab: (id) => (id === 1 ? new Promise((r) => { release = () => r(false); }) : Promise.resolve(false)) };
  const switched = [];
  const onActivated = filterActivations({ optionsTabs: slow, setTab: (id) => switched.push(id) });
  const first = onActivated(1);
  await onActivated(2);
  release();
  assert.equal(await first, false);
  assert.deepEqual(switched, [2]);
});

test("both side panels open Settings through the options-tab helper and filter activations", () => {
  for (const app of ["agent", "reader"]) {
    const src = read(`${app}/sidebar.js`);
    assert.match(src, /createOptionsTabs\(\{ ext: chrome \}\)/, app);
    assert.match(src, /filterActivations\(\{ optionsTabs(?:: ignoredTabs)?, setTab \}\)/, app); // the reader also ignores its Topics tab
    assert.match(src, /optionsTabs\.open\(\)/, app);
    assert.ok(!/onActivated\.addListener\([^)]*\)\s*=>\s*\{\s*if \(windowId === win\.id\) setTab/.test(src), `${app} still calls setTab directly`);
  }
});

/* ---------- notes store ---------- */

function memStorage(initial = {}) {
  const data = { ...initial };
  return { data, get: async (keys) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])), set: async (o) => Object.assign(data, o) };
}

async function seeded(n) {
  const storage = memStorage();
  let i = 0;
  const notes = createNotes({ storage, now: () => `2026-12-01T10:00:${String(i++).padStart(2, "0")}.000Z` });
  for (let k = 0; k < n; k++) await notes.add({ title: `T${k}`, url: "u", answer: `a${k}` });
  return { storage, notes };
}

test("notes: count, listAll newest first (not capped at 10), remove one, and clear all", async () => {
  const { storage, notes } = await seeded(12);
  assert.equal(await notes.count(), 12);
  const all = await notes.listAll();
  assert.equal(all.length, 12);
  assert.equal(all[0].title, "T11");
  assert.equal(await notes.remove(all[0].createdAt), true);
  assert.equal(await notes.count(), 11);
  assert.equal((await notes.listAll())[0].title, "T10");
  assert.equal(await notes.remove("missing"), false);
  await notes.clear();
  assert.equal(await notes.count(), 0);
  assert.deepEqual(storage.data[NOTES_KEY], []);
});

/* ---------- side panel: only a count ---------- */

test("the side panel shows only a 📝 N button, first in the header cluster, that opens the settings page at #notes", () => {
  assert.equal(notesButtonLabel(0), "Saved notes (0)");
  assert.equal(notesButtonLabel(7), "Saved notes (7)");
  assert.equal(notesButtonLabel(undefined), "Saved notes (0)");
  assert.equal(notesButtonText(7), "📝 7");
  assert.equal(notesButtonText(-1), "📝 0");
  const html = read("reader/sidebar.html");
  assert.match(html, /<div class="header-cluster">\s*<button id="open-notes" type="button" class="icon-button notes-button" aria-label="Saved notes \(0\)" title="Saved notes \(0\)">📝 0<\/button>\s*<button id="pause-tab"/);
  assert.ok(!/notes-bar/.test(html), "the bottom notes bar is gone");
  assert.ok(!/<h2>Saved notes<\/h2>|id="notes"/.test(html), "no notes list in the side panel");
  const src = read("reader/sidebar.js");
  assert.match(src, /optionsTabs\.open\(NOTES_HASH\)/);
  assert.match(src, /NOTES_KEY in changes\) showNotes\(\)/);
  assert.match(src, /notesButton\.textContent = notesButtonText\(count\);\s*notesButton\.setAttribute\("aria-label", notesButtonLabel\(count\)\);\s*notesButton\.setAttribute\("title", notesButtonLabel\(count\)\);/);
  assert.ok(!/renderNotes/.test(src));
  assert.equal(NOTES_HASH, "#notes");
});

/* ---------- settings page: list, delete, clear all ---------- */

test("the settings page lists every note at the bottom, with Delete and Clear all (confirmed)", async () => {
  assert.match(read("reader/options.html"), /<div id="root"><\/div>\s*<section id="notes"/);
  const { notes } = await seeded(3);
  const doc = new FakeDocument();
  const container = doc.createElement("section");
  const asked = [];
  let answer = false;
  const section = mountNotesSection({ container, notes, confirm: (m) => { asked.push(m); return answer; } });
  await section.refresh();
  assert.equal(findAll(container, (n) => n.tagName === "H2")[0].textContent, "Saved notes");
  assert.equal(byClass(container, "notes-status")[0].textContent, "3 saved notes.");
  assert.equal(byClass(container, "note").length, 3);

  byClass(container, "note-delete")[0].click();
  await flush(); await flush();
  assert.equal(await notes.count(), 2);
  assert.equal(byClass(container, "note").length, 2);

  const clearAll = findAll(container, (n) => n.tagName === "BUTTON" && n.textContent === "Clear all notes")[0];
  clearAll.click();
  await flush(); await flush();
  assert.equal(await notes.count(), 2, "declined confirmation deletes nothing");
  assert.match(asked[0], /Delete all 2 saved notes\?/);
  answer = true;
  clearAll.click();
  await flush(); await flush();
  assert.equal(await notes.count(), 0);
  assert.equal(byClass(container, "notes-status")[0].textContent, "0 saved notes.");
  assert.equal(clearAll.disabled, true);
  assert.match(container.textContent, /No saved notes yet/);
});

test("Delete buttons appear only when onDelete is given, and note text stays plain text", () => {
  const doc = new FakeDocument();
  const c = doc.createElement("div");
  const evil = '<img src=x onerror="alert(1)">';
  renderNotes({ container: c, notes: [{ title: evil, url: "", answer: evil, createdAt: "x" }] });
  assert.equal(byClass(c, "note-delete").length, 0);
  const deleted = [];
  renderNotes({ container: c, notes: [{ title: evil, url: "", answer: evil, createdAt: "x" }], onDelete: (n) => deleted.push(n.createdAt) });
  byClass(c, "note-delete")[0].click();
  assert.deepEqual(deleted, ["x"]);
  assert.equal(byClass(c, "note-answer")[0].textContent, evil);
  assert.equal(findAll(c, (n) => n.tagName === "IMG").length, 0);
});
