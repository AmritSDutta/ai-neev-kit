// The unsaved analysis. The side panel writes it and the Topics page reads it. It lives in `chrome.storage.session`, which is
// kept in memory and cleared when the browser restarts, so an analysis you did not save never reaches the disk.

import { storedName } from "../../shared/data/storage-names.js";
import { validateRecord } from "../../shared/ontology/model.js";

export const DRAFT_KEY = storedName("reader", "ontologyDraft");

/**
 * @param {object} options
 * @param {object} options.area A storage area with `get`, `set`, and `remove` (`chrome.storage.session`).
 * @param {object} [options.changes] `chrome.storage.onChanged`, for `onChanged`.
 */
export function createDraftStore({ area, changes }) {
  return {
    /** Keeps this record as the draft, replacing any earlier one. */
    async save(record) {
      if (!validateRecord(record)) throw new Error("This analysis is not valid and was not kept.");
      await area.set({ [DRAFT_KEY]: record });
    },
    /** The draft, or null. A stored value that does not validate reads as no draft. */
    async load() {
      const stored = (await area.get(DRAFT_KEY))?.[DRAFT_KEY];
      return validateRecord(stored) ? stored : null;
    },
    async clear() {
      await area.remove(DRAFT_KEY);
    },
    /** Calls `fn(record | null)` when another page changes the draft. Returns a function that stops listening. */
    onChanged(fn) {
      if (!changes?.addListener) return () => {};
      const listener = (list, areaName) => {
        if (areaName !== "session" || !(DRAFT_KEY in list)) return;
        const value = list[DRAFT_KEY].newValue;
        fn(validateRecord(value) ? value : null);
      };
      changes.addListener(listener);
      return () => changes.removeListener?.(listener);
    },
  };
}
