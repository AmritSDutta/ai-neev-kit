// The parts of the Topics page that are not the graph: the header, the top terms, the glossary, the details of a topic, and
// the list of saved graphs. Every value is put in with textContent. Nothing here builds HTML.

import { el } from "../../shared/ui/dom.js";
import { normalizeForMatch } from "../../shared/ontology/text.js";
import { relationLabel } from "./graph.js";

const byLabel = (a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }) || (a.key < b.key ? -1 : 1);

/** A short local date and time for a saved graph. */
export function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Notes about how the graph was built, as plain sentences. */
export function notesFor(record) {
  const notes = [];
  if (record.source.short) notes.push("This page had fewer than 5 topics.");
  if (record.source.truncated) notes.push(`Only the first ${record.source.analyzedChars.toLocaleString("en-US")} characters of the page were sent to the model. Counts use the whole page text.`);
  if (!record.relations.length) notes.push("No relations were found between these topics, so the graph shows only the topics.");
  if (record.dropped > 0) notes.push(`${record.dropped} suggested ${record.dropped === 1 ? "topic was" : "topics were"} left out because ${record.dropped === 1 ? "it is" : "they are"} not on the page.`);
  return notes;
}

/** The page title, its address, and the notes. */
export function renderHeader(doc, container, record, { saved }) {
  const title = el(doc, "h2", "graph-title", record.source.title || "(untitled page)");
  const address = el(doc, "p", "graph-address muted", record.source.url);
  const status = el(doc, "p", "graph-status", saved ? "Saved on this device." : "Not saved yet. Click Save to keep it.");
  const list = el(doc, "ul", "graph-notes");
  for (const note of notesFor(record)) list.append(el(doc, "li", "", note));
  container.replaceChildren(title, address, status, ...(list.children.length ? [list] : []));
}

/** The topics, most important first, with how often each occurs. A topic can be selected from here too. */
export function renderTopTerms(doc, container, record, { selected = new Set(), onToggle = () => {} } = {}) {
  const terms = [...record.terms].sort((a, b) => b.score - a.score || b.count - a.count || byLabel(a, b));
  const chips = terms.map((t) => {
    const chip = el(doc, "button", `chip${selected.has(t.key) ? " chip-selected" : ""}`);
    chip.type = "button";
    chip.setAttribute("aria-pressed", selected.has(t.key) ? "true" : "false");
    chip.append(el(doc, "span", "chip-label", t.label), el(doc, "span", "chip-count", `${t.count}`));
    chip.setAttribute("aria-label", `${t.label}, mentioned ${t.count} ${t.count === 1 ? "time" : "times"}`);
    chip.addEventListener("click", () => onToggle(t.key));
    return chip;
  });
  container.replaceChildren(...chips);
}

/** The glossary, alphabetical, filtered by `query` (matched on the label and the definition, ignoring case). */
export function renderGlossary(doc, container, record, { query = "", selected = new Set(), onToggle = () => {} } = {}) {
  const needle = normalizeForMatch(query);
  const terms = record.terms.filter((t) => !needle || normalizeForMatch(`${t.label} ${t.definition}`).includes(needle)).sort(byLabel);
  if (!terms.length) {
    container.replaceChildren(el(doc, "p", "empty muted", needle ? "No topic matches this search." : "No topics."));
    return;
  }
  const items = terms.map((t) => {
    const entry = el(doc, "li", `glossary-item${selected.has(t.key) ? " glossary-selected" : ""}`);
    const button = el(doc, "button", "glossary-button");
    button.type = "button";
    button.setAttribute("aria-pressed", selected.has(t.key) ? "true" : "false");
    const head = el(doc, "span", "glossary-head");
    head.append(el(doc, "strong", "glossary-term", t.label), el(doc, "span", "badge", t.definitionFrom === "page" ? "from the page" : "from the model"));
    button.append(head, el(doc, "span", "glossary-definition", t.definition));
    button.addEventListener("click", () => onToggle(t.key));
    entry.append(button);
    return entry;
  });
  const list = el(doc, "ul", "glossary-list");
  list.append(...items);
  container.replaceChildren(list);
}

