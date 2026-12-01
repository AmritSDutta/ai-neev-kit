// The saved-notes section at the bottom of the reader settings page. DOM only; `notes` and `confirm` are passed in.

import { docOf, el } from "../shared/ui/dom.js";
import { renderNotes } from "./notes-view.js";

/**
 * @param {object} options
 * @param {HTMLElement} options.container Receives the section. Its id should be "notes" so `options.html#notes` scrolls to it.
 * @param {ReturnType<import("./notes.js").createNotes>} options.notes
 * @param {(message: string) => boolean} options.confirm Asks before every note is deleted.
 * @returns {{ refresh(): Promise<void> }}
 */
export function mountNotesSection({ container, notes, confirm }) {
  const doc = docOf(container);
  const heading = el(doc, "h2", "", "Saved notes");
  const status = el(doc, "p", "muted notes-status");
  status.setAttribute("role", "status");
  const clearAll = el(doc, "button", "", "Clear all notes");
  clearAll.type = "button";
  const list = el(doc, "div", "notes-list");
  const actions = el(doc, "div", "actions");
  actions.append(clearAll);
  container.replaceChildren(heading, status, actions, list);

  async function refresh() {
    const all = await notes.listAll();
    status.textContent = all.length === 1 ? "1 saved note." : `${all.length} saved notes.`;
    clearAll.disabled = all.length === 0;
    renderNotes({
      container: list,
      notes: all,
      onDelete: async (note) => {
        await notes.remove(note.createdAt);
        await refresh();
      },
    });
  }

  clearAll.addEventListener("click", async () => {
    const count = await notes.count();
    if (!count || !confirm(`Delete all ${count} saved notes? This cannot be undone.`)) return;
    await notes.clear();
    await refresh();
  });

  return { refresh };
}
