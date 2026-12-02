// Service worker: toolbar badge, side panel behavior, and bridge injection into open tabs.

import { listFrameTools, makeFrameApi, FrameScanError } from "./frames.js";
import { badgeText, PAUSED_BADGE, ACCESS_BADGE } from "./tools.js";
import { createPauseStore } from "../shared/ui/pause.js";
import { nextRescanDelay } from "./rescan.js";
import { restrictStorageAccess } from "./storage-access.js";

const api = makeFrameApi(chrome);

// Content scripts run in web pages and never read storage, so only extension pages and this worker may.
// Set on every start, because it is not documented whether the setting survives a restart.
restrictStorageAccess(chrome);

const timers = new Map();
const lastLimitedScan = new Map(); // tabId -> time of the last scan started by a message from the page
// The same paused-tab list the side panel writes. A paused tab is not scanned and shows the pause badge.
const pauses = createPauseStore({ area: chrome.storage.session, app: "explorer", changes: chrome.storage.onChanged });
const pausesReady = pauses.load().catch(() => {});

async function updateBadge(tabId) {
  try {
    await pausesReady;
    if (pauses.isPaused(tabId)) {
      await chrome.action.setBadgeText({ tabId, text: PAUSED_BADGE });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#a96a00" });
      return;
    }
    const frames = await listFrameTools({ api, tabId, timeoutMs: 5000 });
    const count = frames.reduce((n, f) => n + f.tools.length, 0);
    await chrome.action.setBadgeText({ tabId, text: badgeText(count) });
    if (count > 0) await chrome.action.setBadgeBackgroundColor({ tabId, color: "#2f6fed" });
  } catch (err) {
    // A tab the user has not clicked is not readable yet: show "?" instead of claiming it has no tools.
    // A page that refuses extensions, or a tab that is gone, shows no badge.
    try {
      if (err instanceof FrameScanError && err.category === "accessNotGranted") {
        await chrome.action.setBadgeText({ tabId, text: ACCESS_BADGE });
        await chrome.action.setBadgeBackgroundColor({ tabId, color: "#6b7280" });
      } else if (err instanceof FrameScanError) {
        await chrome.action.setBadgeText({ tabId, text: "" });
      }
    } catch {
      // the tab may be gone
    }
  }
}

/**
 * Rescans a tab after `delayMs`. A scan started by a message from the page (`limit: true`) also waits until
 * 1,500 ms have passed since the last such scan, because a page can send those messages as often as it likes.
 */
function scheduleBadge(tabId, delayMs = 300, { limit = false } = {}) {
  clearTimeout(timers.get(tabId));
  const delay = limit ? nextRescanDelay({ now: Date.now(), lastRun: lastLimitedScan.get(tabId), debounceMs: delayMs }) : delayMs;
  timers.set(tabId, setTimeout(() => {
    timers.delete(tabId);
    if (limit) lastLimitedScan.set(tabId, Date.now());
    updateBadge(tabId);
  }, delay));
}

const INJECTABLE = /^(https?|file):/i;

async function injectIntoOpenTabs() {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id == null || !INJECTABLE.test(tab.url || "")) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["dist/content.js"] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, world: "MAIN", files: ["dist/injected.js"] });
      scheduleBadge(tab.id, 500);
    } catch {
      // pages such as the Chrome Web Store refuse injection
    }
  }
}

// Chrome does not grant activeTab when the panel opens through setPanelBehavior({ openPanelOnActionClick: true })
// (https://issues.chromium.org/issues/336592430, closed as intended). A click handled by action.onClicked does grant
// it, so the automatic behavior is off and the click opens the panel itself, as the reader does.
function handleClicksHere() {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  handleClicksHere();
  injectIntoOpenTabs();
});

chrome.runtime.onStartup?.addListener(handleClicksHere);

chrome.action.onClicked.addListener((tab) => {
  // Must run in the click itself, before any await, or Chrome rejects it as not started by the user.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  // An open panel and the badge scan the tab again now that it may be read. No open panel means nobody listens.
  chrome.runtime.sendMessage({ type: "AGENT_ACCESS_GRANTED", tabId: tab.id }).catch(() => {});
  if (tab.id != null) scheduleBadge(tab.id, 100);
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  // A tab that starts loading drops the old badge, so a count from the last page is never shown on the next one.
  if (info.status === "loading") chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  if (info.status === "complete") scheduleBadge(tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => scheduleBadge(tabId, 100));

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id === chrome.runtime.id && message?.type === "WEBMCP_TOOLS_CHANGED" && sender.tab?.id != null) {
    scheduleBadge(sender.tab.id, 300, { limit: true });
  }
  return false;
});

// A closed tab never stays paused, and a pause or resume redraws that tab's badge.
chrome.tabs.onRemoved.addListener((tabId) => pauses.forget(tabId).catch(() => {}));
chrome.tabs.onRemoved.addListener((tabId) => {
  clearTimeout(timers.get(tabId));
  timers.delete(tabId);
  lastLimitedScan.delete(tabId);
});
let lastPaused = new Set();
pausesReady.then((loaded) => { if (loaded) lastPaused = new Set(loaded); });
pauses.onChanged((now) => {
  for (const id of new Set([...now, ...lastPaused])) scheduleBadge(id, 0);
  lastPaused = now;
});
