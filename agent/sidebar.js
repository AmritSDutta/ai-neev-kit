// Side panel: tool list, manual execution, chat, and the approval bar.
// Runs in the browser. The logic that matters (guard, routing, prompt) lives in the pure modules it imports.

import { mountChat } from "../shared/ui/chat.js";
import { applyTheme, mountThemeSelector } from "../shared/ui/theme.js";
import { sendChat } from "../shared/llm/providers.js";
import { resetWebToolBudget } from "../shared/web/registry.js";
import { resetDecisionToolBudget } from "../shared/decision/index.js";
import { resetDictionaryToolBudget } from "../shared/dictionary/index.js";
import { resetMathToolBudget } from "../shared/math/index.js";
import { createAgentStore } from "./store.js";
import { createTabSession } from "./tab-session.js";
import { createGuard } from "./guard.js";
import { createPageBudget } from "./budget.js";
import { mountToolCheck } from "./tool-check/controller.js";
import { createToolCheckStore, TOOL_CHECK_HASH } from "./tool-check/store.js";
import { nextRescanDelay } from "./rescan.js";
import { createApprovalBar } from "../shared/ui/approval.js";
import { createTurnGate } from "../shared/ui/turn.js";
import { createOptionsTabs, filterActivations } from "../shared/ui/options-tab.js";
import { accessBannerText } from "../shared/ui/access-banner.js";
import { createPageBanner } from "../shared/ui/page-banner.js";
import { createPauseStore, mountPauseButton, renderPausedNotice } from "../shared/ui/pause.js";
import { createEgressGuard, hostsInText, urlsInText, hostOfUrl } from "../shared/web/egress-guard.js";
import { renderToolList } from "./tool-list.js";
import { pageReadResult, PAGE_READ_PAUSED_ERROR } from "./page-read.js";
import { extractPage } from "../shared/page/extract.js";
import { listFrameTools, frameOrigins, executeInFrame, makeFrameApi, FrameScanError, SCAN_MESSAGES, classifyScanError } from "./frames.js";
import {
  buildToolsWithReport, PAGE_TOOL_LIMITS, buildSystemInstruction, executeRouted, nameOf, toolBadges, collectPageTools, topOrigin, visiblePageTools,
} from "./tools.js";
import { showVersion } from "../shared/ui/version.js";

const api = makeFrameApi(chrome);
const PAUSED_TOOLS_NOTICE = "Paused. Resume to see this page's tools.";
const PAUSED_TOOL_ERROR = "This tab is paused. Resume it to use page tools.";

const $ = (id) => document.getElementById(id);

/** The panel's current theme colors, for the banner drawn on the page. */
function themeColors() {
  const css = getComputedStyle(document.body);
  const v = (name) => css.getPropertyValue(name).trim();
  return { bg: v("--surface-2"), text: v("--text"), edge: v("--warn") };
}

