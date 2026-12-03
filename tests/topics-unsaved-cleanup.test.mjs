// Spec topics-unsaved-cleanup: an unsaved analysis can be discarded, and Delete all removes it too.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createDraftStore, DRAFT_KEY } from "../reader/ontology/draft.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const page = read("reader/ontology.html");
const script = read("reader/ontology.js");
const body = (start, end) => script.slice(script.indexOf(start), script.indexOf(end, script.indexOf(start) + start.length));

test("Discard sits next to Save, hidden until the open graph is the unsaved analysis, and says what it removes", () => {
  assert.match(page, /<button id="save" type="button" class="primary">Save<\/button>\s*<button id="discard" type="button" title="Remove this unsaved analysis\. Saved graphs are not touched\." hidden>Discard<\/button>/);
  assert.match(script, /function isDraftOpen\(\) \{\s*return Boolean\(state\.record && state\.draftId && state\.record\.id === state\.draftId && !state\.saved\);/);
  assert.match(script, /function drawDiscard\(\) \{\s*\$\("discard"\)\.hidden = !isDraftOpen\(\);/);
  assert.match(body("function markSaved(saved)", "\n  }\n"), /drawDiscard\(\);/, "it follows Save and Delete");
  assert.match(body("function showNothing()", "\n  }\n"), /drawDiscard\(\);/);
});

test("the page knows which graph is the unsaved analysis: the one it loaded first, or the one the side panel just wrote", () => {
  assert.match(script, /if \(draft\) \{\s*state\.draftId = draft\.id;\s*show\(draft/);
  assert.match(body("drafts.onChanged(async (record) => {", "\n  });"), /state\.draftId = record\.id;\s*say\(""\);\s*show\(record/);
});

test("Discard removes only the unsaved analysis, then shows the newest saved graph or the empty page, and says so", () => {
  const discard = body('$("discard").addEventListener("click"', "\n  });");
  assert.match(discard, /if \(!isDraftOpen\(\)\) return;/);
  assert.match(discard, /state\.draftId = null;[^\n]*\n\s*try \{\s*await drafts\.clear\(\);/, "the id goes first, so the change it causes is not taken for another page's");
  assert.match(discard, /await showNextAfterDraft\("The unsaved analysis was discarded\."\);/);
  assert.doesNotMatch(discard, /graphs\.(clear|remove)/, "saved graphs are not touched");
  assert.doesNotMatch(discard, /confirm\(/, "no question: analyzing again brings it back");
  const next = body("async function showNextAfterDraft(message)", "\n  }\n");
  assert.match(next, /if \(items\.length\) await openSaved\(items\[0\]\.id\);\s*else showNothing\(\);\s*say\(message, "ok"\);/);
});

test("Delete all asks first, then removes the saved graphs and the unsaved analysis, and shows nothing", () => {
  const all = body('$("clear-all").addEventListener("click"', "\n  });");
  assert.match(all, /window\.confirm\("Delete all saved topic graphs and the unsaved analysis\? This cannot be undone\."\)/);
  assert.match(all, /if \(graphs\) await graphs\.clear\(\);\s*state\.draftId = null;\s*await drafts\.clear\(\);\s*showNothing\(\);/);
  assert.match(all, /say\("All saved graphs and the unsaved analysis were deleted\.", "ok"\);/);
  assert.match(script, /\$\("clear-all"\)\.disabled = items\.length === 0 && !state\.draftId;/, "usable while only an unsaved analysis is left");
});

test("when another Topics page clears the unsaved analysis, a page showing it moves on too", () => {
  const changed = body("drafts.onChanged(async (record) => {", "\n  });");
  assert.match(changed, /if \(!record\) \{\s*[^\n]*\n\s*const wasOpen = isDraftOpen\(\);\s*state\.draftId = null;\s*if \(wasOpen\) await showNextAfterDraft\("The unsaved analysis was cleared\."\);\s*else drawSaved\(\);\s*return;/);
});

test("the draft store's clear removes the session value, and a listener hears it as no draft", async () => {
  const data = { [DRAFT_KEY]: { any: 1 } };
  const listeners = [];
  const area = { get: async (k) => ({ [k]: data[k] }), set: async (v) => Object.assign(data, v), remove: async (k) => { delete data[k]; } };
  const drafts = createDraftStore({ area, changes: { addListener: (fn) => listeners.push(fn) } });
  const heard = [];
  drafts.onChanged((record) => heard.push(record));
  await drafts.clear();
  assert.equal(DRAFT_KEY in data, false);
  for (const fn of listeners) fn({ [DRAFT_KEY]: { oldValue: { any: 1 } } }, "session");
  assert.deepEqual(heard, [null]);
  assert.equal(await drafts.load(), null);
});
