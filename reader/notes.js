// Saved notes in chrome.storage.local under "readerNotes". `storage` has promise get/set like chrome.storage.local.

export const NOTES_KEY = "readerNotes";
export const VISIBLE_NOTES = 10;
export const MAX_STORED_NOTES = 100;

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
