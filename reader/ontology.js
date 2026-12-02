// The Topics page: opens the graph the side panel just built (the draft) or a saved one, shows it, and saves it on request.
// Everything shown comes from a validated record and is put on the page with textContent.

import { applyTheme } from "../shared/ui/theme.js";
import { buildGraph } from "../shared/ontology/model.js";
import { createReaderStore } from "./store.js";
import { createGraphStore } from "./ontology/store.js";
import { createDraftStore } from "./ontology/draft.js";
import { createStaticLayout } from "./ontology/layout-static.js";
import { createSelection } from "./ontology/interact.js";
import { createGraphView, VIEW } from "./ontology/graph.js";
import { renderHeader, renderTopTerms, renderGlossary, renderDetails, renderSaved, renderStudy, renderStudyBusy } from "./ontology/view.js";
import { runStudy } from "./ontology/study.js";
import { studyButtonState } from "./ontology/button-state.js";
import { LINK_LEVELS, loadLevel, saveLevel, readLevel } from "./ontology/links.js";

const $ = (id) => document.getElementById(id);

async function main() {
  const settingsStore = createReaderStore();
  let settings = await settingsStore.loadSettings();
  applyTheme(document, settings.theme);
  settingsStore.onChanged((next) => {
    settings = next;
    applyTheme(document, settings.theme); // a theme chosen in the side panel or the settings page
    drawStudyControls(); // a key added or removed changes whether Study can run
  });

  const message = $("message");
  const say = (text, kind = "") => {
    message.textContent = text;
    message.className = `topics-message${kind ? ` is-${kind}` : ""}`;
  };

  let graphs = null;
  try {
    graphs = createGraphStore();
  } catch (err) {
    say(err?.message || "Saving is not available in this browser profile.", "error");
  }
  const drafts = createDraftStore({ area: chrome.storage.session, changes: chrome.storage.onChanged });

  // how many levels of relation to draw: a preference of this page, remembered on this device
  const storage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const state = { record: null, saved: false, focusKey: null, query: "", graphView: null, study: null, maxLevel: loadLevel(storage) };
  const levelSelect = $("link-level");
  levelSelect.replaceChildren(...LINK_LEVELS.map(({ level, label }) => {
    const option = document.createElement("option");
    option.value = String(level);
    option.textContent = label;
    return option;
  }));
  levelSelect.value = String(state.maxLevel);
  const selection = createSelection({ onChange: onSelectionChange });
  const chosen = () => new Set(selection.keys);

  /* ---------- drawing ---------- */

  /** The Study button and its hint, from what is selected and what is set up. */
  function drawStudyControls() {
    const info = studyButtonState({
      hasRecord: Boolean(state.record),
      selected: selection.size,
      running: state.study !== null,
      providerReady: settingsStore.providerReady(settings),
    });
    $("study").textContent = info.label;
    $("study").disabled = info.disabled;
    $("study-hint").textContent = info.hint;
  }

  /** Stops a Study run in progress and clears what it showed. Nothing from Study is kept. */
  function resetStudy() {
    state.study?.controller.abort();
    state.study = null;
    $("study-results").replaceChildren();
  }

  async function study() {
    if (state.study) {
      // Cancel takes effect at once. A search that is already on its way cannot be recalled, and its answer is ignored below.
      resetStudy();
      drawStudyControls();
      return;
    }
    if (!state.record || !selection.size) return;
    settings = await settingsStore.loadSettings();
    if (!settingsStore.providerReady(settings)) {
      say("Set up a language model first: open Settings and add an API key.", "error");
      drawStudyControls();
      return;
    }
    say("");
    const controller = new AbortController();
    const mine = { controller };
    state.study = mine;
    renderStudyBusy(document, $("study-results"));
    drawStudyControls();
    try {
      const result = await runStudy({ record: state.record, keys: selection.keys, settings, signal: controller.signal });
      if (controller.signal.aborted || state.study !== mine) return; // cancelled, or another graph was opened meanwhile
      const labels = new Map(state.record.terms.map((t) => [t.key, t.label]));
      renderStudy(document, $("study-results"), result, labels, {
        onSelect: (key) => { if (!selection.has(key)) selection.toggle(key); },
        onCopy: (text) => copy(text),
      });
    } catch (err) {
      if (!controller.signal.aborted && state.study === mine) {
        $("study-results").replaceChildren();
        say(err?.message || "Study failed.", "error");
      }
    } finally {
      if (state.study === mine) {
        state.study = null;
        drawStudyControls();
      }
    }
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      say("Copied.", "ok");
    } catch {
      say("Could not copy. Select the text and copy it by hand.", "error");
    }
  }

  function drawSide() {
    drawStudyControls();
    if (!state.record) return;
    const toggle = (key) => selection.toggle(key);
    renderTopTerms(document, $("top-terms"), state.record, { selected: chosen(), onToggle: toggle });
    renderGlossary(document, $("glossary"), state.record, { query: state.query, selected: chosen(), onToggle: toggle });
    renderDetails(document, $("details"), state.record, state.focusKey, { maxLevel: state.maxLevel });
    const n = selection.size;
    $("selection-count").textContent = n ? `${n} selected` : "";
  }

  function onSelectionChange(keys) {
    state.graphView?.sync(keys);
    // the details show the topic selected last; when it is unselected they fall back to the one before it
    state.focusKey = keys.length ? keys[keys.length - 1] : null;
    drawSide();
  }

  function drawGraph() {
    const graph = buildGraph(state.record);
    const layout = createStaticLayout({ nodes: graph.nodes, edges: graph.edges, width: VIEW.width, height: VIEW.height });
    state.graphView?.destroy();
    state.graphView = createGraphView({ doc: document, graph, layout, selection, view: VIEW, maxLevel: state.maxLevel });
    $("graph").replaceChildren(state.graphView.element);
  }

  async function drawSaved() {
    if (!graphs) return;
    try {
      const items = await graphs.list();
      renderSaved(document, $("saved"), items, { currentId: state.saved ? state.record?.id : null, onOpen: openSaved, onDelete: removeSaved });
      $("clear-all").disabled = items.length === 0;
    } catch (err) {
      say(`Could not read the saved graphs: ${err?.message || err}`, "error");
    }
  }

  function drawHeader() {
    if (state.record) renderHeader(document, $("current"), state.record, { saved: state.saved, maxLevel: state.maxLevel });
  }

  /** The status, the Save button, and the saved list, without touching the graph (so zoom and selection stay). */
  function markSaved(saved) {
    state.saved = saved;
    drawHeader();
    $("save").disabled = saved || !graphs;
    $("save").textContent = saved ? "Saved" : "Save";
    drawSaved();
  }

  function show(record, { saved }) {
    resetStudy(); // what Study showed belongs to the graph that was open
    state.record = record;
    state.query = "";
    $("glossary-search").value = "";
    selection.clear(); // a new graph keeps no selection
    state.focusKey = null;
    $("empty").hidden = true;
    $("workspace").hidden = false;
    $("study-section").hidden = false;
    drawGraph();
    drawSide();
    markSaved(saved);
  }

  function showNothing() {
    resetStudy();
    state.record = null;
    state.saved = false;
    $("current").replaceChildren();
    $("workspace").hidden = true;
    $("study-section").hidden = true;
    $("empty").hidden = false;
    drawStudyControls();
    drawSaved();
  }

  /* ---------- actions ---------- */

  async function openSaved(id) {
    try {
      const record = await graphs.get(id);
      if (!record) {
        say("That graph is no longer saved.", "error");
        drawSaved();
        return;
      }
      say("");
      show(record, { saved: true });
    } catch (err) {
      say(`Could not open the graph: ${err?.message || err}`, "error");
    }
  }

  async function removeSaved(id) {
    try {
      await graphs.remove(id);
      if (state.record?.id === id) markSaved(false);
      else drawSaved();
      say("Deleted.", "ok");
    } catch (err) {
      say(`Could not delete: ${err?.message || err}`, "error");
    }
  }

  $("save").addEventListener("click", async () => {
    if (!state.record || !graphs) return;
    try {
      const { replaced } = await graphs.put(state.record);
      say(replaced ? "Saved. It replaced the earlier graph of this page." : "Saved.", "ok");
      markSaved(true);
    } catch (err) {
      say(err?.message || "Could not save.", "error");
    }
  });

  $("clear-all").addEventListener("click", async () => {
    if (!graphs) return;
    if (!window.confirm("Delete all saved topic graphs? This cannot be undone.")) return;
    try {
      await graphs.clear();
      say("All saved graphs were deleted.", "ok");
      if (state.record && state.saved) markSaved(false);
      else drawSaved();
    } catch (err) {
      say(`Could not delete: ${err?.message || err}`, "error");
    }
  });

  levelSelect.addEventListener("change", () => {
    state.maxLevel = readLevel(levelSelect.value);
    saveLevel(storage, state.maxLevel);
    state.graphView?.setMaxLevel(state.maxLevel); // only shows and hides: nothing is redrawn, so the view and the selection stay
    drawHeader();
    drawSide();
  });
  $("study").addEventListener("click", () => study());
  $("zoom-in").addEventListener("click", () => state.graphView?.viewport.zoomIn());
  $("zoom-out").addEventListener("click", () => state.graphView?.viewport.zoomOut());
  $("zoom-reset").addEventListener("click", () => state.graphView?.viewport.reset());
  $("select-all").addEventListener("click", () => state.record && selection.selectAll(state.record.terms.map((t) => t.key)));
  $("select-none").addEventListener("click", () => selection.clear());
  $("glossary-search").addEventListener("input", (event) => {
    state.query = event.target.value;
    drawSide();
  });

  /* ---------- what to open first ---------- */

  async function isSaved(record) {
    if (!graphs) return false;
    try {
      return (await graphs.list()).some((item) => item.id === record.id);
    } catch {
      return false;
    }
  }

  // an analysis made while this page is open
  drafts.onChanged(async (record) => {
    if (!record) return;
    say("");
    show(record, { saved: await isSaved(record) });
  });

  let draft = null;
  try {
    draft = await drafts.load();
  } catch (err) {
    say(`Could not read the latest analysis: ${err?.message || err}`, "error");
  }
  if (draft) {
    show(draft, { saved: await isSaved(draft) });
    return;
  }
  const items = graphs ? await graphs.list().catch(() => []) : [];
  if (items.length) {
    await openSaved(items[0].id);
    return;
  }
  showNothing();
}

main().catch((err) => {
  const p = document.createElement("p");
  p.textContent = `The Topics page could not start: ${err?.message || err}`;
  document.body.append(p);
});
