// Reader side panel: page context, chat with sources, and saved notes.
// Runs in the browser. Prompts, routing, tools, and notes live in the pure modules it imports.

import { mountChat } from "../shared/ui/chat.js";
import { applyTheme, mountThemeSelector } from "../shared/ui/theme.js";
import { sendChat } from "../shared/llm/providers.js";
import { resetWebToolBudget, isWebTool } from "../shared/web/registry.js";
import { resetDecisionToolBudget, decisionReady } from "../shared/decision/index.js";
import { resetDictionaryToolBudget, isDictionaryTool } from "../shared/dictionary/index.js";
import { resetMathToolBudget, isMathTool } from "../shared/math/index.js";
import { createTurnGate } from "../shared/ui/turn.js";
import { createOptionsTabs, filterActivations } from "../shared/ui/options-tab.js";
import { accessBannerText } from "../shared/ui/access-banner.js";
import { createPageBanner } from "../shared/ui/page-banner.js";
import { createPauseStore, mountPauseButton, renderPausedNotice } from "../shared/ui/pause.js";
import { createApprovalBar } from "../shared/ui/approval.js";
import { createEgressGuard, hostsInText, urlsInText, hostOfUrl } from "../shared/web/egress-guard.js";
import { createReaderStore } from "./store.js";
import { extractPage } from "./extract.js";
import { buildSystemInstruction } from "./prompt.js";
import { analyzePage } from "../shared/ontology/analyze.js";
import { createDraftStore } from "./ontology/draft.js";
import { topicsButtonState } from "./ontology/button-state.js";
import { highlightInPage, resetHighlightToolBudget, isHighlightTool, HIGHLIGHT_NAME, HIGHLIGHT_LIMITS } from "./highlight.js";
import { buildReaderTools, executeReaderTool, routeWithDecision, extractUrls, buildSourceChips } from "./tools.js";
import { createNotes, NOTES_KEY, NOTES_HASH } from "./notes.js";
import { renderContextPanel, originLine } from "./context-panel.js";
import { notesButtonLabel, notesButtonText } from "./notes-view.js";
import { showVersion } from "../shared/ui/version.js";

const GRANT_MESSAGE = "Click the extension icon to grant page access.";
const PAUSED_MESSAGE = "Paused";
const UNREADABLE_MESSAGE = "This kind of page cannot be read by extensions.";
const READABLE_URL = /^(https?|file):/i;
const MAX_HISTORY_ENTRIES = 30;

const $ = (id) => document.getElementById(id);

/** The panel's current theme colors, for the banner drawn on the page. */
function themeColors() {
  const css = getComputedStyle(document.body);
  const v = (name) => css.getPropertyValue(name).trim();
  return { bg: v("--surface-2"), text: v("--text"), edge: v("--warn") };
}

