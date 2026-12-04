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
import { runAnnotate } from "./ontology/annotate.js";
import { studyButtonState } from "./ontology/button-state.js";
import { createSideTabs } from "./ontology/side-tabs.js";
import { mountPageSwitch } from "./page-switch.js";
import { createOptionsTabs, closeThisPage } from "../shared/ui/options-tab.js";
import { showVersion } from "../shared/ui/version.js";

const $ = (id) => document.getElementById(id);

async function main() {
  showVersion({ ext: chrome, node: document.getElementById("app-version") });
  const settingsStore = createReaderStore();
  let settings = await settingsStore.loadSettings();
  applyTheme(document, settings.theme);
  settingsStore.onChanged((next) => {
    settings = next;
    applyTheme(document, settings.theme); // a theme chosen in the side panel or the settings page
    drawStudyControls(); // a key added or removed changes whether Study can run
    drawAnnotate();
  });

  // The switch to the settings page and its notes. They open in the settings tab (or the open one), so this graph stays.
  const optionsTabs = createOptionsTabs({ ext: chrome });
  mountPageSwitch({
    container: $("page-switch"),
    current: "topics",
    topicsEnabled: true,
    onSelect: (id) => {
      if (id === "close") {
        closeThisPage({ ext: chrome }); // this page has no form, so there is nothing to ask about
        return;
      }
      if (id === "settings") optionsTabs.open().catch(() => {});
      else if (id === "notes") optionsTabs.open("#notes").catch(() => {});
    },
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

  const state = { record: null, saved: false, focusKey: null, query: "", graphView: null, study: null, shown: null, annotating: null, draftId: null };
  // `draftId` is the id of the unsaved analysis kept in session storage, or null when there is none.
  // the side column: Top terms, Details, and Glossary as tabs; Details first
  const sideTabs = createSideTabs({
    list: $("side-tabs"),
    tabs: [["terms", "tab-terms", "panel-terms"], ["details", "tab-details", "panel-details"], ["glossary", "tab-glossary", "panel-glossary"]]
      .map(([id, tab, panel]) => ({ id, tab: $(tab), panel: $(panel) })),
    initial: "details",
  });
  let previousKeys = [];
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

  /** The Annotate button: off with no graph or no model, Cancel while it works. */
  function drawAnnotate() {
    const button = $("annotate");
    button.textContent = state.annotating ? "Cancel" : "Annotate";
    button.disabled = !state.annotating && (!state.record || !settingsStore.providerReady(settings));
  }

  /** Stops an Annotate call in progress; its answer is ignored. */
  function resetAnnotate() {
    state.annotating?.controller.abort();
    state.annotating = null;
  }

  async function annotate() {
    if (state.annotating) {
      resetAnnotate();
      say("");
      drawAnnotate();
      return;
    }
    if (!state.record) return;
    settings = await settingsStore.loadSettings();
    if (!settingsStore.providerReady(settings)) {
      say("Set up a language model first: open Settings and add an API key.", "error");
      drawAnnotate();
      return;
    }
    const controller = new AbortController();
    const mine = { controller, record: state.record };
    state.annotating = mine;
    say("Annotating the topics…");
    drawAnnotate();
    try {
      const { record, count } = await runAnnotate({ record: state.record, settings, signal: controller.signal });
      if (controller.signal.aborted || state.annotating !== mine || state.record !== mine.record) return; // cancelled, or another graph was opened
      state.record = record;
      markSaved(false); // the annotations are new: Save keeps them with the graph
      drawSide();
      say(`Annotated ${count} ${count === 1 ? "topic" : "topics"}. Select a topic to see its annotations.`, "ok");
    } catch (err) {
      if (!controller.signal.aborted && state.annotating === mine) say(err?.message || "Annotate failed.", "error");
    } finally {
      if (state.annotating === mine) {
        state.annotating = null;
        drawAnnotate();
      }
    }
  }

  /** Stops a Study run in progress and clears what it showed. Nothing from Study is kept. */
  function resetStudy() {
    state.study?.controller.abort();
    state.study = null;
    state.shown = null; // a rating that arrives later belongs to a result that is gone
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
      const draw = (shown) => {
        state.shown = shown;
        renderStudy(document, $("study-results"), shown, labels, {
          onSelect: (key) => { if (!selection.has(key)) selection.toggle(key); },
          onCopy: (text) => copy(text),
        });
      };
      draw(result);
      // the decision model rates the questions in one request; when it answers, they are shown ranked, unless this result was replaced
      result.scoring?.then((rated) => {
        if (state.shown !== result || controller.signal.aborted) return;
        draw(rated.items
          ? { ...result, questions: { items: rated.items }, scores: { unscored: rated.unscored }, scoring: null }
          : { ...result, scores: { error: rated.error }, scoring: null });
      });
    } catch (err) {
      if (!controller.signal.aborted && state.study === mine) {
        $("study-results").replaceChildren();
        say(err?.message || "Deliberation failed.", "error");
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
    drawAnnotate();
    if (!state.record) return;
    const toggle = (key) => selection.toggle(key);
    renderTopTerms(document, $("top-terms"), state.record, { selected: chosen(), onToggle: toggle });
    renderGlossary(document, $("glossary"), state.record, { query: state.query, selected: chosen(), onToggle: toggle });
    renderDetails(document, $("details"), state.record, state.focusKey);
    const n = selection.size;
    $("selection-count").textContent = n ? `${n} selected` : "";
  }

  function onSelectionChange(keys) {
    state.graphView?.sync(keys);
    // the details show the topic selected last; when it is unselected they fall back to the one before it
    state.focusKey = keys.length ? keys[keys.length - 1] : null;
    // one topic was just selected (not unselected, not Select all): show its details
    if (keys.length === previousKeys.length + 1 && !previousKeys.includes(keys[keys.length - 1])) sideTabs.show("details");
    previousKeys = [...keys];
    drawSide();
  }

  function drawGraph() {
    const graph = buildGraph(state.record);
    const layout = createStaticLayout({ nodes: graph.nodes, edges: graph.edges, width: VIEW.width, height: VIEW.height });
    state.graphView?.destroy();
    state.graphView = createGraphView({ doc: document, graph, layout, selection, view: VIEW });
    $("graph").replaceChildren(state.graphView.element);
  }

  async function drawSaved() {
    if (!graphs) return;
    try {
      const items = await graphs.list();
      renderSaved(document, $("saved"), items, { currentId: state.saved ? state.record?.id : null, onOpen: openSaved, onDelete: removeSaved });
      $("clear-all").disabled = items.length === 0 && !state.draftId; // the unsaved analysis counts too
    } catch (err) {
      say(`Could not read the saved graphs: ${err?.message || err}`, "error");
    }
  }

  function drawHeader() {
    if (state.record) renderHeader(document, $("current"), state.record, { saved: state.saved });
  }

  /** The status, the Save button, and the saved list, without touching the graph (so zoom and selection stay). */
  function markSaved(saved) {
    state.saved = saved;
    drawHeader();
    $("save").disabled = saved || !graphs;
    $("save").textContent = saved ? "Saved" : "Save";
    drawDiscard();
    drawSaved();
  }

  /** True when the open graph is the unsaved analysis, the one the side panel left in session storage. */
  function isDraftOpen() {
    return Boolean(state.record && state.draftId && state.record.id === state.draftId && !state.saved);
  }

  /** Discard is offered only for the unsaved analysis. */
  function drawDiscard() {
    $("discard").hidden = !isDraftOpen();
  }

  /** After the unsaved analysis is gone: the newest saved graph, or the empty page, and a line that says what happened. */
  async function showNextAfterDraft(message) {
    const items = graphs ? await graphs.list().catch(() => []) : [];
    if (items.length) await openSaved(items[0].id);
    else showNothing();
    say(message, "ok");
  }

  function show(record, { saved }) {
    resetStudy(); // what Study showed belongs to the graph that was open
    resetAnnotate();
    state.record = record;
    state.query = "";
    $("glossary-search").value = "";
    selection.clear(); // a new graph keeps no selection
    state.focusKey = null;
    previousKeys = [];
    sideTabs.show("details"); // a graph opens on its details
    $("empty").hidden = true;
    $("workspace").hidden = false;
    $("study-section").hidden = false;
    drawGraph();
    drawSide();
    markSaved(saved);
  }

  function showNothing() {
    resetStudy();
    resetAnnotate();
    state.record = null;
    state.saved = false;
    $("current").replaceChildren();
    $("workspace").hidden = true;
    $("study-section").hidden = true;
    $("empty").hidden = false;
    drawStudyControls();
    drawDiscard();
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

  $("discard").addEventListener("click", async () => {
    if (!isDraftOpen()) return;
    const id = state.draftId;
    state.draftId = null; // first, so the storage change this causes is not taken for someone else's
    try {
      await drafts.clear();
    } catch (err) {
      state.draftId = id;
      drawDiscard();
      say(`Could not discard: ${err?.message || err}`, "error");
      return;
    }
    await showNextAfterDraft("The unsaved analysis was discarded.");
  });

  $("clear-all").addEventListener("click", async () => {
    if (!window.confirm("Delete all saved topic graphs and the unsaved analysis? This cannot be undone.")) return;
    try {
      if (graphs) await graphs.clear();
      state.draftId = null;
      await drafts.clear();
      showNothing(); // nothing Topics kept is left, so nothing is shown
      say("All saved graphs and the unsaved analysis were deleted.", "ok");
    } catch (err) {
      say(`Could not delete: ${err?.message || err}`, "error");
      drawSaved();
    }
  });

  $("study").addEventListener("click", () => study());
  $("annotate").addEventListener("click", () => annotate());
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
    if (!record) {
      // discarded or deleted elsewhere (another Topics page): if it was open here, move on
      const wasOpen = isDraftOpen();
      state.draftId = null;
      if (wasOpen) await showNextAfterDraft("The unsaved analysis was cleared.");
      else drawSaved();
      return;
    }
    state.draftId = record.id;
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
    state.draftId = draft.id;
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
