// The saved notes list. DOM only, no chrome.* here. Note values are set with textContent.

import { docOf, el } from "../shared/ui/dom.js";

const PREVIEW_CHARS = 140;

/** Renders the notes (already limited to the most recent). */
export function renderNotes({ container, notes }) {
  const doc = docOf(container);
  if (!notes.length) {
    container.replaceChildren(el(doc, "p", "muted", "No saved notes yet. Use Save note under an answer."));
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
    return row;
  });
  container.replaceChildren(...items);
}