async function main() {
  showVersion({ ext: chrome, node: document.getElementById("app-version") });
  const store = createReaderStore();
  const notes = createNotes({ storage: chrome.storage.local });
  const optionsTabs = createOptionsTabs({ ext: chrome });
  // Tabs the user paused: kept in storage.session, so they stay paused when the panel closes, until a restart.
  const pauses = createPauseStore({ area: chrome.storage.session, app: "reader", changes: chrome.storage.onChanged });
  await pauses.load();
  const isPaused = () => pauses.isPaused(tabId);
  const pageBanner = createPageBanner({ ext: chrome, app: "reader", getColors: themeColors, textFor: (url) => accessBannerText({ app: "reader", url }) });
  let settings = await store.loadSettings();
  applyTheme(document, settings.theme);

  let tabId = null;
  let tabToken = 0; // changes with the tab, so a late answer for an old tab can be dropped
  let snapshot = null;
  let snapshotMessage = "Looking at the page…";
  let history = [];
  let analysis = null; // the topic analysis in progress: { controller }

  const statusLine = $("status");
  const contextSummary = $("context-summary");
  const contextBody = $("context-body");
  const contextRefresh = $("context-refresh");
  contextRefresh.addEventListener("click", () => refreshSnapshot());
  const notesButton = $("open-notes");
  notesButton.addEventListener("click", () => optionsTabs.open(NOTES_HASH).catch(() => chrome.runtime.openOptionsPage()));
  // This bar is only for a fetch or scrape the model chose. The reader has no page tools to approve.
  const approval = createApprovalBar({ container: $("approval") });

  // The same `theme` setting as the options page. A choice applies at once and is saved; a change made elsewhere follows.
  const themeSelector = mountThemeSelector({
    select: $("theme-picker"),
    document,
    value: settings.theme,
    save: async (id) => { settings = await store.saveSettings({ theme: id }); },
    onSaveError: (err) => chat.appendError(`Could not save the theme: ${err?.message || err}`),
  });

  const chat = mountChat({
    container: $("chat"),
    emptyState: "Ask a question about this page. Answers cite the page as [p1] and the web as links.",
    onSend: (text) => runTurn(text),
    onClear: () => { history = []; },
  });

  /* ---------- highlights ---------- */

  // Tabs where this panel painted highlights. They end with the page (navigation, reload), so a load clears the entry.
  const highlighted = new Set();
  const clearButton = $("clear-highlights");
  function showClearButton() {
    clearButton.hidden = !highlighted.has(tabId);
  }
  async function paint(id, cmd) {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: id, frameIds: [0] },
      func: highlightInPage,
      args: [{ ...cmd, name: HIGHLIGHT_NAME, limits: HIGHLIGHT_LIMITS }],
    });
    return injection?.result;
  }
  async function clearHighlights(id) {
    if (id == null || !highlighted.has(id)) return;
    highlighted.delete(id);
    showClearButton();
    try {
      await paint(id, { action: "clear" });
    } catch {
      // no access any more, or the page is gone: its highlights went with it
    }
  }
  clearButton.addEventListener("click", () => clearHighlights(tabId));

  /* ---------- topics ---------- */

  // The Topics page is its own tab. The analysis happens here, because this panel reads the page; the page only shows the result.
  const ontologyTabs = createOptionsTabs({ ext: chrome, page: "ontology.html" });
  const drafts = createDraftStore({ area: chrome.storage.session, changes: chrome.storage.onChanged });
  const topicsButton = $("analyze-topics");

  function showTopicsButton() {
    const state = topicsButtonState({
      enabled: settings.ontologyEnabled === true,
      running: analysis !== null,
      hasTab: tabId != null,
      paused: isPaused(),
      providerReady: store.providerReady(settings),
      hasText: Boolean(snapshot?.text),
    });
    topicsButton.hidden = state.hidden;
    topicsButton.disabled = state.disabled;
    topicsButton.textContent = state.icon;
    topicsButton.setAttribute("aria-label", state.label);
    topicsButton.setAttribute("title", state.label);
  }

  /** Stops an analysis in progress. The result of a cancelled analysis is never used. */
  function cancelAnalysis() {
    analysis?.controller.abort();
  }

  async function analyzeTopics() {
    if (analysis) {
      cancelAnalysis();
      return;
    }
    if (settings.ontologyEnabled !== true) return;
    settings = await store.loadSettings();
    if (!store.providerReady(settings)) {
      chat.appendError("Set up a language model first: open Settings and add an API key.");
      return;
    }
    if (isPaused()) return;
    const controller = new AbortController();
    const forTab = tabToken;
    analysis = { controller };
    showContext();
    try {
      const page = (await refreshSnapshot()) ?? snapshot; // the page as it is now; a paused tab is never read
      if (controller.signal.aborted || forTab !== tabToken) return;
      if (!page?.text) throw new Error("No page text could be read from this tab.");
      const { record, notes } = await analyzePage({ snapshot: { title: page.title, url: page.url, headings: page.headings, text: page.text }, settings, signal: controller.signal });
      // a pause, a tab switch, or a cancel while the model was working: the result is thrown away
      if (controller.signal.aborted || forTab !== tabToken || isPaused()) return;
      await drafts.save(record);
      for (const note of notes) chat.appendError(note); // for example: the quality check failed and the first answer is shown
      await ontologyTabs.open().catch(() => chrome.tabs.create({ url: chrome.runtime.getURL("ontology.html") }));
    } catch (err) {
      if (!err?.cancelled && !controller.signal.aborted) chat.appendError(err?.message || err);
    } finally {
      analysis = null;
      showContext();
    }
  }
  topicsButton.addEventListener("click", () => analyzeTopics());

  const pausedNotice = $("paused-notice");
  const pauseButton = mountPauseButton({ button: $("pause-tab"), appName: "the Reader", onToggle: (on) => setPausedTab(on) });

  function showPause() {
    const paused = isPaused();
    pauseButton.set(paused);
    pauseButton.setEnabled(tabId != null);
    renderPausedNotice({ node: pausedNotice, appName: "the Reader", paused, onClearChat: () => { chat.clear(); history = []; } });
  }

  /** Pausing stops this tab at once: no reply in progress, no open approval, no page copy, no banner. */
  async function setPausedTab(on) {
    if (tabId == null) return;
    await pauses.setPaused(tabId, on);
    if (on) {
      gate.cancel();
      cancelAnalysis();
      approval.cancelAll();
      chat.hideThinking();
      chat.setSendEnabled(true);
      snapshot = null;
      snapshotMessage = PAUSED_MESSAGE;
      clearHighlights(tabId);
      showPause();
      showContext();
    } else {
      showPause();
      await refreshSnapshot();
    }
  }

  // One turn at a time. A tab switch cancels the running turn, and a cancelled turn cannot touch this screen again.
  const gate = createTurnGate({
    onBegin: () => {
      chat.setSendEnabled(false);
      chat.showThinking();
    },
    onEnd: () => {
      chat.hideThinking();
      chat.setSendEnabled(true);
    },
  });

  /* ---------- page snapshot ---------- */

  function showContext() {
    showTopicsButton();
    // The reader can see the tab exactly when the last page read worked. The banner is drawn on that page.
    if (snapshot) pageBanner.show(tabId, snapshot.url);
    else pageBanner.hide();
    statusLine.textContent = originLine(snapshot);
    if (analysis) statusLine.textContent = "Analyzing topics…";
    contextSummary.textContent = snapshot
      ? `Page context: ${snapshot.title || "untitled"} (${snapshot.wordCount} words)`
      : snapshotMessage ? `Page context: ${snapshotMessage}` : "Page context";
    contextRefresh.hidden = isPaused(); // a paused tab is never read, so there is nothing to refresh
    renderContextPanel({
      container: contextBody,
      snapshot,
      message: snapshotMessage,
      settings,
      routingAvailable: decisionReady(settings),
      onToggle: async (key, value) => {
        try {
          settings = await store.saveSettings({ [key]: value });
        } catch (err) {
          snapshotMessage = `Could not save the setting: ${err?.message || err}`;
        }
        if (key === "includeSelection") await refreshSnapshot();
        else showContext();
      },
    });
  }

  async function takeSnapshot(id, includeSelection) {
    const [injection] = await chrome.scripting.executeScript({ target: { tabId: id }, func: extractPage, args: [{ includeSelection }] });
    return injection?.result ?? null;
  }

  async function refreshSnapshot() {
    const id = tabId;
    const token = tabToken;
    if (isPaused()) {
      // A paused tab is never read, by any path: opening, asking, loading, Refresh, or an icon click.
      snapshot = null;
      snapshotMessage = PAUSED_MESSAGE;
      showContext();
      return null;
    }
    if (id == null) {
      snapshot = null;
      snapshotMessage = "There is no active tab.";
      showContext();
      return null;
    }
    try {
      const result = await takeSnapshot(id, settings.includeSelection !== false);
      if (token !== tabToken) return null;
      snapshot = result;
      snapshotMessage = result ? "" : "The page returned nothing.";
    } catch {
      if (token !== tabToken) return null;
      snapshot = null;
      const tab = await chrome.tabs.get(id).catch(() => null);
      snapshotMessage = tab?.url && !READABLE_URL.test(tab.url) ? UNREADABLE_MESSAGE : GRANT_MESSAGE;
    }
    showContext();
    return snapshot;
  }

  /* ---------- notes ---------- */

  // The panel shows only the count. The notes themselves are listed, and deleted, at the bottom of the settings page.
  async function showNotes() {
    const count = await notes.count();
    notesButton.textContent = notesButtonText(count);
    notesButton.setAttribute("aria-label", notesButtonLabel(count));
    notesButton.setAttribute("title", notesButtonLabel(count));
  }

  /* ---------- a chat turn ---------- */

  async function runTurn(text) {
    if (gate.busy) return;
    settings = await store.loadSettings();
    if (!store.providerReady(settings)) {
      chat.appendError("Set up a language model first: open Settings and add an API key.");
      return;
    }
    const turn = gate.begin();
    resetWebToolBudget();
    resetDecisionToolBudget();
    resetDictionaryToolBudget();
    resetMathToolBudget();
    resetHighlightToolBudget();
    const webUrls = [];
    const turnTab = tabId;
    const turnToken = tabToken;

    try {
      const paused = isPaused();
      // read the page as it is now, including the selection; a paused tab is not read and sends nothing about the page
      const current = paused ? null : (await refreshSnapshot()) ?? snapshot;
      const canHighlight = !paused && Boolean(current?.text);
      if (!gate.isCurrent(turn)) return;
      const routing = paused ? null : await routeWithDecision({ settings, message: text, snapshot: current });
      // A fetch or scrape the model chose asks first, unless the address is the page's own host or one the user typed.
      const egress = createEgressGuard({
        allowedHosts: () => [paused ? null : hostOfUrl(current?.url), ...hostsInText(text)],
        allowedUrls: () => [paused ? null : current?.url, ...urlsInText(text)].filter(Boolean),
        requestApproval: approval.request,
      });
      if (!gate.isCurrent(turn)) return;
      const reply = await sendChat({
        settings,
        message: text,
        history,
        signal: turn.signal,
        tools: buildReaderTools(settings, { canHighlight }),
        systemInstruction: buildSystemInstruction({ snapshot: current, routing, paused, canHighlight }),
        executeTool: (tool, args) => executeReaderTool({
          tool, args, settings, egress,
          // Pinned to the tab this turn started in. A pause or a tab switch during the turn stops it.
          runHighlight: async ({ quotes }) => {
            if (!gate.isCurrent(turn) || tabToken !== turnToken) throw new Error("The active tab changed during this turn.");
            if (isPaused()) throw new Error("This tab is paused. Resume it to highlight the page.");
            const result = await paint(turnTab, { action: "highlight", quotes, scroll: true });
            if (result?.ok && result.ranges > 0) highlighted.add(turnTab);
            else if (result?.ok) highlighted.delete(turnTab);
            showClearButton();
            return result;
          },
        }),
        log: (event) => {
          if (!gate.isCurrent(turn)) return;
          if (isHighlightTool(event.tool.name)) {
            const badges = ["highlights page"];
            if (event.kind === "tool_call") chat.appendToolCall({ name: event.tool.name, args: event.args, badges });
            else if (event.kind === "tool_result") chat.appendToolResult({ name: event.tool.name, result: event.result, badges });
            else if (event.kind === "tool_error") chat.appendToolResult({ name: event.tool.name, result: { error: event.error }, isError: true, badges });
            return;
          }
          const badges = [isWebTool(event.tool.name) ? "web" : isDictionaryTool(event.tool.name) ? "dictionary" : isMathTool(event.tool.name) ? "math" : "decision", "read-only"];
          if (event.kind === "tool_call") chat.appendToolCall({ name: event.tool.name, args: event.args, badges });
          else if (event.kind === "tool_result") {
            webUrls.push(...extractUrls(event.result));
            chat.appendToolResult({ name: event.tool.name, result: event.result, badges });
          } else if (event.kind === "tool_error") chat.appendToolResult({ name: event.tool.name, result: { error: event.error }, isError: true, badges });
        },
      });
      if (!gate.isCurrent(turn)) return;
      chat.appendChips(buildSourceChips({ routing, snapshot: current, webUrls }));
      const answer = reply.text || "(no reply)";
      chat.appendAssistant(answer, reply.usage, {
        provider: reply.provider,
        model: reply.model,
        star: noteStar({ title: current?.title || "", url: current?.url || "", answer }),
      });
      history.push({ role: "user", text }, { role: "assistant", text: reply.text || "" });
      if (history.length > MAX_HISTORY_ENTRIES) history = history.slice(-MAX_HISTORY_ENTRIES);
    } catch (err) {
      // A cancelled turn (the tab changed) ends quietly: there is nothing to report on the new tab.
      if (!err?.cancelled && gate.isCurrent(turn)) chat.appendError(err?.message || err);
    } finally {
      gate.finish(turn); // does nothing when the turn was cancelled or replaced
    }
  }

  /** The star under an answer: on saves it as a note, off deletes that note again. */
  function noteStar(note) {
    let createdAt = null;
    return {
      unsavedLabel: "Save as a note",
      savedLabel: "Saved as a note. Click to remove it.",
      onToggle: async (on) => {
        if (on) {
          const saved = await notes.add(note);
          if (!saved) return false; // an empty answer is never saved
          createdAt = saved.createdAt;
        } else if (createdAt) {
          await notes.remove(createdAt); // already deleted on the settings page counts as done
          createdAt = null;
        }
        await showNotes();
        return true;
      },
    };
  }

  /* ---------- tabs ---------- */

  function setTab(id) {
    if (id === tabId) return;
    clearHighlights(tabId); // highlights belong to the tab they were drawn on, and go when the panel leaves it
    tabId = id;
    tabToken += 1;
    snapshot = null;
    snapshotMessage = isPaused() ? PAUSED_MESSAGE : "Looking at the page…";
    history = [];
    gate.cancel(); // stop the running turn before anything else changes
    cancelAnalysis(); // and a topic analysis of the tab we are leaving
    approval.cancelAll(); // a fetch approval for the old tab must not stay on screen
    chat.clear();
    chat.hideThinking();
    chat.setSendEnabled(true);
    showPause();
    showClearButton();
    showContext();
    refreshSnapshot();
  }

  const win = await chrome.windows.getCurrent();
  // The options page opens in a tab. Activating it is not a page change, so the conversation stays.
  // The settings page and the Topics page open in tabs of their own. Activating either is not a page change.
  const ignoredTabs = { isOptionsTab: async (id) => (await optionsTabs.isOptionsTab(id)) || (await ontologyTabs.isOptionsTab(id)) };
  const onActivated = filterActivations({ optionsTabs: ignoredTabs, setTab });
  chrome.tabs.onActivated.addListener(({ tabId: id, windowId }) => {
    if (windowId === win.id) onActivated(id);
  });
  chrome.tabs.onRemoved.addListener((id) => {
    highlighted.delete(id);
    optionsTabs.forget(id);
    ontologyTabs.forget(id);
    pauses.forget(id);
  });
  // Paused or resumed in another window's panel: follow it.
  pauses.onChanged(() => {
    showPause();
    if (isPaused()) {
      cancelAnalysis();
      snapshot = null;
      snapshotMessage = PAUSED_MESSAGE;
      clearHighlights(tabId);
      showContext();
    } else if (!snapshot) refreshSnapshot();
  });
  chrome.tabs.onUpdated.addListener((id, info) => {
    if (info.status === "loading" && highlighted.delete(id) && id === tabId) showClearButton(); // a new page has no highlights
    if (id === tabId && info.status === "complete") refreshSnapshot();
  });

  // The toolbar click grants page access for that tab. If the panel was already open, read the tab again now.
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id === chrome.runtime.id && message?.type === "READER_ACCESS_GRANTED" && message.tabId === tabId) refreshSnapshot();
    return false;
  });

  store.onChanged((next) => {
    settings = next;
    if (next.ontologyEnabled !== true) cancelAnalysis();
    themeSelector.sync(next.theme);
    showContext();
    pageBanner.refresh(); // new theme colors
  });
  // Notes saved here or deleted on the settings page: keep the count current.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && NOTES_KEY in changes) showNotes();
  });

  $("open-settings").addEventListener("click", () => optionsTabs.toggle().catch(() => chrome.runtime.openOptionsPage())); // opens Settings, or closes it when it is open

  showContext();
  await showNotes();
  const [active] = await chrome.tabs.query({ active: true, windowId: win.id });
  setTab(active?.id ?? null);
}

main().catch((err) => {
  const p = document.createElement("p");
  p.textContent = `The reader could not start: ${err?.message || err}`;
  document.body.append(p);
});
