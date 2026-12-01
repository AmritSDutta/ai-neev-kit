// The saved notes list. DOM only, no chrome.* here. Note values are set with textContent.

import { docOf, el } from "../shared/ui/dom.js";

const PREVIEW_CHARS = 140;

const noteCount = (count) => (Number.isInteger(count) && count > 0 ? count : 0);

/** The tooltip and accessible name of the side panel's notes button. */
export function notesButtonLabel(count) {
  return `Saved notes (${noteCount(count)})`;
}

/** The notes button itself, in the header: an icon and the count. */
export function notesButtonText(count) {
  return `📝 ${noteCount(count)}`;
}

/** Renders the notes. With `onDelete(note)`, each note gets a Delete button. */
export function renderNotes({ container, notes, onDelete }) {
  const doc = docOf(container);
  if (!notes.length) {
    container.replaceChildren(el(doc, "p", "muted", "No saved notes yet. Use the ☆ under an answer."));
    return;
  }
  const items = notes.map((note) => {
    const row = el(doc, "details", "note");
    const summary = el(doc, "summary");
    summary.append(el(doc, "span", "note-title", note.title || note.url || "(untitled)"));
    summary.append(el(doc, "span", "badge note-date", note.createdAt));
    summary.append(el(doc, "span", "muted note-preview", note.answer.length > PREVIEW_CHARS ? `${note.answer.slice(0, PREVIEW_CHARS)}…` : note.answer));
    row.append(summary);
    if (note.url) row.append(el(doc, "p", "note-url muted", note.url));
    row.append(el(doc, "p", "note-answer", note.answer));
    if (onDelete) {
      const remove = el(doc, "button", "note-delete", "Delete");
      remove.type = "button";
      remove.addEventListener("click", () => onDelete(note));
      row.append(remove);
    }
    return row;
  });
  container.replaceChildren(...items);
}