/** The details of one topic: its definition and each relation it takes part in, with the sentence that shows it. */
export function renderDetails(doc, container, record, key) {
  const term = record.terms.find((t) => t.key === key);
  if (!term) {
    container.replaceChildren(el(doc, "p", "empty muted", "Select a topic in the graph, the top terms, or the glossary to see its details."));
    return;
  }
  const label = new Map(record.terms.map((t) => [t.key, t.label]));
  const head = el(doc, "h3", "details-title", term.label);
  const facts = el(doc, "p", "details-facts muted", `Mentioned ${term.count} ${term.count === 1 ? "time" : "times"}${term.inTitle ? ", and it is in the page title" : ""}.`);
  const definition = el(doc, "p", "details-definition", term.definition);
  const source = el(doc, "p", "details-source muted", term.definitionFrom === "page" ? "A sentence from the page." : "Written by the model.");
  const parts = [head, facts, definition, source];
  const notes = record.annotations?.[key] ?? [];
  if (notes.length) {
    const list = el(doc, "ul", "annotation-list");
    for (const item of notes) list.append(el(doc, "li", "annotation-item", item));
    parts.push(el(doc, "h4", "details-subtitle", "Annotations"), list, el(doc, "p", "annotation-source muted", "General knowledge, not from this page."));
  }
  const all = record.relations.filter((r) => r.from === key || r.to === key);
  parts.push(el(doc, "h4", "details-subtitle", all.length ? "Relations" : "No relations found for this topic."));
  if (all.length) {
    const list = el(doc, "ul", "relation-list");
    for (const r of all) {
      const row = el(doc, "li", "relation-item");
      row.append(
        el(doc, "p", "relation-line", `${label.get(r.from)}  ${relationLabel(r.type)}  ${label.get(r.to)}`),
        r.origin === "page"
          ? el(doc, "blockquote", "relation-evidence", r.evidence)
          : el(doc, "p", "relation-general muted", "General knowledge, not stated on this page."),
      );
      list.append(row);
    }
    parts.push(list);
  }
  container.replaceChildren(...parts);
}

/**
 * The saved graphs, newest first. `current` is the id of the open graph, if it is a saved one.
 * @param {{ id: string, title: string, url: string, savedAt: string, termCount: number }[]} items
 */
export function renderSaved(doc, container, items, { currentId = null, onOpen = () => {}, onDelete = () => {} } = {}) {
  if (!items.length) {
    container.replaceChildren(el(doc, "p", "empty muted", "No saved graphs yet. Analyze a page, then click Save."));
    return;
  }
  const list = el(doc, "ul", "saved-list");
  for (const item of items) {
    const row = el(doc, "li", `saved-item${item.id === currentId ? " saved-current" : ""}`);
    const open = el(doc, "button", "saved-open");
    open.type = "button";
    open.append(el(doc, "strong", "saved-title", item.title || "(untitled page)"), el(doc, "span", "saved-url muted", item.url), el(doc, "span", "saved-meta muted", `${item.termCount} topics · ${formatDate(item.savedAt)}`));
    open.addEventListener("click", () => onOpen(item.id));
    const remove = el(doc, "button", "danger saved-delete", "Delete");
    remove.type = "button";
    remove.setAttribute("aria-label", `Delete the saved graph for ${item.title || item.url}`);
    remove.addEventListener("click", () => onDelete(item.id));
    row.append(open, remove);
    list.append(row);
  }
  container.replaceChildren(list);
}

/** What Study is doing, shown while it works. */
export function renderStudyBusy(doc, container) {
  container.replaceChildren(el(doc, "p", "empty muted", "Asking the model for questions…"));
}

/** The questions as plain text for Copy all: one numbered question per line. */
export const questionsText = (items) => items.map((q, i) => `${i + 1}. ${q.question}`).join("\n");

/**
 * The reading links as plain text for Copy all: for each topic that has links, its name on one line, then one line per link
 * (`- Title: address`), with a blank line between topics. Only the addresses the search provider returned, as normalized.
 */
export function linksText(groups) {
  return groups
    .filter((g) => g.links?.length)
    .map((g) => `${g.query}\n${g.links.map((l) => `- ${l.title}: ${l.url}`).join("\n")}`)
    .join("\n\n");
}

function columnHead(doc, title, copyAll) {
  const head = el(doc, "div", "study-column-head");
  head.append(el(doc, "h3", "study-heading", title));
  if (copyAll) head.append(copyAll);
  return head;
}

function copyAllButton(doc, label, text, what, onCopy) {
  const button = el(doc, "button", "study-copy-all", "Copy all");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => onCopy(text, what));
  return button;
}

/**
 * The result of a Study run, in two columns: the questions (each with the topics it is about and a Copy button, and Copy all for the
 * whole list), and the reading links grouped by the topic searched for (with Copy all for the whole list). Links are plain anchors to
 * `http` and `https` addresses that the search provider returned; they open in a new tab and are never fetched here.
 * @param {object} result from `runStudy`
 * @param {Map<string, string>} labels topic key -> label
 * @param {{ onSelect?: (key: string) => void, onCopy?: (text: string, what: string) => void }} [handlers]
 */
/** The line under the questions heading that says how the rating went, or null when there is nothing to say. */
export function scoringNote(scores, items) {
  if (!scores || scores.none) return null;
  if (scores.off) return items.length ? "Set a decision model in Settings to rank these questions." : null;
  if (scores.pending) return "Rating the questions…";
  if (scores.error) return `Scoring failed: ${scores.error}. The questions are shown unscored.`;
  if (scores.unscored > 0) return scores.unscored === 1 ? "1 question could not be scored." : `${scores.unscored} questions could not be scored.`;
  return null;
}

/**
 * What an earlier draw of the Further reading groups in `container` left behind: whether there were any, and which one was open
 * (null when the reader had closed them all). The result is drawn again when the decision model has rated the questions, and that
 * redraw must not undo what the reader opened or closed in the meantime.
 */