async function main() {
  showVersion({ ext: chrome, node: document.getElementById("app-version") });
  const store = createAgentStore();
  const session = createTabSession();
  // Tabs the user paused: kept in storage.session, so they stay paused when the panel closes, until a restart.
  const pauses = createPauseStore({ area: chrome.storage.session, app: "explorer", changes: chrome.storage.onChanged });
  await pauses.load();
  const isPaused = () => pauses.isPaused(session.tabId);
  let settings = await store.loadSettings();
  applyTheme(document, settings.theme);

  const statusLine = $("status");
  const pageBanner = createPageBanner({ ext: chrome, app: "agent", getColors: themeColors, textFor: (url) => accessBannerText({ app: "agent", url }) });
  const toolsSummary = $("tools-summary");
  const toolsHost = $("tools");
  const approval = createApprovalBar({ container: $("approval") });
  // The options page opens in a tab. Activating it is not a page change, so the conversation stays. Created here
  // (not only where it is otherwise used, further down) so the tool check's "Open the full analysis" link can use it.
  const optionsTabs = createOptionsTabs({ ext: chrome });
  // Asks the model to review the page's tools against the current WebMCP standard. It follows the list through toolCheck.update.
  const toolCheck = mountToolCheck({
    button: $("check-tools"), host: $("tool-check"), getSettings: () => settings, isReady: (s) => store.providerReady(s), isBusy: () => gate.busy, requestApproval: approval.request,
    store: createToolCheckStore({ storage: chrome.storage.local }),
    onOpenFull: () => optionsTabs.open(TOOL_CHECK_HASH).catch(() => chrome.runtime.openOptionsPage()),
  });

  // The same `theme` setting as the options page. A choice applies at once and is saved; a change made elsewhere follows.
  const themeSelector = mountThemeSelector({
    select: $("theme-picker"),
    document,
    value: settings.theme,
    save: async (id) => { settings = await store.saveSettings({ theme: id }); },
    onSaveError: (err) => setStatus(`Could not save the theme: ${err?.message || err}`),
  });

  const chat = mountChat({
    container: $("chat"),
    emptyState: "Ask the model to use this page's tools, or to search the web if you turned that on.",
    onSend: (text) => runTurn(text),
    onClear: () => session.history.splice(0),
  });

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

  /* ---------- tools ---------- */

  function setStatus(text) {
    statusLine.textContent = text;
  }

  function showTools({ tools, hidden, notice }) {
    toolsSummary.textContent = `Page tools (${tools.length})`;
    toolCheck.update({ tools, paused: isPaused() });
    renderToolList({
      container: toolsHost, tools, hidden, notice,
      onExecute: (tool, args) => {
        if (isPaused()) throw new Error(PAUSED_TOOL_ERROR);
        return executeInFrame({ api, tabId: session.tabId, tool, args, expectReadOnly: false });
      },
    });
  }

  // True while the current tab answered the last scan and is not paused: then the model may read the page.
  let canReadPage = false;

  let refreshing = false;
  let refreshAgain = false;
  async function refreshTools() {
    if (refreshing) {
      refreshAgain = true;
      return;
    }
    refreshing = true;
    try {
      do {
        refreshAgain = false;
        const tabId = session.tabId;
        const token = session.token;
        if (tabId == null) {
          canReadPage = false;
          pageBanner.hide();
          showTools({ tools: [], hidden: 0, notice: "No active tab." });
          setStatus("No active tab.");
          continue;
        }
        if (isPaused()) {
          // A paused tab is not scanned, and none of its tools reach the model.
          canReadPage = false;
          pageBanner.hide();
          session.setTools([]);
          session.setTopHost(null);
          showTools({ tools: [], hidden: 0, notice: PAUSED_TOOLS_NOTICE });
          setStatus("Paused for this tab.");
          continue;
        }
        setStatus("Looking for page tools…");
        let frames;
        try {
          frames = await listFrameTools({ api, tabId });
        } catch (err) {
          if (!(err instanceof FrameScanError)) throw err;
          if (session.token !== token) continue;
          if (isPaused()) { refreshAgain = true; continue; }
          // The tab cannot be scanned: say why, and send the model nothing from it.
          canReadPage = false;
          pageBanner.hide();
          session.setTools([]);
          session.setTopHost(null);
          showTools({ tools: [], hidden: 0, notice: err.message });
          setStatus(err.message);
          continue;
        }
        if (session.token !== token) continue; // the tab changed while we waited
        if (isPaused()) { refreshAgain = true; continue; } // paused while we waited: go round once more to clear it
        const top = topOrigin(frames);
        // The agent can see the tab when the page answered its scan: it knows the origin and can use the page's tools.
        canReadPage = frames.length > 0;
        if (frames.length) pageBanner.show(tabId, top);
        else pageBanner.hide();
        // another site in the same tab: the next site must not get what was said on the last one
        const moved = session.changeOrigin(top);
        if (moved) {
          gate.cancel(); // a turn started on the last site stops
          approval.cancelAll(); // and so does any approval it was waiting for
          chat.clear();
          chat.hideThinking();
          chat.setSendEnabled(true);
        }
        session.setTopHost(hostOfUrl(top)); // fetches of this host need no approval
        session.setTopUrl(frames.find((f) => f.frameId === 0)?.url);
        const all = collectPageTools(frames);
        const { visible, hidden } = visiblePageTools(all, { top, includeCrossOrigin: settings.includeCrossOriginTools === true });
        session.setTools(visible);
        const unavailable = frames.find((f) => f.frameId === 0)?.unavailable;
        showTools({
          tools: visible, hidden,
          notice: !frames.length
            ? SCAN_MESSAGES.loading
            : unavailable || "This page has not registered any tools.",
        });
        setStatus(top ? (moved ? `New site in this tab: the conversation was cleared. Tab origin: ${top}` : `Tab origin: ${top}`) : "Tab origin unknown.");
      } while (refreshAgain);
    } catch (err) {
      canReadPage = false;
      pageBanner.hide();
      setStatus(`Could not list tools: ${err?.message || err}`);
    } finally {
      refreshing = false;
    }
  }

  let refreshTimer = null;
  function scheduleRefresh(delayMs = 250) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshTools, delayMs);
  }

  // A page can announce tool changes as often as it likes, so those refreshes start at most every 1,500 ms.
  // The user's own actions (a tab switch, a setting) call scheduleRefresh and are never held back.
  let lastChangeRefresh;
  function scheduleChangeRefresh() {
    clearTimeout(refreshTimer);
    const delay = nextRescanDelay({ now: Date.now(), lastRun: lastChangeRefresh, debounceMs: 250 });
    refreshTimer = setTimeout(() => {
      lastChangeRefresh = Date.now();
      refreshTools();
    }, delay);
  }

  /* ---------- a chat turn ---------- */

  async function runTurn(text) {
    if (gate.busy) return;
    settings = await store.loadSettings();
    if (!store.providerReady(settings)) {
      chat.appendError("Set up a language model first: open Settings and add an API key.");
      return;
    }
    const turnTab = session.tabId;
    const turnToken = session.token;
    if (turnTab == null) {
      chat.appendError("There is no active tab to work with.");
      return;
    }
    const turn = gate.begin();
    resetWebToolBudget();
    resetDecisionToolBudget();
    resetDictionaryToolBudget();
    resetMathToolBudget();

    // The guard is built for this turn, so every call is pinned to the tab the turn started in.
    const guard = createGuard({
      session,
      getSettings: () => settings,
      refreshFrames: () => frameOrigins({ api, tabId: turnTab }),
      execute: (tool, args, { expectReadOnly }) => executeInFrame({ api, tabId: turnTab, tool, args, expectReadOnly }),
      requestApproval: approval.request,
    });
    // A fetch or scrape the model chose asks first, unless the address is the tab's own host or one the user typed.
    const messageHosts = hostsInText(text);
    const messageUrls = urlsInText(text);
    const egress = createEgressGuard({
      allowedHosts: () => [session.topHost, ...messageHosts],
      allowedUrls: () => [session.topUrl, ...messageUrls].filter(Boolean),
      requestApproval: approval.request,
    });
    // builtin_read_page: the same extraction the reader uses, in the top frame of the tab this turn started in.
    // One budget per turn: 10 page reads and 20 page-tool calls.
    const budget = createPageBudget();
    const runRead = async (args) => {
      if (!gate.isCurrent(turn) || session.token !== turnToken) throw new Error("The active tab changed during this turn.");
      if (isPaused()) throw new Error(PAGE_READ_PAUSED_ERROR);
      budget.useRead();
      let injection;
      try {
        [injection] = await chrome.scripting.executeScript({
          target: { tabId: turnTab, frameIds: [0] },
          func: extractPage,
          args: [{ includeSelection: true }],
        });
      } catch (err) {
        // The same reasons the tool scan gives, so the model can tell the user what to do.
        throw new FrameScanError(classifyScanError(err));
      }
      return pageReadResult(injection?.result, args?.offset);
    };
    const runPage = async (tool, args) => {
      if (!gate.isCurrent(turn) || session.token !== turnToken) throw new Error("The active tab changed during this turn.");
      if (isPaused()) throw new Error(PAUSED_TOOL_ERROR);
      budget.useTool();
      return guard.guardedExecute(tool, args);
    };

    try {
      const paused = isPaused();
      const { tools, droppedPageTools } = buildToolsWithReport({ pageTools: paused ? [] : session.tools, settings, canReadPage: canReadPage && !paused });
      if (droppedPageTools > 0) {
        chat.appendChips([`${droppedPageTools} page tool${droppedPageTools === 1 ? "" : "s"} left out: page tools are limited to ${PAGE_TOOL_LIMITS.maxTools} tools and ${PAGE_TOOL_LIMITS.maxTotalChars.toLocaleString("en-US")} characters`]);
      }
      const reply = await sendChat({
        settings,
        message: text,
        history: session.history,
        tools,
        nameOf,
        signal: turn.signal,
        systemInstruction: buildSystemInstruction(),
        executeTool: (tool, args) => executeRouted({ tool, args, settings, runPage, runRead, egress }),
        log: (event) => {
          if (!gate.isCurrent(turn)) return;
          if (event.kind === "tool_call") chat.appendToolCall({ name: event.tool.name, args: event.args, badges: toolBadges(event.tool) });
          else if (event.kind === "tool_result") chat.appendToolResult({ name: event.tool.name, result: event.result, badges: toolBadges(event.tool) });
          else if (event.kind === "tool_error") chat.appendToolResult({ name: event.tool.name, result: { error: event.error }, isError: true, badges: toolBadges(event.tool) });
        },
      });
      if (gate.isCurrent(turn)) {
        chat.appendAssistant(reply.text || "(no reply)", reply.usage, {
          provider: reply.provider,
          model: reply.model,
          // The agent keeps no notes. The star highlights the reply for the rest of this conversation.
          star: { unsavedLabel: "Highlight this reply", savedLabel: "Highlighted. Click to remove the highlight.", onToggle: () => true },
        });
        session.addTurn(text, reply.text || "");
      }
    } catch (err) {
      // A cancelled turn (the tab changed) ends quietly: there is nothing to report on the new tab.
      if (!err?.cancelled && gate.isCurrent(turn)) chat.appendError(err?.message || err);
    } finally {
      gate.finish(turn); // does nothing when the turn was cancelled or replaced
    }
  }

  /* ---------- pause ---------- */

  const pausedNotice = $("paused-notice");
  const pauseButton = mountPauseButton({ button: $("pause-tab"), appName: "WebMCP Explorer", onToggle: (on) => setPausedTab(on) });

  function showPause() {
    const paused = isPaused();
    pauseButton.set(paused);
    pauseButton.setEnabled(session.tabId != null);
    renderPausedNotice({ node: pausedNotice, appName: "WebMCP Explorer", paused, onClearChat: () => { chat.clear(); session.history.splice(0); } });
  }

  /** Pausing stops this tab at once: no reply in progress, no open approval, no page tools, no banner. */
  async function setPausedTab(on) {
    const tabId = session.tabId;
    if (tabId == null) return;
    await pauses.setPaused(tabId, on);
    if (on) {
      gate.cancel();
      approval.cancelAll();
      chat.hideThinking();
      chat.setSendEnabled(true);
    }
    showPause();
    await refreshTools();
  }

  /* ---------- tabs ---------- */

  function setTab(tabId) {
    if (!session.activate(tabId)) return;
    canReadPage = false; // until the new tab answers the scan
    pageBanner.hide(); // off the old tab; the new tab gets it once it answers the scan
    gate.cancel(); // stop the running turn before anything else changes
    approval.cancelAll(); // an approval for the old tab must not stay on screen
    chat.clear();
    chat.hideThinking();
    chat.setSendEnabled(true);
    showPause();
    showTools({ tools: [], hidden: 0, notice: isPaused() ? PAUSED_TOOLS_NOTICE : "Looking for page tools…" });
    scheduleRefresh(0);
  }

  const win = await chrome.windows.getCurrent();
  const onActivated = filterActivations({ optionsTabs, setTab });
  chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
    if (windowId === win.id) onActivated(tabId);
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    optionsTabs.forget(tabId);
    pauses.forget(tabId);
  });
  // Paused or resumed in another window's panel: follow it.
  pauses.onChanged(() => {
    showPause();
    scheduleRefresh(0);
  });
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (tabId === session.tabId && (info.status === "complete" || info.url)) scheduleRefresh(400);
  });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id === chrome.runtime.id && message?.type === "WEBMCP_TOOLS_CHANGED" && sender.tab?.id === session.tabId) scheduleChangeRefresh();
    // The toolbar click grants page access for that tab: scan it again now.
    if (sender.id === chrome.runtime.id && message?.type === "AGENT_ACCESS_GRANTED" && message.tabId === session.tabId) scheduleRefresh(0);
    return false;
  });

  store.onChanged((next) => {
    settings = next;
    themeSelector.sync(next.theme);
    scheduleRefresh(0);
  });

  $("refresh").addEventListener("click", () => refreshTools());
  $("open-settings").addEventListener("click", () => optionsTabs.toggle().catch(() => chrome.runtime.openOptionsPage())); // opens Settings, or closes it when it is open

  const [active] = await chrome.tabs.query({ active: true, windowId: win.id });
  setTab(active?.id ?? null);
}

main().catch((err) => {
  const p = document.createElement("p");
  p.textContent = `The agent could not start: ${err?.message || err}`;
  document.body.append(p);
});
