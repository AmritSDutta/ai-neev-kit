// Saved notes in chrome.storage.local under "reader_notes". `storage` has promise get/set like chrome.storage.local.

import { storedName } from "../shared/data/storage-names.js";

export const NOTES_KEY = storedName("reader", "notes");
export const VISIBLE_NOTES = 10;
export const MAX_STORED_NOTES = 100;
/** The section of the settings page that lists the notes. */
export const NOTES_HASH = "#notes";

const clip = (value, max) => String(value ?? "").slice(0, max);

function clean(entry) {
  if (!entry || typeof entry !== "object") return null;
  if (typeof entry.createdAt !== "string") return null;
  return {
    title: clip(entry.title, 300),
    url: clip(entry.url, 2000),
    answer: clip(entry.answer, 20000),
    createdAt: entry.createdAt,
  };
}

export function createNotes({ storage, now = () => new Date().toISOString() }) {
  async function readAll() {
    const stored = (await storage.get([NOTES_KEY]))?.[NOTES_KEY];
    return (Array.isArray(stored) ? stored : []).map(clean).filter(Boolean);
  }

  return {
    /** How many notes are stored. */
    async count() {
      return (await readAll()).length;
    },
    /** Every stored note, newest first. */
    async listAll() {
      return (await readAll()).reverse();
    },
    /** Deletes the first note saved at `createdAt`. Resolves to true when one was deleted. */
    async remove(createdAt) {
      const all = await readAll();
      const index = all.findIndex((n) => n.createdAt === createdAt);
      if (index < 0) return false;
      all.splice(index, 1);
      await storage.set({ [NOTES_KEY]: all });
      return true;
    },
    /** Deletes every note. */
    async clear() {
      await storage.set({ [NOTES_KEY]: [] });
    },
    /** The 10 most recent notes, newest first. */
    async list() {
      return (await readAll()).slice(-VISIBLE_NOTES).reverse();
    },
    /** Saves `{ title, url, answer }` and returns the stored note, or null when the answer is empty. */
    async add({ title, url, answer }) {
      if (!String(answer ?? "").trim()) return null;
      const note = clean({ title, url, answer, createdAt: now() });
      const all = await readAll();
      all.push(note);
      await storage.set({ [NOTES_KEY]: all.slice(-MAX_STORED_NOTES) });
      return note;
    },
  };
}