function groupsBefore(container) {
  const before = { drawn: false, open: null };
  const walk = (node) => {
    for (const child of node?.children ?? []) {
      if (String(child.className).split(" ").includes("study-group")) {
        before.drawn = true;
        if (child.open) before.open = child.getAttribute("data-query");
      }
      walk(child);
    }
  };
  walk(container);
  return before;
}

/** The group to show open: the first at the start, otherwise the one the reader left open (none, if they closed them all). */
function groupToOpen(before, groups) {
  if (!before.drawn) return groups[0]?.query ?? null;
  if (before.open === null) return null;
  return groups.some((g) => g.query === before.open) ? before.open : groups[0]?.query ?? null;
}

export function renderStudy(doc, container, result, labels, { onSelect = () => {}, onCopy = () => {} } = {}) {
  const before = groupsBefore(container);
  const note = result.capped ? el(doc, "p", "study-note muted", "Deliberation used the 10 most frequent of the selected topics.") : null;

  const questions = el(doc, "div", "study-column study-column-questions");
  const items = result.questions.items ?? [];
  questions.append(columnHead(doc, "Questions to explore", items.length ? copyAllButton(doc, "Copy all the questions", questionsText(items), "all the questions", onCopy) : null));
  const note2 = scoringNote(result.scores, items);
  if (note2) questions.append(el(doc, "p", `study-scoring muted${result.scores?.error ? " study-scoring-error" : ""}`, note2));
  if (result.questions.error) {
    questions.append(el(doc, "p", "study-error", `Could not get questions: ${result.questions.error}`));
  } else if (!items.length) {
    questions.append(el(doc, "p", "empty muted", "The model did not suggest any usable questions. Try again."));
  } else {
    const list = el(doc, "ol", "study-questions");
    for (const item of items) {
      const row = el(doc, "li", "study-question");
      row.append(el(doc, "p", "study-question-text", item.question));
      const meta = el(doc, "div", "study-question-meta");
      if (item.score) {
        const badge = el(doc, "span", `study-score study-score-${item.score.tier}`, `${item.score.name} (${item.score.tier}/${item.score.outOf})`);
        badge.setAttribute("title", "Rated by the decision model for relevance and clarity");
        meta.append(badge);
      }
      for (const key of item.keys) {
        const chip = el(doc, "button", "chip chip-small", labels.get(key) ?? key);
        chip.type = "button";
        chip.setAttribute("aria-label", `Select the topic ${labels.get(key) ?? key}`);
        chip.addEventListener("click", () => onSelect(key));
        meta.append(chip);
      }
      const copy = el(doc, "button", "study-copy", "Copy");
      copy.type = "button";
      copy.setAttribute("aria-label", `Copy the question: ${item.question}`);
      copy.addEventListener("click", () => onCopy(item.question, "the question"));
      meta.append(copy);
      row.append(meta);
      list.append(row);
    }
    questions.append(list);
  }

  const links = el(doc, "div", "study-column study-column-links");
  const text = result.links.groups ? linksText(result.links.groups) : "";
  links.append(columnHead(doc, "Further reading", text ? copyAllButton(doc, "Copy all the links", text, "all the links", onCopy) : null));
  if (result.links.off) {
    links.append(el(doc, "p", "empty muted", "Web search is off. Turn it on in Settings to see reading links."));
  } else if (result.links.error) {
    links.append(el(doc, "p", "study-error", `Could not search: ${result.links.error}`));
  } else {
    // One group open at a time: a topic's links sit under its "About ..." line, and opening one closes the others.
    // (Not <details name>: that needs Chrome 120, and the extensions support Chrome 116.)
    const openQuery = groupToOpen(before, result.links.groups);
    const nodes = [];
    for (const group of result.links.groups) {
      const box = el(doc, "details", "study-group");
      box.setAttribute("data-query", group.query);
      box.open = group.query === openQuery;
      nodes.push(box);
      box.addEventListener("toggle", () => {
        if (!box.open) return;
        for (const other of nodes) if (other !== box) other.open = false;
      });
      const note = group.error ? " · search failed" : !group.links.length ? " · no links" : "";
      box.append(el(doc, "summary", "study-query", `About ${group.query}${note}`));
      links.append(box);
      if (group.error) box.append(el(doc, "p", "study-error", `The search failed: ${group.error}`));
      else if (!group.links.length) box.append(el(doc, "p", "empty muted", "No links were found."));
      else {
        const list = el(doc, "ul", "study-links");
        for (const link of group.links) {
          const item = el(doc, "li", "study-link");
          const a = el(doc, "a", "study-link-title", link.title);
          a.setAttribute("href", link.url);
          a.setAttribute("target", "_blank");
          a.setAttribute("rel", "noopener noreferrer");
          item.append(a, el(doc, "span", "study-link-host muted", link.host));
          if (link.snippet) item.append(el(doc, "p", "study-link-snippet muted", link.snippet));
          list.append(item);
        }
        box.append(list);
      }
    }
  }

  const columns = el(doc, "div", "study-columns");
  columns.append(questions, links);
  container.replaceChildren(...(note ? [note] : []), columns);
}
